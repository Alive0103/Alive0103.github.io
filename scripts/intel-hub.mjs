/**
 * 多源情报中枢（Intel Hub）：
 * 1) 汇聚并归一化 RSS/技术博客/arXiv/HN、小红书（搜索+发现页+个人收藏/历史+精读正文）、B站（搜索+观看历史+简介热评）
 * 2) 调用 Gemini 按 fresh-profile.json 进行信号质量打分（0-100）、营销水帖折叠、一句话技术看点提炼与跨平台事件聚类
 * 3) 二手线索自动溯源一手原链：从社媒笔记/视频/资讯中提取或检索对应的 arXiv 论文、GitHub 开源仓库（含 Star 数）与 Hacker News 讨论帖
 * 4) 支持看板一键选定单条或多条线索，结合一手摘要生成 Valaxy 博客深度精读草稿（draft: true）
 *
 * 用法：
 *   node scripts/intel-hub.mjs [--date YYYY-MM-DD] [--no-ai] [--force-ai] [--max-trace 32]
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import {
  createJsonInteraction,
  findLatestScrapeJson,
  getGenAIClient,
  loadDotEnv,
  rootDir,
  shanghaiDate,
} from './gemini-helper.mjs'

export const intelCacheDir = resolve(rootDir, 'scripts/.cache/intel')
export const hubFilePath = resolve(intelCacheDir, 'hub.json')
export const curationFilePath = resolve(intelCacheDir, 'curation.json')
export const tracesCachePath = resolve(intelCacheDir, 'traces-cache.json')
export const aiEvalCachePath = resolve(intelCacheDir, 'ai-eval-cache.json')

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'

const PRIMARY_HOST_LABELS = [
  { test: /arxiv\.org/i, kind: 'arxiv', label: 'arXiv 论文' },
  { test: /github\.com\/[^/]+\/[^/]+/i, kind: 'github', label: 'GitHub 仓库' },
  { test: /openai\.com/i, kind: 'official', label: 'OpenAI 官方' },
  { test: /anthropic\.com/i, kind: 'official', label: 'Anthropic 官方' },
  { test: /deepmind\.google/i, kind: 'official', label: 'DeepMind 官方' },
  { test: /blog\.cloudflare\.com/i, kind: 'official', label: 'Cloudflare Engineering' },
  { test: /huggingface\.co/i, kind: 'official', label: 'Hugging Face' },
  { test: /microsoft\.com\/en-us\/research/i, kind: 'official', label: 'Microsoft Research' },
  { test: /simonwillison\.net/i, kind: 'blog', label: 'Simon Willison' },
  { test: /lilianweng\.github\.io/i, kind: 'blog', label: "Lil'Log" },
]

const IGNORED_GITHUB_OWNERS = new Set([
  'trending', 'topics', 'orgs', 'features', 'blog', 'about', 'pricing',
  'security', 'settings', 'sponsors', 'login', 'signup', 'explore',
  'marketplace', 'notifications', 'pulls', 'issues', 'search', 'collections',
])

function shortHash(input) {
  return createHash('sha1').update(String(input)).digest('hex').slice(0, 12)
}

function cleanText(raw) {
  let s = String(raw ?? '')
    .replace(/&(?:amp|#38);/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/<[^>]+>/g, ' ')
  // 清理第三方掘金 RSS 源偶发的未闭合属性残片（如 `标题"> <div data-v-...`）
  const leakIdx = s.indexOf('">')
  if (leakIdx > 4 && /data-v-|class=/.test(s.slice(leakIdx))) {
    s = s.slice(0, leakIdx)
  }
  return s.replace(/\s+/g, ' ').trim()
}

function parseChineseCount(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return 0
  if (s.includes('万')) return Math.round((parseFloat(s.replace(/[^\d.]/g, '')) || 0) * 10000)
  return Math.round(parseFloat(s.replace(/[^\d.]/g, '')) || 0)
}

function extractXhsNoteId(url) {
  if (!url) return ''
  try {
    const u = new URL(url)
    const seg = u.pathname.split('/').filter(Boolean).pop() || ''
    return seg.trim()
  }
  catch {
    return String(url).split('/').pop()?.split('?')[0] || ''
  }
}

async function readJsonSafe(filePath, fallback) {
  if (!filePath || !existsSync(filePath)) return fallback
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  }
  catch {
    return fallback
  }
}

async function writeJsonPretty(filePath, data) {
  await mkdir(resolve(filePath, '..'), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

export async function loadCurationState() {
  return readJsonSafe(curationFilePath, { items: {}, updatedAt: null })
}

export async function updateCurationItem(itemId, patch) {
  const state = await loadCurationState()
  const prev = state.items[itemId] || {}
  state.items[itemId] = {
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  }
  state.updatedAt = new Date().toISOString()
  await writeJsonPretty(curationFilePath, state)
  return state.items[itemId]
}

function mapTagToDomain(tag, text = '') {
  const hay = `${tag || ''} ${text || ''}`
  if (/\b(agent|memory|记忆|上下文|context|mcp|multi-agent|多智能体|rsi|自我进化|self-evolv|self-improv|rag|graphrag|letta|mem0)\b/i.test(hay))
    return 'Agent与记忆'
  if (tag === '大模型' || /\b(llm|transformer|diffusion|rlhf|grpo|reasoning|大模型|微调|推理|预训练|benchmark|arxiv)\b/i.test(hay))
    return '大模型科研'
  if (tag === '客服与对话' || /(客服|联络中心|crm|工单|语音对话|call centre|intercom|twilio)/i.test(hay))
    return '客服与对话'
  if (tag === '投资' || tag === '股票证券' || /(财报|融资|估值|美联储|央行|a股|港股|美股|etf|IPO)/i.test(hay))
    return '投资与证券'
  if (/(成长|学习方法|精力|专注|习惯|认知|复盘|职业规划)/.test(hay))
    return '个人成长'
  if (tag === '程序员' || /\b(rust|golang|python|typescript|postgres|redis|kubernetes|docker|linux|架构|编译器|开源)\b/i.test(hay))
    return '程序员与架构'
  if (tag === '科技')
    return '大厂与行业'
  return '其他'
}

function heuristicScore(item) {
  const text = `${item.title} ${item.summary} ${item.content || ''} ${(item.keywords || []).join(' ')}`
  let score = 52
  if (item.isXhsFavorite) score += 26
  if (item.isWatchedHistory) score += 10
  if (item.content && item.content.length > 200) score += 8

  if (/\b(agent|memory|记忆系统|上下文工程|context engineering|rsi|self-evolv|self-improv|自我进化|知识图谱|graphrag|mcp|claude code)\b/i.test(text))
    score += 20
  else if (/\b(llm|arxiv|benchmark|论文|开源|架构|性能优化|deepmind|anthropic|openai)\b/i.test(text))
    score += 12

  if (/(卖课|训练营|私信领|扣1|副业变现|月入|焦虑|零基础转行|保姆级安装教程|内推码速领)/.test(text))
    score -= 35

  if (item.platform === 'xhs' && item.metrics?.likes >= 500) score += 5
  if (item.platform === 'bilibili' && item.metrics?.play >= 20000) score += 5

  return Math.max(8, Math.min(96, Math.round(score)))
}

/** 从文本中提取显式的一手链接线索（arXiv ID / GitHub owner/repo / 官方链接） */
function extractExplicitPrimaryClues(item) {
  const combined = `${item.url || ''}\n${item.title || ''}\n${item.summary || ''}\n${item.content || ''}`
  const arxivIds = new Set()
  const githubSlugs = new Set()
  const directBadges = []

  for (const rule of PRIMARY_HOST_LABELS) {
    if (rule.test.test(item.url || '')) {
      directBadges.push({ kind: rule.kind, label: rule.label, url: item.url, verified: true, direct: true })
      break
    }
  }

  const arxivRegex = /(?:arxiv\.org\/(?:abs|pdf|html)\/|arXiv:\s*)(\d{4}\.\d{4,5})(?:v\d+)?/gi
  for (const m of combined.matchAll(arxivRegex)) {
    arxivIds.add(m[1])
  }

  const ghRegex = /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/gi
  for (const m of combined.matchAll(ghRegex)) {
    const owner = m[1]
    const repo = m[2].replace(/\.git$/i, '').replace(/[).,;]+$/, '')
    if (!IGNORED_GITHUB_OWNERS.has(owner.toLowerCase()) && repo.length >= 2) {
      githubSlugs.add(`${owner}/${repo}`)
    }
  }

  return {
    arxivIds: [...arxivIds].slice(0, 2),
    githubSlugs: [...githubSlugs].slice(0, 2),
    directBadges,
  }
}

