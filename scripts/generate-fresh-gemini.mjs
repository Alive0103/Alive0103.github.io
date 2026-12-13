/**
 * 使用 Gemini API (@google/genai) 汇总 RSS 与小红书线索，生成符合 FRESH.md 规范的新鲜事日报。
 *
 * 用法：
 *   node scripts/generate-fresh-gemini.mjs [--date YYYY-MM-DD] [--xhs path/to/xhs.json] [--model gemini-4-hydrogen] [--dry-run]
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoogleGenAI } from '@google/genai'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))

/** Load key=value pairs from .env if not already set in process.env. */
async function loadDotEnv(envPath) {
  if (!existsSync(envPath)) return
  const raw = await readFile(envPath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let val = trimmed.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
      val = val.slice(1, -1)
    if (!(key in process.env)) process.env[key] = val
  }
}

function parseArgs(argv) {
  const opts = {
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }),
    xhsPath: null,
    model: null,
    dryRun: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') opts.dryRun = true
    else if (arg === '--date' && argv[i + 1]) opts.date = argv[++i]
    else if (arg === '--xhs' && argv[i + 1]) opts.xhsPath = argv[++i]
    else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i]
  }
  return opts
}

async function findLatestXhsJson(xhsDir) {
  if (!existsSync(xhsDir)) return null
  const entries = await readdir(xhsDir)
  const jsons = entries.filter(name => name.endsWith('.json') && name !== 'history.json')
  if (!jsons.length) return null
  const withTime = await Promise.all(
    jsons.map(async name => {
      const fullPath = resolve(xhsDir, name)
      const info = await stat(fullPath)
      return { fullPath, mtimeMs: info.mtimeMs }
    }),
  )
  withTime.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return withTime[0].fullPath
}

async function loadRecentBriefTitles(freshDir, currentDate) {
  if (!existsSync(freshDir)) return []
  const entries = (await readdir(freshDir))
    .filter(name => /^\d{4}-\d{2}-\d{2}\.md$/.test(name) && name !== `${currentDate}.md`)
    .sort()
    .slice(-7)

  const summaries = []
  for (const name of entries) {
    const text = await readFile(resolve(freshDir, name), 'utf8')
    const headings = text
      .split(/\r?\n/)
      .filter(line => line.startsWith('- **'))
      .map(line => line.replace(/^- \*\*(.+?)\*\*.*/, '$1'))
    summaries.push({ file: name, titles: headings.slice(0, 45) })
  }
  return summaries
}

function summarizeFreshCache(rawSources) {
  const compact = []
  for (const source of rawSources) {
    if (!source.items?.length) continue
    const items = (source.recent?.length ? source.recent : source.items.slice(0, 5)).map(item => ({
      title: item.title,
      url: item.url,
      published: item.published ?? null,
      summary: (item.summary ?? '').slice(0, 200),
    }))
    if (items.length) {
      compact.push({
        id: source.id,
        name: source.name,
        tag: source.tag,
        items,
      })
    }
  }
  return compact
}

function summarizeXhsCache(xhsData) {
  if (!xhsData?.sources?.length) return []
  return xhsData.sources
    .filter(s => s.items?.length)
    .map(s => ({
      name: s.name,
      status: s.status,
      items: s.items.map(item => ({
        title: item.title,
        url: item.url,
        author: item.author || '',
        stats: item.stats || '',
        published: item.published ?? null,
        publishedText: item.publishedText || '',
        content: item.content ? item.content.slice(0, 3000) : '',
      })),
    }))
}

const SYSTEM_INSTRUCTION = `你是博客「新鲜事」栏目的资深科技编辑，请根据候选素材生成有重点、有可读性的 Valaxy Markdown 日报：
1. 选材与风格（重中之重）：
   - 拒绝平均用力的流水账！重点聚焦**计算机行业热点、大厂新鲜事（OpenAI / Google / Anthropic / Cloudflare / 国内大厂等）以及小红书上的时兴技术与 AI 热点**。
   - 对真正重磅的 3–5 条事件展开写透（120–220 字，讲清技术看点、行业影响或社区争议）；一般信息精简为一两句短讯；无关紧要的普通股市杂讯或凑数条目直接舍弃。
   - 专门设立「## 小红书时兴热点」和「## B站热点」栏目（若某平台无有效干货可省略）：
     - 对小红书（包括「发现页时兴热点」和关键词搜索结果），结合已精读的笔记正文、热门评论与点赞量**深度分析提炼**当天真正有含金量的技术风向、实测口碑撕裂或工程避坑，严厉过滤水帖与标题党（保留原始链接与作者）。
     - 对 B站，结合视频完整简介、字幕摘录与热门评论，提炼硬核视频结论、技术实测数据与社区讨论（保留原始链接与 UP 主）。
2. 栏目结构：
   - YAML frontmatter：title（格式：日报 · YYYY.MM.DD｜当天最核心的一句话看点）、date（YYYY-MM-DD）、categories: 新鲜事、icon: i-ri-newspaper-line、type: daily、markdownClass: markdown-body fresh-brief、description（80-150字导语，概括今日核心看点）、itemCount（所有栏目独立条目总数，整数）、topics（实际出现的栏目数组，如 [大模型, 程序员, 科技, 小红书风向, 投资与市场]）、highlights（5-8条不超过24字的要闻标题）。不要自动添加 mark: true（由用户人工审阅后按需标记）。
   - 正文开头：<FreshBriefHeader />
   - 引用说明行：> M 月 D 日周X早间版，重点聚焦计算机前沿、大厂动态与社区热点。
   - ## 今日焦点（挑 3–5 个最值得细看的重磅看点，编号展开，讲清为什么值得关注）
   - 分栏短讯：按需保留有干货的栏目（如 ## 大模型、## 程序员、## 科技、## 小红书风向、## 投资与市场），每条格式：- **短标题**：核心事实、关键看点或影响。[来源：名称](原文链接)
   - ## 接下来关注（只列材料中已明确提及的后续日程；若无则省略该节）
3. 事实与去重：
   - 同一事件只写一次；参考近 7 天已发布标题，除非有实质新进展，否则不重复收录。
   - 严禁输出采集成功率、失败源、接口报错、TODO 或待补充等内部排查信息。
4. 只输出最终 Markdown 全文，不要用 \`\`\`markdown 代码块包裹最外层。`

