#!/usr/bin/env node
/**
 * Idempotent static knowledge graph & Hai Tai companion builder for Alive0103.github.io.
 *
 * Scans pages/{posts,essays,books,fresh}/**\/*.md (excluding index.md & empty stubs),
 * merges rich curated semantic nodes/edges/trails with live frontmatter/headings/stats,
 * and auto-synthesizes cluster, concept links, cross-article semantic edges, and Hai Tai
 * multi-stage companion lines for any newly added articles (e.g. NLP-NER, Knowledge-Graph).
 *
 * Outputs:
 *   - public/data/knowledge-graph.json  (lazy-fetched on /graph/ and article pages)
 *   - data/pet-companion.ts             (typed companion data lazy-loaded by BlogPet.vue)
 *
 * Usage:
 *   node scripts/build-knowledge-graph.mjs
 */

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { articlesEssaysSeed } from './seed/articles-essays.mjs'
import { articlesTechWorkSeed } from './seed/articles-tech-work.mjs'
import { articleConceptLinks, clusters, concepts, semanticEdges, trails } from './seed/graph-taxonomy.mjs'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pagesDir = join(rootDir, 'pages')
const SCAN_FOLDERS = ['posts', 'essays', 'books', 'fresh']

const SECTION_META = {
  tech: { label: '技术', folder: 'posts/tech' },
  work: { label: '工作', folder: 'posts/work' },
  things: { label: '思考', folder: 'posts/things' },
  research: { label: '科研精读', folder: 'posts' },
  essays: { label: '随笔', folder: 'essays' },
  books: { label: '书摘', folder: 'books' },
  fresh: { label: '新鲜事', folder: 'fresh' },
}

const RELATION_LABELS = {
  echo: '逻辑呼应',
  complement: '结构互补',
  tension: '观点张力',
  evolution: '思想演进',
}

/** Recursively gather markdown files under a directory. */
async function collectMarkdownFiles(dir) {
  const results = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  }
  catch {
    return results
  }
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...await collectMarkdownFiles(full))
    }
    else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full)
    }
  }
  return results
}

/** Parse YAML frontmatter cleanly without external YAML dependencies. */
function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) {
    return { data: {}, body: normalized }
  }
  const endIdx = normalized.indexOf('\n---\n', 4)
  const altEndIdx = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : endIdx
  if (altEndIdx === -1) {
    return { data: {}, body: normalized }
  }
  const fmBlock = normalized.slice(4, altEndIdx)
  const body = normalized.slice(altEndIdx + 5)
  const data = {}
  const lines = fmBlock.split('\n')

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim() || line.trim().startsWith('#'))
      continue

    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!match)
      continue

    const key = match[1]
    let val = match[2].trim()

    // Multiline YAML list
    if (!val) {
      const list = []
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) {
        i++
        list.push(stripQuotes(lines[i].replace(/^\s*-\s+/, '').trim()))
      }
      if (list.length) {
        data[key] = list
        continue
      }
      data[key] = ''
      continue
    }

    // Multiline block scalar (> or |)
    if (val === '>' || val === '|') {
      const chunks = []
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || !lines[i + 1].trim())) {
        i++
        chunks.push(lines[i].trim())
      }
      data[key] = chunks.join(val === '>' ? ' ' : '\n').trim()
      continue
    }

    // Inline YAML array [a, b]
    if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim()
      data[key] = inner
        ? inner.split(',').map(s => stripQuotes(s.trim())).filter(Boolean)
        : []
      continue
    }

    val = stripQuotes(val)
    if (val === 'true') data[key] = true
    else if (val === 'false') data[key] = false
    else if (/^\d+$/.test(val)) data[key] = Number.parseInt(val, 10)
    else data[key] = val
  }

  return { data, body }
}

function stripQuotes(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
    return s.slice(1, -1)
  return s
}