/** 查询 arXiv API（按 ID 或搜索词） */
async function queryArxiv({ id, query }, cache) {
  const cacheKey = id ? `arxiv:id:${id}` : `arxiv:q:${query.toLowerCase().trim()}`
  if (cacheKey in cache) return cache[cacheKey]

  const apiUrl = id
    ? `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`
    : `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&max_results=3`

  try {
    const res = await fetch(apiUrl, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(9000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const xml = await res.text()
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => {
      const block = m[1]
      const entryId = block.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim() || ''
      const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, ' ').trim() || ''
      const summary = block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]?.replace(/\s+/g, ' ').trim() || ''
      const published = block.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim() || ''
      const authors = [...block.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map(a => a[1].trim()).slice(0, 4)
      const arxivId = entryId.match(/(\d{4}\.\d{4,5})/)?.[1] || id || ''
      return {
        kind: 'arxiv',
        label: arxivId ? `arXiv:${arxivId}` : 'arXiv 论文',
        arxivId,
        title: rawTitle,
        authors,
        published: published ? published.slice(0, 10) : null,
        abstract: summary.slice(0, 460),
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : entryId,
        pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}` : null,
        verified: true,
      }
    })

    let picked = null
    if (id && entries.length) {
      picked = entries[0]
    }
    else if (query && entries.length) {
      const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 4)
      for (const cand of entries) {
        const hay = `${cand.title} ${cand.abstract}`.toLowerCase()
        const hitCount = tokens.filter(t => hay.includes(t)).length
        if (tokens.length && hitCount >= Math.max(1, Math.ceil(tokens.length * 0.5))) {
          picked = cand
          break
        }
      }
    }
    cache[cacheKey] = picked
    return picked
  }
  catch {
    return null
  }
}

/** 查询 GitHub Repo（精确 slug 或搜索词） */
async function queryGitHub({ slug, query }, cache) {
  const cacheKey = slug ? `gh:slug:${slug.toLowerCase()}` : `gh:q:${query.toLowerCase().trim()}`
  if (cacheKey in cache) return cache[cacheKey]

  const headers = {
    'user-agent': UA,
    accept: 'application/vnd.github+json',
    ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
  }

  try {
    if (slug) {
      const res = await fetch(`https://api.github.com/repos/${slug}`, { headers, signal: AbortSignal.timeout(8000) })
      if (!res.ok) {
        if (res.status === 404) cache[cacheKey] = null
        return null
      }
      const repo = await res.json()
      const card = {
        kind: 'github',
        label: `GitHub · ${repo.full_name}`,
        repo: repo.full_name,
        title: repo.full_name,
        description: (repo.description || '').slice(0, 260),
        stars: repo.stargazers_count ?? 0,
        language: repo.language || null,
        updatedAt: repo.pushed_at ? repo.pushed_at.slice(0, 10) : null,
        url: repo.html_url,
        verified: true,
      }
      cache[cacheKey] = card
      return card
    }

    if (query) {
      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=3`,
        { headers, signal: AbortSignal.timeout(8000) },
      )
      if (!res.ok) return null
      const data = await res.json()
      const items = data.items || []
      const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3)
      let picked = null
      for (const repo of items) {
        const hay = `${repo.full_name} ${repo.description || ''}`.toLowerCase()
        const hitCount = tokens.filter(t => hay.includes(t)).length
        if (tokens.length && hitCount >= Math.max(1, Math.ceil(tokens.length * 0.6)) && (repo.stargazers_count ?? 0) >= 15) {
          picked = {
            kind: 'github',
            label: `GitHub · ${repo.full_name}`,
            repo: repo.full_name,
            title: repo.full_name,
            description: (repo.description || '').slice(0, 260),
            stars: repo.stargazers_count ?? 0,
            language: repo.language || null,
            updatedAt: repo.pushed_at ? repo.pushed_at.slice(0, 10) : null,
            url: repo.html_url,
            verified: true,
          }
          break
        }
      }
      cache[cacheKey] = picked
      return picked
    }
  }
  catch {
    return null
  }
  return null
}

/** 查询 Hacker News Algolia 讨论与原链 */
async function queryHackerNews(query, cache) {
  const cacheKey = `hn:q:${query.toLowerCase().trim()}`
  if (cacheKey in cache) return cache[cacheKey]

  try {
    const res = await fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=3`,
      { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) },
    )
    if (!res.ok) return null
    const data = await res.json()
    const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3)
    let picked = null
    for (const hit of data.hits || []) {
      const hay = `${hit.title || ''} ${hit.url || ''}`.toLowerCase()
      const hitCount = tokens.filter(t => hay.includes(t)).length
      if (tokens.length && hitCount >= Math.max(1, Math.ceil(tokens.length * 0.6)) && (hit.points ?? 0) >= 10) {
        picked = {
          kind: 'hn',
          label: `HN ${hit.points} pts · ${hit.num_comments ?? 0} 评`,
          title: hit.title,
          points: hit.points ?? 0,
          comments: hit.num_comments ?? 0,
          url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          primaryUrl: hit.url || null,
          published: hit.created_at ? hit.created_at.slice(0, 10) : null,
          verified: true,
        }
        break
      }
    }
    cache[cacheKey] = picked
    return picked
  }
  catch {
    return null
  }
}