async function main() {
  await loadDotEnv(resolve(rootDir, '.env'))
  const opts = parseArgs(process.argv.slice(2))
  const model = opts.model || process.env.GEMINI_MODEL || 'gemini-4-hydrogen'

  if (!process.env.GEMINI_API_KEY) {
    console.error('缺少 GEMINI_API_KEY：请在 .env 或环境变量中配置后重试。')
    process.exit(1)
  }

  const freshCachePath = resolve(rootDir, `scripts/.cache/fresh-${opts.date}.json`)
  const freshRaw = existsSync(freshCachePath)
    ? JSON.parse(await readFile(freshCachePath, 'utf8'))
    : []

  const xhsPath = opts.xhsPath
    ? resolve(rootDir, opts.xhsPath)
    : await findLatestXhsJson(resolve(rootDir, 'scripts/.cache/xhs'))
  const xhsRaw = xhsPath && existsSync(xhsPath)
    ? JSON.parse(await readFile(xhsPath, 'utf8'))
    : null

  const biliPath = await findLatestXhsJson(resolve(rootDir, 'scripts/.cache/bilibili'))
  const biliRaw = biliPath && existsSync(biliPath)
    ? JSON.parse(await readFile(biliPath, 'utf8'))
    : null

  const profilePath = resolve(rootDir, 'scripts/fresh-profile.json')
  const profile = existsSync(profilePath)
    ? JSON.parse(await readFile(profilePath, 'utf8'))
    : null

  const freshCompact = summarizeFreshCache(freshRaw)
  const xhsCompact = summarizeXhsCache(xhsRaw)
  const biliCompact = summarizeXhsCache(biliRaw)

  if (!freshCompact.length && !xhsCompact.length && !biliCompact.length) {
    console.error('未找到可用的 RSS、小红书或 B站采集结果，请先运行采集脚本。')
    process.exit(1)
  }

  const recentTitles = await loadRecentBriefTitles(resolve(rootDir, 'pages/fresh'), opts.date)
  const promptPayload = {
    targetDate: opts.date,
    userProfile: profile,
    rssSourcesCount: freshCompact.length,
    rssCandidates: freshCompact,
    xhsSourceFile: xhsPath ? xhsPath.replace(`${rootDir}/`, '') : null,
    xhsCandidates: xhsCompact,
    bilibiliSourceFile: biliPath ? biliPath.replace(`${rootDir}/`, '') : null,
    bilibiliCandidates: biliCompact,
    recentPublishedTitles: recentTitles,
  }

  console.log(`正在调用 Gemini (${model}) 生成 ${opts.date} 日报...`)
  console.log(`输入源：RSS ${freshCompact.length} 个，小红书 ${xhsCompact.length} 组，B站 ${biliCompact.length} 组`)

  const client = new GoogleGenAI({})
  const interaction = await client.interactions.create({
    model,
    system_instruction: SYSTEM_INSTRUCTION,
    input: `请根据以下候选素材生成 ${opts.date} 的「新鲜事」日报：\n\n${JSON.stringify(promptPayload, null, 2)}`,
  })

  const output = interaction.output_text?.trim()
  if (!output) {
    console.error('Gemini 未返回有效文本内容。')
    process.exit(1)
  }

  if (opts.dryRun) {
    console.log('\n--- DRY RUN OUTPUT ---\n')
    console.log(output)
    return
  }

  const outDir = resolve(rootDir, 'pages/fresh')
  await mkdir(outDir, { recursive: true })
  const outPath = resolve(outDir, `${opts.date}.md`)
  await writeFile(outPath, `${output}\n`, 'utf8')
  console.log(`已生成日报：${outPath}`)
}

main().catch(err => {
  console.error('生成失败：', err)
  process.exit(1)
})