/** Strip markdown & component markup to get clean readable prose. */
function cleanMarkdownText(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?PodcastThought>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Count Chinese characters + English/numeric words, matching site.config.ts (cn: 300, en: 200). */
function computeStats(cleanText) {
  const cnMatches = cleanText.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) || []
  const withoutCn = cleanText.replace(/[\u4E00-\u9FFF\u3400-\u4DBF]/g, ' ')
  const enWords = withoutCn.match(/[A-Za-z0-9_]+/g) || []
  const wordCount = cnMatches.length + enWords.length
  const readingTime = Math.max(1, Math.round(cnMatches.length / 300 + enWords.length / 200))
  return { wordCount, readingTime }
}

/** Extract ## and ### headings + their first concise sentence for section-aware companion fallback. */
function extractHeadingsAndSnippets(body) {
  const lines = body.replace(/```[\s\S]*?```/g, '').split('\n')
  const headings = []
  let currentHeading = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    const hMatch = line.match(/^(#{2,3})\s+(.+)$/)
    if (hMatch) {
      const level = hMatch[1].length
      const text = cleanMarkdownText(hMatch[2]).replace(/\s+#+$/, '').trim()
      if (text && !/^来源与回听索引|^回听索引|^参考资料/.test(text)) {
        currentHeading = { level, text, snippet: '' }
        headings.push(currentHeading)
      }
      else {
        currentHeading = null
      }
      continue
    }

    if (currentHeading && !currentHeading.snippet && line && !line.startsWith('>') && !line.startsWith('|') && !line.startsWith('![') && !line.startsWith('<')) {
      const cleaned = cleanMarkdownText(line)
      if (cleaned.length >= 16) {
        const sentence = cleaned.split(/[。！？!?]/)[0]?.trim() || cleaned
        currentHeading.snippet = sentence.slice(0, 72)
      }
    }
  }
  return headings
}

function detectSection(relPath) {
  if (relPath.startsWith('posts/tech/')) return 'tech'
  if (relPath.startsWith('posts/work/')) return 'work'
  if (relPath.startsWith('posts/things/')) return 'things'
  if (relPath.startsWith('posts/')) return 'research'
  if (relPath.startsWith('essays/')) return 'essays'
  if (relPath.startsWith('books/')) return 'books'
  if (relPath.startsWith('fresh/')) return 'fresh'
  return 'tech'
}

/** Auto-classify cluster when an article isn't explicitly curated in the seed. */
function inferCluster(article, cleanText) {
  const text = `${article.title} ${article.tags.join(' ')} ${cleanText.slice(0, 1200)}`.toLowerCase()
  const scores = {
    'agent-intelligence': 0,
    'engineering-systems': 0,
    'workplace-org': 0,
    'macro-cycles': 0,
    'subjectivity-life': 0,
  }

  const rules = {
    'agent-intelligence': ['agent', 'llm', 'ner', 'nlp', 'knowledge graph', '知识图谱', 'rag', 'continual learning', '灾难性遗忘', 'react', 'rsi', '记忆', '熵', '大模型', '蒸馏', '推理', '模型', 'transformer'],
    'engineering-systems': ['代码', '架构', '工程', '规范', '重构', '测试', 'valaxy', 'vue', 'ddd', '对话', '客服', '系统', '接口', '数据库', '缓存', '高并发'],
    'workplace-org': ['职场', '公司', '升职', '同事', '领导', '实习', '面试', '汇报', '边界', '协作', '权限', '团队'],
    'macro-cycles': ['投资', '基金', '通胀', '贬值', '汇率', '银行', '周期', '股市', '黄金', '资产', '杠杆', '金钱', '财务'],
    'subjectivity-life': ['生活', '爱好', '低谷', '友情', '爱情', '自我支持', '幸福', '旅行', '焦虑', '睡眠', '主体性', '伤害'],
  }

  for (const [clusterId, keywords] of Object.entries(rules)) {
    for (const kw of keywords) {
      if (text.includes(kw)) scores[clusterId] += 2
    }
  }

  if (article.section === 'fresh') scores['agent-intelligence'] += 3
  if (article.section === 'tech' || article.section === 'research') scores['agent-intelligence'] += 1
  if (article.section === 'work') scores['workplace-org'] += 1
  if (article.section === 'essays') scores['subjectivity-life'] += 1

  let best = 'agent-intelligence'
  let maxScore = -1
  for (const [clusterId, sc] of Object.entries(scores)) {
    if (sc > maxScore) {
      maxScore = sc
      best = clusterId
    }
  }
  return best
}

/** Extract a concise readable summary for newly discovered articles. */
function inferSummary(fm, body, cleanText) {
  if (typeof fm.description === 'string' && fm.description.trim())
    return fm.description.trim()
  if (typeof fm.summary === 'string' && fm.summary.trim())
    return fm.summary.trim()
  if (typeof fm.excerpt === 'string' && fm.excerpt.trim())
    return cleanMarkdownText(fm.excerpt).slice(0, 150)

  const paragraphs = body
    .split(/\n\s*\n/)
    .map(p => cleanMarkdownText(p))
    .filter(p => p.length >= 28 && !p.startsWith('本篇整理自') && !p.startsWith('依据官方'))

  const first = paragraphs[0] || cleanText
  return first.length > 135 ? `${first.slice(0, 132)}…` : first
}

/** Auto-match core concepts for newly added articles. */
function inferConceptsForArticle(article, cleanText, allConcepts) {
  const haystack = `${article.title} ${article.tags.join(' ')} ${article.headings.map(h => h.text).join(' ')} ${cleanText.slice(0, 2400)}`.toLowerCase()
  const scored = []

  for (const c of allConcepts) {
    let score = 0
    for (const kw of c.keywords || []) {
      if (haystack.includes(kw.toLowerCase()))
        score += 2
    }
    if (c.cluster === article.cluster) score += 0.5
    if (score >= 2) scored.push({ concept: c, score })
  }

  scored.sort((a, b) => b.score - a.score)
  const chosen = scored.slice(0, 3)
  if (!chosen.length) {
    const fallback = allConcepts.find(c => c.cluster === article.cluster) || allConcepts[0]
    chosen.push({ concept: fallback, score: 1 })
  }

  return chosen.map(({ concept }) => {
    const hits = (concept.keywords || []).filter(kw => haystack.includes(kw.toLowerCase())).slice(0, 3)
    const reason = hits.length
      ? `文章围绕「${hits.join('、')}」展开实践分析，与该核心母题直接呼应`
      : `从「${article.title}」的视角切入「${concept.title}」的跨主题思考`
    return { from: article.id, to: concept.id, reason }
  })
}

/** Auto-discover domain-specific concept nodes if specialized new tech articles arrive (e.g. NLP-NER / Knowledge-Graph). */
function maybeCreateDynamicConcepts(newArticles, existingConcepts) {
  const dynamicConcepts = []
  const dynamicLinks = []
  const hasId = id => existingConcepts.some(c => c.id === id) || dynamicConcepts.some(c => c.id === id)

  for (const art of newArticles) {
    const sig = `${art.id} ${art.title} ${art.tags.join(' ')} ${art.summary}`.toLowerCase()
    if ((sig.includes('ner') || sig.includes('continual') || sig.includes('灾难性遗忘') || sig.includes('类增量')) && !hasId('concept:continual-forgetting')) {
      dynamicConcepts.push({
        id: 'concept:continual-forgetting',
        title: '持续学习与灾难性遗忘',
        cluster: 'agent-intelligence',
        summary: '模型或系统在接纳新类别与新任务时，如何通过蒸馏、重放与参数边界保护旧有能力不塌陷，和 Agent 长期记忆更新同源。',
        keywords: ['NER', '类增量', '灾难性遗忘', '知识蒸馏', '重放', 'Continual Learning'],
      })
      dynamicLinks.push(
        { from: art.id, to: 'concept:continual-forgetting', reason: '聚焦序列标注类增量场景下的灾难性遗忘抑制、蒸馏与样本重放机制' },
        { from: '/posts/tech/ReAct和RSI', to: 'concept:continual-forgetting', reason: '讨论系统跨轮次更新时如何保留有效能力而不引入错误覆盖' },
        { from: '/posts/tech/记忆管理场景解析', to: 'concept:continual-forgetting', reason: '探讨记忆整合与遗忘机制中如何不让新信息破坏历史事实' },
        { from: '/posts/things/是啊，我也曾彻夜难眠', to: 'concept:continual-forgetting', reason: '记录作者大二接手【智慧典藏】大模型抗遗忘科研项目的原点时刻' },
      )
    }

    if ((sig.includes('knowledge-graph') || sig.includes('knowledge graph') || sig.includes('知识图谱') || sig.includes('kg-rag')) && !hasId('concept:kg-and-rag')) {
      dynamicConcepts.push({
        id: 'concept:kg-and-rag',
        title: '知识图谱与检索增强（KG-RAG）',
        cluster: 'agent-intelligence',
        summary: '通过实体关系抽取与结构化图谱存储弥补纯向量切块的碎片化，把多跳关联与权威来源显式交给推理阶段使用。',
        keywords: ['Knowledge Graph', '知识图谱', 'RAG', '实体抽取', '多跳', '图谱'],
      })
      dynamicLinks.push(
        { from: art.id, to: 'concept:kg-and-rag', reason: '打通多源数据实体关系抽取、结构化图谱构建与检索增强生成链路' },
        { from: '/posts/tech/记忆管理场景解析', to: 'concept:kg-and-rag', reason: '专节剖析图与时序记忆（Zep/Graphiti）在多跳关系检索上的优势' },
        { from: '/posts/research-2026-12-14', to: 'concept:kg-and-rag', reason: '用结构化元数据索引（Service Catalog）代替无序文本扫描降低幻觉与成本' },
        { from: '/posts/things/是啊，我也曾彻夜难眠', to: 'concept:kg-and-rag', reason: '呼应作者围绕可信百科知识检索系统开展的实战与研究脉络' },
      )
    }
  }

  return { dynamicConcepts, dynamicLinks }
}

/** Auto-generate meaningful cross-article semantic edges for unseen articles. */
function inferEdgesForNewArticle(newArt, allArticles, allArticleConceptLinks) {
  const newConcepts = new Set(allArticleConceptLinks.filter(l => l.from === newArt.id).map(l => l.to))
  const newTerms = tokenizeTerms(`${newArt.title} ${newArt.tags.join(' ')} ${newArt.headings.map(h => h.text).join(' ')} ${newArt.summary}`)

  const candidates = []
  for (const other of allArticles) {
    if (other.id === newArt.id) continue
    const otherConcepts = allArticleConceptLinks.filter(l => l.from === other.id).map(l => l.to)
    const sharedConcepts = otherConcepts.filter(c => newConcepts.has(c))
    const otherTerms = tokenizeTerms(`${other.title} ${other.tags.join(' ')} ${other.headings.map(h => h.text).join(' ')} ${other.summary}`)
    const sharedTerms = [...newTerms].filter(t => otherTerms.has(t))

    const score = sharedConcepts.length * 4 + sharedTerms.length * 1.2 + (other.cluster === newArt.cluster ? 1 : 0)
    if (score >= 3.5) {
      const conceptLabel = sharedConcepts.length
        ? concepts.concat([]).find(c => c.id === sharedConcepts[0])?.title
        : null
      const termSample = sharedTerms.slice(0, 3).join('、')
      let reason = ''
      if (conceptLabel && termSample)
        reason = `共同围绕「${termSample}」探讨「${conceptLabel}」背后的系统机理与实践约束`
      else if (conceptLabel)
        reason = `同在「${conceptLabel}」这一母题下形成跨文章的方法论呼应`
      else
        reason = `聚焦「${termSample}」的工程与认知切面，互为上下文补充`

      candidates.push({
        source: newArt.id,
        target: other.id,
        type: other.section === newArt.section ? 'complement' : 'echo',
        reason,
        score,
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 4).map(({ score: _score, ...edge }) => edge)
}

function tokenizeTerms(str) {
  const tokens = new Set()
  const lowered = str.toLowerCase()
  for (const m of lowered.matchAll(/[a-z][a-z0-9_-]{2,}/g)) {
    tokens.add(m[0])
  }
  const zhKeywords = ['知识图谱', '实体识别', '持续学习', '灾难性遗忘', '检索增强', '知识蒸馏', '记忆', '上下文', '智能体', '信息熵', '客服', '架构', '编码', '规范', '测试', '职业', '边界', '投资', '周期', '信任', '自我支持', '热爱', '工作', '主体性']
  for (const kw of zhKeywords) {
    if (str.includes(kw)) tokens.add(kw)
  }
  return tokens
}

/** Synthesize authentic Hai Tai companion dialogue for any unseen/newly added article. */
function buildFallbackCompanion(article, rawHeadingsWithSnippets) {
  const cleanTitle = article.title
  const firstTag = article.tags[0] || SECTION_META[article.section]?.label || '博客'
  const topHeadings = rawHeadingsWithSnippets.filter(h => h.text.length >= 2).slice(0, 4)

  const opening = [
    `喵～刚铺开这篇《${cleanTitle}》，海苔先把爪子压在第一页陪你一起看重点！`,
    article.summary
      ? `这篇文章聚焦「${article.summary.slice(0, 42)}${article.summary.length > 42 ? '…' : ''}」，属于「${firstTag}」方向的新鲜宝藏哦。`
      : `一篇新鲜出炉的「${firstTag}」笔记，约 ${article.readingTime} 分钟读完，海苔给你端杯热茶放桌角啦。`,
  ]

  const mid = topHeadings.length
    ? topHeadings.slice(0, 2).map(h =>
        h.snippet
          ? `读到「${h.text}」这节啦——${h.snippet}，海苔觉得这处细节特别值得多看两眼！`
          : `海苔替你盯紧「${h.text}」这一节，先理顺结构再往深处走就不容易迷路喵～`,
      )
    : [
        `慢慢啃完《${cleanTitle}》的核心段落，遇到最关键的结论记得停一秒想想「为什么」呀。`,
      ]

  const sectionHooks = topHeadings.map(h => ({
    match: h.text.slice(0, 12),
    line: h.snippet
      ? `「${h.text}」这儿提到：${h.snippet}——小黑猫也忍不住竖起耳朵记了一笔！`
      : `海苔正陪你读到「${h.text}」，这一段的推进节奏很扎实呢。`,
  }))

  const end = [
    `《${cleanTitle}》读完啦！伸个懒腰，要不要顺着海苔从星图里衔来的下一篇接着逛逛？`,
  ]

  return { opening, mid, sectionHooks, end }
}

function stripBackticks(str) {
  return String(str || '').replace(/`([^`]+)`/g, '$1')
}

/** Deterministic string date formatting. */
function formatDateString(rawDate) {
  if (!rawDate) return ''
  const str = String(rawDate).trim()
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : str
}

async function main() {
  const curatedArticles = {
    ...articlesTechWorkSeed,
    ...articlesEssaysSeed,
  }

  // 1. Scan all markdown files across target folders
  const allMdFiles = []
  for (const folder of SCAN_FOLDERS) {
    const files = await collectMarkdownFiles(join(pagesDir, folder))
    allMdFiles.push(...files)
  }
  allMdFiles.sort()

  const articles = []
  const newArticles = []
  const skippedStubs = []
  const headingsMap = new Map()

  for (const absPath of allMdFiles) {
    const rel = relative(pagesDir, absPath).replace(/\\/g, '/')
    if (rel.endsWith('/index.md') || rel === 'index.md')
      continue

    const raw = await readFile(absPath, 'utf8')
    const { data: fm, body } = parseFrontmatter(raw)
    if (fm.hide)
      continue

    const cleanText = cleanMarkdownText(body)
    if (cleanText.length < 20) {
      skippedStubs.push(`/${rel.replace(/\.md$/, '')}`)
      continue
    }

    const id = `/${rel.replace(/\.md$/, '')}`
    const section = detectSection(rel)
    const tags = Array.isArray(fm.tags)
      ? fm.tags
      : Array.isArray(fm.topics)
        ? fm.topics
        : fm.tags
          ? [String(fm.tags)]
          : []
    const title = String(fm.title || rel.split('/').pop().replace(/\.md$/, '')).trim()
    const draft = Boolean(fm.draft)
    const date = formatDateString(fm.date)
    const { wordCount, readingTime } = computeStats(cleanText)
    const headingsWithSnippets = extractHeadingsAndSnippets(body)
    const headings = headingsWithSnippets.map(h => h.text)

    const seed = curatedArticles[id]
    if (draft && !seed)
      continue
    const baseArticle = {
      id,
      path: id,
      type: 'article',
      title,
      section,
      sectionLabel: SECTION_META[section]?.label || '文章',
      date,
      draft,
      tags,
      wordCount,
      readingTime,
      headings,
      cluster: seed?.cluster || '',
      summary: stripBackticks(seed?.summary || inferSummary(fm, body, cleanText)),
      haiTaiComment: stripBackticks(seed?.haiTaiComment || ''),
    }

    if (!seed) {
      baseArticle.cluster = inferCluster(baseArticle, cleanText)
      baseArticle.haiTaiComment = `这篇《${title}》聚焦「${baseArticle.summary.slice(0, 38)}${baseArticle.summary.length > 38 ? '…' : ''}」，海苔已经自动帮你编进星图坐标系啦！`
      baseArticle.autoGenerated = true
      newArticles.push({ article: baseArticle, cleanText, headingsWithSnippets })
    }

    headingsMap.set(id, headingsWithSnippets)
    articles.push(baseArticle)
  }

  const articleIds = new Set(articles.map(a => a.id))

  // 2. Merge curated + dynamic concept nodes & article-concept links
  const { dynamicConcepts, dynamicLinks } = maybeCreateDynamicConcepts(
    newArticles.map(x => x.article),
    concepts,
  )
  const mergedConcepts = [...concepts, ...dynamicConcepts].map(c => ({
    ...c,
    type: 'concept',
  }))

  const validConceptIds = new Set(mergedConcepts.map(c => c.id))
  const resolvedConceptLinks = [...articleConceptLinks, ...dynamicLinks].filter(
    l => articleIds.has(l.from) && validConceptIds.has(l.to),
  )

  for (const item of newArticles) {
    const inferred = inferConceptsForArticle(item.article, item.cleanText, mergedConcepts)
    for (const link of inferred) {
      if (!resolvedConceptLinks.some(e => e.from === link.from && e.to === link.to))
        resolvedConceptLinks.push(link)
    }
  }

  // 3. Merge curated + dynamic article-article semantic edges
  const dedupedEdges = []
  const edgePairKeys = new Set()
  const addEdge = (edge) => {
    if (!articleIds.has(edge.source) || !articleIds.has(edge.target) || edge.source === edge.target)
      return
    const pairKey = [edge.source, edge.target].sort().join('<>')
    if (edgePairKeys.has(pairKey))
      return
    edgePairKeys.add(pairKey)
    dedupedEdges.push({
      id: `edge:${dedupedEdges.length + 1}`,
      source: edge.source,
      target: edge.target,
      kind: 'article-article',
      relationType: edge.type || 'echo',
      relationLabel: RELATION_LABELS[edge.type] || '语义联结',
      reason: stripBackticks(edge.reason),
    })
  }

  for (const e of semanticEdges) addEdge(e)

  // Add cross-article edges for any newly discovered articles
  for (const item of newArticles) {
    const extraEdges = inferEdgesForNewArticle(item.article, articles, resolvedConceptLinks)
    for (const e of extraEdges) addEdge(e)
  }

  // Ensure every concept edge has deterministic structure
  const conceptEdges = resolvedConceptLinks.map((l, idx) => ({
    id: `c-edge:${idx + 1}`,
    source: l.from,
    target: l.to,
    kind: 'article-concept',
    relationType: 'concept',
    relationLabel: '核心母题',
    reason: l.reason,
  }))

  // 4. Filter trails to existing articles
  const resolvedTrails = trails.map(t => ({
    ...t,
    stops: t.stops.filter(stopId => articleIds.has(stopId)),
  })).filter(t => t.stops.length >= 2)

  // 5. Compute neighbor recommendations & degree metadata on each article
  const articleById = new Map(articles.map(a => [a.id, a]))
  const edgesByArticle = new Map()
  for (const edge of dedupedEdges) {
    if (!edgesByArticle.has(edge.source)) edgesByArticle.set(edge.source, [])
    if (!edgesByArticle.has(edge.target)) edgesByArticle.set(edge.target, [])
    edgesByArticle.get(edge.source).push({ peerId: edge.target, edge })
    edgesByArticle.get(edge.target).push({ peerId: edge.source, edge })
  }

  for (const art of articles) {
    const neighbors = (edgesByArticle.get(art.id) || [])
      .map(({ peerId, edge }) => {
        const peer = articleById.get(peerId)
        return {
          path: peer.id,
          title: peer.title,
          draft: peer.draft,
          sectionLabel: peer.sectionLabel,
          relationLabel: edge.relationLabel,
          reason: edge.reason,
        }
      })
      // Prioritize published neighbors first, while keeping semantic connections
      .sort((a, b) => Number(a.draft) - Number(b.draft))

    art.degree = neighbors.length + resolvedConceptLinks.filter(l => l.from === art.id).length
    art.recommendations = neighbors.slice(0, 3)
  }

  // Sort articles & concepts deterministically
  articles.sort((a, b) => a.id.localeCompare(b.id, 'zh-CN'))
  mergedConcepts.sort((a, b) => a.id.localeCompare(b.id, 'zh-CN'))

  const graphPayload = {
    version: 1,
    contentDigest: '',
    stats: {
      articles: articles.length,
      publishedArticles: articles.filter(a => !a.draft).length,
      draftArticles: articles.filter(a => a.draft).length,
      concepts: mergedConcepts.length,
      articleEdges: dedupedEdges.length,
      conceptEdges: conceptEdges.length,
      trails: resolvedTrails.length,
      skippedStubs: skippedStubs.length,
    },
    clusters,
    concepts: mergedConcepts,
    articles,
    edges: [...dedupedEdges, ...conceptEdges],
    trails: resolvedTrails,
  }

  const digestSource = JSON.stringify({
    articles: graphPayload.articles,
    concepts: graphPayload.concepts,
    edges: graphPayload.edges,
    trails: graphPayload.trails,
  })
  graphPayload.contentDigest = createHash('sha1').update(digestSource).digest('hex').slice(0, 12)

  // 6. Write public/data/knowledge-graph.json
  const publicDataDir = join(rootDir, 'public', 'data')
  await mkdir(publicDataDir, { recursive: true })
  const graphJsonPath = join(publicDataDir, 'knowledge-graph.json')
  await writeFile(graphJsonPath, `${JSON.stringify(graphPayload, null, 2)}\n`, 'utf8')

  // 7. Build & write data/pet-companion.ts
  const petCompanionMap = {}
  for (const art of articles) {
    const seed = curatedArticles[art.id]
    const rawPetScript = seed?.pet || buildFallbackCompanion(art, headingsMap.get(art.id) || [])
    const rec = art.recommendations[0] || null

    petCompanionMap[art.id] = {
      path: art.id,
      title: art.title,
      section: art.section,
      sectionLabel: art.sectionLabel,
      cluster: art.cluster,
      draft: art.draft,
      opening: (rawPetScript.opening || []).map(stripBackticks),
      mid: (rawPetScript.mid || []).map(stripBackticks),
      sectionHooks: (rawPetScript.sectionHooks || []).map(h => ({ match: h.match, line: stripBackticks(h.line) })),
      end: (rawPetScript.end || []).map(stripBackticks),
      recommendation: rec
        ? {
            path: rec.path,
            title: rec.title,
            reason: rec.reason,
            draft: rec.draft,
          }
        : undefined,
    }
  }

  const tsContent = `/* eslint-disable */
// Auto-generated by scripts/build-knowledge-graph.mjs (digest: ${graphPayload.contentDigest})
// Re-run \`node scripts/build-knowledge-graph.mjs\` after adding or editing markdown articles.

export interface PetSectionHook {
  match: string
  line: string
}

export interface PetRecommendation {
  path: string
  title: string
  reason: string
  draft: boolean
}

export interface PetCompanionEntry {
  path: string
  title: string
  section: string
  sectionLabel: string
  cluster: string
  draft: boolean
  opening: string[]
  mid: string[]
  sectionHooks: PetSectionHook[]
  end: string[]
  recommendation?: PetRecommendation
}

export const petCompanionMap: Record<string, PetCompanionEntry> = ${JSON.stringify(petCompanionMap, null, 2)}

/**
 * Dynamic fallback companion builder for newly added articles not yet compiled into the map.
 */
export function buildRuntimeFallbackCompanion(title: string, headings: string[], firstParagraph = ''): PetCompanionEntry {
  const cleanTitle = title.trim() || '这篇文章'
  const introHint = firstParagraph
    ? \`核心聚焦「\${firstParagraph.slice(0, 36)}\${firstParagraph.length > 36 ? '…' : ''}」\`
    : '海苔先替你蹲在第一行把热茶摆好啦'
  const sectionHooks = headings.slice(0, 5).map(h => ({
    match: h.slice(0, 12),
    line: \`陪你一起看到「\${h}」这一节喵～这儿的细节很值得顺着往下捋。\`,
  }))

  return {
    path: '',
    title: cleanTitle,
    section: 'article',
    sectionLabel: '文章',
    cluster: 'agent-intelligence',
    draft: false,
    opening: [
      \`喵～欢迎打开《\${cleanTitle}》，\${introHint}。\`,
    ],
    mid: headings.length
      ? headings.slice(0, 2).map(h => \`刚刚路过「\${h}」，感觉这里藏着整篇最关键的转折点呢。\`)
      : [\`读到这里先别急，海苔陪你停一秒回味一下《\${cleanTitle}》的主线。\`,
        ],
    sectionHooks,
    end: [
      \`《\${cleanTitle}》读完咯！要不要点开海苔的小星图按钮，看看它和站里哪几篇文章连成了星座？\`,
    ],
  }
}
`

  const dataDir = join(rootDir, 'data')
  await mkdir(dataDir, { recursive: true })
  const petTsPath = join(dataDir, 'pet-companion.ts')
  await writeFile(petTsPath, tsContent, 'utf8')

  console.log(
    `[knowledge-graph] Built ${articles.length} articles `
    + `(${graphPayload.stats.publishedArticles} published, ${graphPayload.stats.draftArticles} drafts), `
    + `${mergedConcepts.length} concepts, `
    + `${dedupedEdges.length} semantic edges, `
    + `${conceptEdges.length} concept links, `
    + `${resolvedTrails.length} trails `
    + `(skipped ${skippedStubs.length} empty stubs). `
    + `Digest: ${graphPayload.contentDigest}`,
  )
  if (newArticles.length) {
    console.log(`[knowledge-graph] Auto-synthesized ${newArticles.length} newly discovered article(s): ${newArticles.map(x => x.article.id).join(', ')}`)
  }
}

main().catch((err) => {
  console.error('[knowledge-graph] Build failed:', err)
  process.exitCode = 1
})