async function runWithConcurrency(tasks, concurrency = 5) {
  const results = new Array(tasks.length)
  let cursor = 0
  async function worker() {
    while (cursor < tasks.length) {
      const i = cursor++
      results[i] = await tasks[i]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()))
  return results
}

/** 采集并合并本机缓存的所有多源条目 */
async function collectNormalizedItems(date) {
  const sourcesCfg = await readJsonSafe(resolve(rootDir, 'scripts/fresh-sources.json'), { sources: [] })
  const freshPath = resolve(rootDir, `scripts/.cache/fresh-${date}.json`)
  let effectiveFreshPath = freshPath
  if (!existsSync(effectiveFreshPath)) {
    const cacheRoot = resolve(rootDir, 'scripts/.cache')
    if (existsSync(cacheRoot)) {
      const freshFiles = (await readdir(cacheRoot)).filter(n => /^fresh-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()
      if (freshFiles.length) effectiveFreshPath = resolve(cacheRoot, freshFiles.at(-1))
    }
  }
  const freshRaw = await readJsonSafe(effectiveFreshPath, [])

  const xhsLatestPath = await findLatestScrapeJson(resolve(rootDir, 'scripts/.cache/xhs'))
  const xhsRaw = await readJsonSafe(xhsLatestPath, null)
  const xhsHistory = await readJsonSafe(resolve(rootDir, 'scripts/.cache/xhs/history.json'), {})

  const biliLatestPath = await findLatestScrapeJson(resolve(rootDir, 'scripts/.cache/bilibili'))
  const biliRaw = await readJsonSafe(biliLatestPath, null)
  const biliHistory = await readJsonSafe(resolve(rootDir, 'scripts/.cache/bilibili/history.json'), {})

  const plan = await readJsonSafe(resolve(rootDir, `scripts/.cache/plan-${date}.json`), null)
  const profile = await readJsonSafe(resolve(rootDir, 'scripts/fresh-profile.json'), {})

  const itemMap = new Map()
  const upsert = (id, payload) => {
    const existing = itemMap.get(id)
    if (!existing) {
      itemMap.set(id, payload)
      return
    }
    existing.keywords = [...new Set([...(existing.keywords || []), ...(payload.keywords || [])])]
    if (!existing.content && payload.content) existing.content = payload.content
    if (!existing.summary && payload.summary) existing.summary = payload.summary
    if (!existing.published && payload.published) existing.published = payload.published
    if (payload.isXhsFavorite) existing.isXhsFavorite = true
    if (payload.isWatchedHistory) existing.isWatchedHistory = true
    existing.metrics = {
      ...existing.metrics,
      ...Object.fromEntries(Object.entries(payload.metrics || {}).filter(([, v]) => v)),
    }
  }

  // 1) RSS / Tech Feeds
  for (const src of freshRaw) {
    const list = src.recent?.length ? src.recent : (src.items || []).slice(0, 10)
    for (const raw of list) {
      if (!raw.title || !raw.url) continue
      const id = `rss:${shortHash(raw.url)}`
      upsert(id, {
        id,
        platform: 'rss',
        platformLabel: src.name || src.id,
        sourceId: src.id,
        sourceTag: src.tag || '科技',
        title: cleanText(raw.title),
        url: raw.url,
        author: src.name || '',
        published: raw.published || null,
        summary: cleanText(raw.summary),
        content: '',
        keywords: [src.tag].filter(Boolean),
        metrics: {},
        isXhsFavorite: false,
        isWatchedHistory: false,
      })
    }
  }

  // 2) 小红书（先索引收藏与浏览记录，再合并最新搜索/发现页与精读正文）
  const favNoteIds = new Set()
  for (const fav of xhsHistory.favorites || []) {
    const noteId = extractXhsNoteId(fav.url)
    if (!noteId || !fav.title) continue
    favNoteIds.add(noteId)
    const id = `xhs:${noteId}`
    upsert(id, {
      id,
      platform: 'xhs',
      platformLabel: '小红书 · 我的收藏',
      sourceId: 'xhs-favorites',
      sourceTag: '小红书收藏',
      title: fav.title.trim(),
      url: fav.url,
      author: fav.author || '',
      published: null,
      summary: '',
      content: '',
      keywords: ['我的收藏'],
      metrics: { likes: parseChineseCount(fav.stats), likesRaw: fav.stats || '' },
      isXhsFavorite: true,
      isWatchedHistory: false,
    })
  }

  const histNoteIds = new Set()
  for (const h of (xhsHistory.history || []).slice(0, 18)) {
    const noteId = extractXhsNoteId(h.url)
    if (noteId) histNoteIds.add(noteId)
  }

  for (const group of xhsRaw?.sources || []) {
    for (const raw of group.items || []) {
      const noteId = extractXhsNoteId(raw.url)
      if (!noteId || !raw.title) continue
      const id = `xhs:${noteId}`
      upsert(id, {
        id,
        platform: 'xhs',
        platformLabel: group.name?.includes('发现页') ? '小红书 · 发现页' : '小红书',
        sourceId: `xhs:${group.name}`,
        sourceTag: '小红书',
        title: raw.title.trim(),
        url: raw.url,
        author: raw.author || '',
        published: raw.published || raw.publishedText || null,
        summary: (raw.summary || '').trim(),
        content: (raw.content || '').trim(),
        keywords: group.keyword ? [group.keyword] : [group.name].filter(Boolean),
        metrics: { likes: parseChineseCount(raw.stats), likesRaw: raw.stats || '' },
        isXhsFavorite: favNoteIds.has(noteId),
        isWatchedHistory: histNoteIds.has(noteId),
      })
    }
  }

  // 3) B站（观看历史 + 关键词搜索 + 精读简介热评）
  const watchedBvids = new Set()
  for (const h of (biliHistory.history || []).slice(0, 20)) {
    if (!h.bvid || !h.title) continue
    watchedBvids.add(h.bvid)
    // 仅将与技术/成长相关的观看历史纳入情报池，避免纯生活娱乐干扰
    if (/(AI|Agent|模型|代码|编程|架构|算法|科研|论文|系统|技术|学习|记忆|Claude|GPT|Rust|Python|Java|职场|投资)/i.test(`${h.title} ${h.tag || ''}`)) {
      const id = `bili:${h.bvid}`
      upsert(id, {
        id,
        platform: 'bilibili',
        platformLabel: 'B站 · 观看历史',
        sourceId: 'bili-history',
        sourceTag: h.tag || 'B站历史',
        title: h.title.trim(),
        url: h.url || `https://www.bilibili.com/video/${h.bvid}`,
        bvid: h.bvid,
        author: h.author || '',
        published: null,
        summary: h.tag ? `分区：${h.tag}` : '',
        content: '',
        keywords: ['观看历史', h.tag].filter(Boolean),
        metrics: {},
        isXhsFavorite: false,
        isWatchedHistory: true,
      })
    }
  }

  for (const group of biliRaw?.sources || []) {
    for (const raw of group.items || []) {
      const bvid = raw.bvid || (raw.url?.match(/\/video\/(BV[0-9A-Za-z]+)/)?.[1] ?? '')
      if (!bvid || !raw.title) continue
      const id = `bili:${bvid}`
      upsert(id, {
        id,
        platform: 'bilibili',
        platformLabel: 'B站',
        sourceId: `bili:${group.keyword || group.name}`,
        sourceTag: 'B站',
        title: raw.title.trim(),
        url: `https://www.bilibili.com/video/${bvid}`,
        bvid,
        author: raw.author || '',
        published: raw.published || null,
        summary: (raw.summary || '').trim(),
        content: (raw.content || '').trim(),
        keywords: [group.keyword || group.name].filter(Boolean),
        metrics: {
          play: Number(raw.play ?? 0),
          favorites: Number(raw.favorites ?? 0),
          danmaku: Number(raw.danmaku ?? 0),
          duration: raw.duration || '',
        },
        isXhsFavorite: false,
        isWatchedHistory: watchedBvids.has(bvid),
      })
    }
  }

  // 4) 信源健康雷达统计
  const freshById = new Map(freshRaw.map(s => [s.id, s]))
  const sourceHealth = {
    rss: (sourcesCfg.sources || []).map((cfg) => {
      const run = freshById.get(cfg.id)
      return {
        id: cfg.id,
        name: cfg.name,
        tag: cfg.tag,
        type: cfg.type,
        url: cfg.url,
        enabled: cfg.enabled !== false,
        note: cfg.note || '',
        status: cfg.enabled === false ? 'disabled' : (run?.status || 'unfetched'),
        error: run?.error || null,
        totalItems: run?.items?.length ?? 0,
        recent48hCount: run?.recent?.length ?? 0,
      }
    }),
    social: {
      xhs: {
        latestFile: xhsLatestPath ? basename(xhsLatestPath) : null,
        collectedAt: xhsRaw?.collectedAt || null,
        groupsCount: xhsRaw?.sources?.length ?? 0,
        okGroups: (xhsRaw?.sources || []).filter(s => s.status === 'ok').length,
        favoritesCount: xhsHistory.favorites?.length ?? 0,
        historyCount: xhsHistory.history?.length ?? 0,
        historyCollectedAt: xhsHistory.collectedAt || null,
        hasChromeProfile: existsSync(resolve(rootDir, 'scripts/.cache/chrome-xhs')),
      },
      bilibili: {
        latestFile: biliLatestPath ? basename(biliLatestPath) : null,
        collectedAt: biliRaw?.collectedAt || null,
        groupsCount: biliRaw?.sources?.length ?? 0,
        okGroups: (biliRaw?.sources || []).filter(s => s.status === 'ok').length,
        historyCount: biliHistory.history?.length ?? 0,
        historyCollectedAt: biliHistory.collectedAt || null,
        hasChromeProfile: existsSync(resolve(rootDir, 'scripts/.cache/chrome-bili')),
      },
    },
  }

  return {
    items: [...itemMap.values()],
    sourceHealth,
    plan,
    profile,
    meta: {
      freshFile: existsSync(effectiveFreshPath) ? basename(effectiveFreshPath) : null,
      xhsFile: xhsLatestPath ? basename(xhsLatestPath) : null,
      biliFile: biliLatestPath ? basename(biliLatestPath) : null,
    },
  }
}

const AI_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    evaluations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          signalScore: { type: 'integer', description: '0-100 信号分，硬核 Agent/记忆/上下文/RSI/大模型架构/系统工程给 78-98，普通科技资讯 50-75，营销卖课/水文/纯八卦给 5-35' },
          isNoise: { type: 'boolean', description: '是否为营销引流、空洞焦虑水帖、低质标题党或完全偏离技术/成长与市场核心关注的噪音' },
          domain: {
            type: 'string',
            enum: ['Agent与记忆', '大模型科研', '程序员与架构', '大厂与行业', '客服与对话', '投资与证券', '个人成长', '其他'],
          },
          insight: { type: 'string', description: '30-68 字的一句话硬核看点提炼：点明核心机制、真实结论或社区争议，拒绝空话' },
          clusterKey: { type: 'string', description: '若该条目指向具体技术事件/论文/开源项目/大厂发布，给出规范短主题名以便跨平台聚类（如 "FAST-Evolve 算法进化"、"Spotify Portal 降本 90%"）；若是泛泛个人经验帖填 ""' },
          traceType: {
            type: 'string',
            enum: ['arxiv', 'github', 'hn', 'none'],
            description: '若属于二手社媒笔记/视频/中文资讯且讨论了某篇具体论文、开源项目或海外工程博客，指示最应溯源的一手渠道；若自身已是一手源或无特定论文/仓库则填 none',
          },
          traceQuery: {
            type: 'string',
            description: '用于去 arXiv / GitHub / Hacker News 检索一手原链的精准英文关键词（如论文英文标题核心词或 repo 名），无则填 ""',
          },
        },
        required: ['id', 'signalScore', 'isNoise', 'domain', 'insight', 'clusterKey', 'traceType', 'traceQuery'],
      },
    },
  },
  required: ['evaluations'],
}

/** 调用 Gemini 对高优先级多源情报做批量信号打分、聚类命名与一手原链检索词提取 */
async function evaluateItemsWithGemini(items, profile, { forceAi = false } = {}) {
  const evalCache = forceAi ? {} : await readJsonSafe(aiEvalCachePath, {})

  // 挑选最值得 AI 深度打分与溯源的 Top 100 候选（覆盖所有收藏、精读、高赞社媒与核心技术 RSS）
  const rankedForAi = [...items].sort((a, b) => {
    const priA = (a.isXhsFavorite ? 1000 : 0) + (a.content ? 400 : 0) + heuristicScore(a)
    const priB = (b.isXhsFavorite ? 1000 : 0) + (b.content ? 400 : 0) + heuristicScore(b)
    return priB - priA
  })

  const needAi = rankedForAi
    .slice(0, 100)
    .filter(item => !evalCache[item.id] || (item.content && !evalCache[item.id].hadContent))

  if (needAi.length > 0) {
    await loadDotEnv()
    if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      const ai = await getGenAIClient()
      const batchSize = 35
      const batches = []
      for (let i = 0; i < needAi.length; i += batchSize) {
        batches.push(needAi.slice(i, i + batchSize))
      }

      console.log(`正在使用 Gemini 评估与聚类 ${needAi.length} 条多源情报（共 ${batches.length} 批）...`)
      await Promise.all(batches.map(async (batch, idx) => {
        const compactBatch = batch.map(item => ({
          id: item.id,
          platform: item.platformLabel,
          isFavorite: item.isXhsFavorite || undefined,
          title: item.title,
          author: item.author || undefined,
          url: item.url,
          summary: (item.content || item.summary || '').slice(0, 420),
          keywords: item.keywords?.slice(0, 4),
          metrics: item.metrics,
        }))

        const prompt = `你是服务于「一线程序员 & AI Agent 开发者」的情报总编。
用户画像与排除规则：
${JSON.stringify({ interests: profile.interests, exclude: profile.exclude }, null, 2)}

请对以下 ${compactBatch.length} 条来自 RSS、小红书、B站的多源候选情报逐条完成：
1. signalScore (0-100) 与 isNoise：严厉识别营销号、卖课引流、泛泛工具吹捧水帖（标记 isNoise=true, signalScore<=35）；对涉及 Agent 记忆系统、上下文工程、多智能体、RSI 自我进化、LLM 核心论文/底层工程、大厂架构实测的内容给高分（78-96）。
2. insight：用一句话（30-68字）提炼真正的干货结论、底层机制或工程争议。
3. clusterKey：如果多条跨平台内容在讲同一个具体发布/论文/工程案例，给它们完全一致的简短规范事件名（如 "Spotify Portal 降本 90%"、"FAST-Evolve 算法进化"），方便自动聚合成跨平台事件簇；普通经验帖留空字符串 ""。
4. traceType & traceQuery：许多小红书笔记、B站视频或中文报道是“二手解读”且没给原链接。若它明确对应某篇 arXiv 论文、GitHub 开源项目或海外大厂/HN 技术文章，请给出精准英文检索词以便程序自动去 API 查出一手原链！

待评估条目：
${JSON.stringify(compactBatch)}`

        try {
          const parsed = await createJsonInteraction({
            ai,
            input: prompt,
            schema: AI_BATCH_SCHEMA,
          })
          for (const ev of parsed.evaluations || []) {
            const srcItem = batch.find(b => b.id === ev.id)
            evalCache[ev.id] = {
              ...ev,
              hadContent: Boolean(srcItem?.content),
              evaluatedAt: new Date().toISOString(),
            }
          }
          console.log(`  ✓ 批次 ${idx + 1}/${batches.length} 完成（${parsed.evaluations?.length ?? 0} 条）`)
        }
        catch (err) {
          console.warn(`  ⚠ 批次 ${idx + 1} AI 评估降级为启发式规则：${err.message}`)
        }
      }))

      await writeJsonPretty(aiEvalCachePath, evalCache)
    }
  }

  return evalCache
}

/** 构建完整情报库并执行一手原链自动溯源 */
export async function buildIntelHub({
  date = shanghaiDate(),
  useAi = true,
  forceAi = false,
  maxTrace = 32,
} = {}) {
  await mkdir(intelCacheDir, { recursive: true })
  const startedAt = Date.now()

  const { items, sourceHealth, plan, profile, meta } = await collectNormalizedItems(date)
  const evalCache = useAi
    ? await evaluateItemsWithGemini(items, profile, { forceAi })
    : await readJsonSafe(aiEvalCachePath, {})

  const tracesCache = await readJsonSafe(tracesCachePath, {})
  const curation = await loadCurationState()

  // 合并评估信息与显式线索
  for (const item of items) {
    const ev = evalCache[item.id]
    const hScore = heuristicScore(item)
    item.signalScore = ev?.signalScore ?? hScore
    item.isNoise = ev?.isNoise ?? (hScore < 36)
    item.domain = ev?.domain || mapTagToDomain(item.sourceTag, `${item.title} ${item.summary} ${item.content}`)
    item.insight = ev?.insight || (item.content ? item.content.split(/\r?\n/)[0].slice(0, 88) : item.summary.slice(0, 88)) || ''
    item.clusterKey = (ev?.clusterKey || '').trim()
    item.traceHint = ev?.traceType && ev.traceType !== 'none' && ev.traceQuery
      ? { type: ev.traceType, query: ev.traceQuery.trim() }
      : null
    item.aiEvaluated = Boolean(ev)

    const clues = extractExplicitPrimaryClues(item)
    item.explicitClues = clues
    item.primarySources = [...clues.directBadges]

    const cur = curation.items[item.id] || {}
    item.starred = Boolean(cur.starred)
    item.muted = Boolean(cur.muted)
    item.userNote = cur.userNote || ''
    item.draftPath = cur.draftPath || null
  }

  // 挑选需要执行网络 API 一手溯源的高价值条目
  const traceCandidates = [...items]
    .filter(i => !i.isNoise && (
      i.explicitClues.arxivIds.length > 0
      || i.explicitClues.githubSlugs.length > 0
      || (i.traceHint && i.primarySources.length === 0)
    ))
    .sort((a, b) => (b.isXhsFavorite ? 20 : 0) + b.signalScore - ((a.isXhsFavorite ? 20 : 0) + a.signalScore))
    .slice(0, maxTrace)

  if (traceCandidates.length > 0) {
    console.log(`正在为 ${traceCandidates.length} 条高价值情报溯源一手原链（arXiv / GitHub / HN）...`)
    const tasks = traceCandidates.map(item => async () => {
      const found = [...item.primarySources]
      const seenUrls = new Set(found.map(f => f.url))
      const addCard = (card) => {
        if (card && card.url && !seenUrls.has(card.url)) {
          seenUrls.add(card.url)
          found.push(card)
        }
      }

      for (const aid of item.explicitClues.arxivIds) {
        addCard(await queryArxiv({ id: aid }, tracesCache))
      }
      for (const slug of item.explicitClues.githubSlugs) {
        addCard(await queryGitHub({ slug }, tracesCache))
      }

      if (item.traceHint && found.filter(f => !f.direct).length === 0) {
        const { type, query } = item.traceHint
        if (type === 'arxiv') {
          addCard(await queryArxiv({ query }, tracesCache))
        }
        else if (type === 'github') {
          addCard(await queryGitHub({ query }, tracesCache))
        }
        else if (type === 'hn') {
          addCard(await queryHackerNews(query, tracesCache))
        }
        // 若首选未命中，对高分社媒线索做一次轻量互补兜底查询
        if (found.length === 0 && item.platform !== 'rss') {
          if (type !== 'github') addCard(await queryGitHub({ query }, tracesCache))
          if (found.length === 0 && type !== 'hn') addCard(await queryHackerNews(query, tracesCache))
        }
      }

      item.primarySources = found
    })

    await runWithConcurrency(tasks, 5)
    await writeJsonPretty(tracesCachePath, tracesCache)
  }

  // 按信号分降序排列（收藏与有溯源结果的微幅加权）
  items.sort((a, b) => {
    const rankA = a.signalScore + (a.starred ? 25 : 0) + (a.isXhsFavorite ? 8 : 0) + (a.primarySources.length ? 4 : 0)
    const rankB = b.signalScore + (b.starred ? 25 : 0) + (b.isXhsFavorite ? 8 : 0) + (b.primarySources.length ? 4 : 0)
    return rankB - rankA
  })

  // 构建跨平台事件簇（Story Clusters）
  const clusterBuckets = new Map()
  for (const item of items) {
    if (item.isNoise || item.muted) continue
    if (!item.clusterKey) continue
    const normKey = item.clusterKey.toLowerCase().replace(/[\s·\-_:：]+/g, '')
    if (!clusterBuckets.has(normKey)) {
      clusterBuckets.set(normKey, {
        key: normKey,
        title: item.clusterKey,
        domain: item.domain,
        items: [],
      })
    }
    clusterBuckets.get(normKey).items.push(item)
  }

  const clusters = [...clusterBuckets.values()]
    .filter(c => c.items.length >= 2 || (c.items[0]?.primarySources?.length > 0 && c.items[0]?.signalScore >= 82))
    .map((c) => {
      const platforms = [...new Set(c.items.map(i => i.platform))]
      const maxScore = Math.max(...c.items.map(i => i.signalScore))
      const primaryMap = new Map()
      for (const i of c.items) {
        for (const p of i.primarySources || []) {
          if (!primaryMap.has(p.url)) primaryMap.set(p.url, p)
        }
      }
      return {
        id: `cluster:${shortHash(c.key)}`,
        title: c.title,
        domain: c.domain,
        signalScore: maxScore,
        isCrossPlatform: platforms.length >= 2,
        platforms,
        itemCount: c.items.length,
        leadInsight: c.items[0]?.insight || '',
        primarySources: [...primaryMap.values()],
        itemIds: c.items.map(i => i.id),
      }
    })
    .sort((a, b) => (b.isCrossPlatform ? 12 : 0) + b.signalScore - ((a.isCrossPlatform ? 12 : 0) + a.signalScore))

  // 清理内部临时字段
  for (const item of items) {
    delete item.explicitClues
  }

  const stats = {
    totalItems: items.length,
    highSignalCount: items.filter(i => !i.isNoise && i.signalScore >= 75).length,
    noiseFoldedCount: items.filter(i => i.isNoise).length,
    tracedItemsCount: items.filter(i => i.primarySources?.some(p => !p.direct)).length,
    withPrimaryCount: items.filter(i => i.primarySources?.length > 0).length,
    crossPlatformClusters: clusters.filter(c => c.isCrossPlatform).length,
    totalClusters: clusters.length,
    byPlatform: {
      rss: items.filter(i => i.platform === 'rss').length,
      xhs: items.filter(i => i.platform === 'xhs').length,
      bilibili: items.filter(i => i.platform === 'bilibili').length,
      xhsFavorites: items.filter(i => i.isXhsFavorite).length,
    },
    rssSourcesOk: sourceHealth.rss.filter(s => s.status === 'ok').length,
    rssSourcesEnabled: sourceHealth.rss.filter(s => s.enabled).length,
  }

  const hub = {
    version: 2,
    date,
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    meta,
    stats,
    plan,
    sourceHealth,
    clusters,
    items,
  }

  await writeJsonPretty(hubFilePath, hub)
  console.log(
    `情报中枢构建完成 (${hub.elapsedMs}ms)：总计 ${stats.totalItems} 条 | 高信号 ${stats.highSignalCount} 条 | 折叠噪音 ${stats.noiseFoldedCount} 条 | 一手原链覆盖 ${stats.withPrimaryCount} 条（跨源溯源 ${stats.tracedItemsCount} 条） | 事件簇 ${stats.totalClusters} 个`,
  )
  return hub
}

/** 针对看板单条情报按需即时触发深度一手原链溯源 */
export async function traceSingleItemOnDemand(itemId, customQuery = '') {
  const hub = await readJsonSafe(hubFilePath, null)
  if (!hub) throw new Error('尚未生成情报库，请先运行同步')
  const item = hub.items.find(i => i.id === itemId)
  if (!item) throw new Error(`未找到条目：${itemId}`)

  const tracesCache = await readJsonSafe(tracesCachePath, {})
  let queries = []

  if (customQuery.trim()) {
    queries = [
      { type: 'arxiv', query: customQuery.trim() },
      { type: 'github', query: customQuery.trim() },
      { type: 'hn', query: customQuery.trim() },
    ]
  }
  else {
    await loadDotEnv()
    if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      const ai = await getGenAIClient()
      const hint = await createJsonInteraction({
        ai,
        input: `请根据以下技术情报标题与正文，推断其最可能对应的 arXiv 论文英文检索词、GitHub 仓库检索词与 Hacker News 英文标题关键词：\n标题：${item.title}\n作者/来源：${item.author || item.platformLabel}\n内容：${(item.content || item.summary || '').slice(0, 1200)}`,
        schema: {
          type: 'object',
          properties: {
            arxivQuery: { type: 'string' },
            githubQuery: { type: 'string' },
            hnQuery: { type: 'string' },
          },
          required: ['arxivQuery', 'githubQuery', 'hnQuery'],
        },
      })
      if (hint.arxivQuery) queries.push({ type: 'arxiv', query: hint.arxivQuery })
      if (hint.githubQuery) queries.push({ type: 'github', query: hint.githubQuery })
      if (hint.hnQuery) queries.push({ type: 'hn', query: hint.hnQuery })
    }
  }

  const found = [...(item.primarySources || [])]
  const seen = new Set(found.map(f => f.url))
  for (const q of queries) {
    // 强制绕过旧 null 缓存以便重新深搜
    delete tracesCache[`${q.type === 'github' ? 'gh' : q.type}:q:${q.query.toLowerCase().trim()}`]
    const card = q.type === 'arxiv'
      ? await queryArxiv({ query: q.query }, tracesCache)
      : q.type === 'github'
        ? await queryGitHub({ query: q.query }, tracesCache)
        : await queryHackerNews(q.query, tracesCache)
    if (card && !seen.has(card.url)) {
      seen.add(card.url)
      found.push(card)
    }
  }

  item.primarySources = found
  await writeJsonPretty(tracesCachePath, tracesCache)
  await writeJsonPretty(hubFilePath, hub)
  return item
}

/** 从看板选定 1~N 条情报，结合已溯源的一手摘要生成 Valaxy 博客深度技术草稿（draft: true） */
export async function generateWorkbenchResearchDraft({
  itemIds = [],
  customAngle = '',
  date = shanghaiDate(),
} = {}) {
  if (!itemIds.length) throw new Error('请至少选择 1 条情报线索')
  const hub = await readJsonSafe(hubFilePath, null)
  if (!hub) throw new Error('情报库尚未初始化')

  const selected = hub.items.filter(i => itemIds.includes(i.id))
  if (!selected.length) throw new Error('未在情报库中找到选定条目')

  const profile = await readJsonSafe(resolve(rootDir, 'scripts/fresh-profile.json'), {})
  const ai = await getGenAIClient()
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen'

  const dossier = selected.map(item => ({
    title: item.title,
    platform: item.platformLabel,
    author: item.author,
    url: item.url,
    domain: item.domain,
    insight: item.insight,
    content: (item.content || item.summary || '').slice(0, 3500),
    userNote: item.userNote || undefined,
    tracedPrimarySources: item.primarySources || [],
  }))

  const prompt = `你是一线 AI Agent 架构师与技术博客作者。请基于以下在「多源情报看板」中精选出的 ${selected.length} 条技术情报（含已自动溯源的 arXiv 论文摘要 / GitHub 仓库元数据 / 社媒精读正文与热评），撰写一篇高质量、克制理性的结构化技术精读笔记草稿（Valaxy Markdown 格式）。

用户技术背景与兴趣：
${JSON.stringify(profile.interests || [], null, 2)}
${customAngle ? `\n用户指定的切入视角/追问：\n${customAngle}\n` : ''}

精选情报与一手溯源档案：
${JSON.stringify(dossier, null, 2)}

严格写作规范：
1. YAML frontmatter（直接以 --- 开头，不要包裹外层代码块）：
   - title: 精准、有技术含量的标题
   - date: ${date}
   - categories: 技术笔记
   - tags: [Agent, LLM, 科研精读]（可按实际主题微调）
   - draft: true
   - description: 80 字以内核心机制概括
2. 正文结构：
   - ## 核心问题与关注价值（点明它解决什么真实痛点，与现有方案的差异）
   - ## 底层机制与架构拆解（善用清晰的对比表格或 Mermaid / ASCII 架构流程框图讲透原理）
   - ## 社区体感、局限与待核验边界（结合小红书/B站/HN 评论视角，明确区分哪些是一手已验证事实、哪些是二手转述需后续读源码/论文全文核对，绝不编造实验指标）
   - ## 一手原链与原始线索索引（完整保留所有一手 arXiv/GitHub/HN 链接与原帖链接）`

  const res = await ai.interactions.create({
    model,
    input: prompt,
  })
  const md = (res.output_text || '').replace(/^```markdown\s*|\s*```$/g, '').trim()
  if (!md) throw new Error('Gemini 未返回有效草稿内容')

  const slugSeed = selected[0].id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  const fileName = `research-${date}-${slugSeed.slice(0, 16)}.md`
  const postsDir = resolve(rootDir, 'pages/posts')
  await mkdir(postsDir, { recursive: true })
  const outPath = resolve(postsDir, fileName)
  await writeFile(outPath, `${md}\n`, 'utf8')

  const relPath = `pages/posts/${fileName}`
  for (const item of selected) {
    item.draftPath = relPath
    await updateCurationItem(item.id, { draftPath: relPath })
  }
  await writeJsonPretty(hubFilePath, hub)

  return {
    fileName,
    relPath,
    markdown: md,
    itemCount: selected.length,
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)
if (isMain) {
  const args = process.argv.slice(2)
  const dateIdx = args.indexOf('--date')
  const date = dateIdx !== -1 && args[dateIdx + 1] ? args[dateIdx + 1] : shanghaiDate()
  const maxIdx = args.indexOf('--max-trace')
  const maxTrace = maxIdx !== -1 && args[maxIdx + 1] ? Number(args[maxIdx + 1]) : 32
  const useAi = !args.includes('--no-ai')
  const forceAi = args.includes('--force-ai')

  buildIntelHub({ date, useAi, forceAi, maxTrace }).catch((err) => {
    console.error('情报中枢构建失败：', err)
    process.exit(1)
  })
}
