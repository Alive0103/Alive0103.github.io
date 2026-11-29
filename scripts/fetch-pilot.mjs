/**
 * 收集：node scripts/fetch-pilot.mjs [小红书浏览器结果.json]
 * 精读：node scripts/fetch-pilot.mjs read <本次结果.json> <候选序号...>
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseRSS } from './fresh-rss.mjs'

const json = async path => JSON.parse(await readFile(path, 'utf8'))
const save = (path, value) => writeFile(path, JSON.stringify(value, null, 2))
const config = await json(new URL('fresh-pilot.json', import.meta.url))
const cache = new URL('.cache/fresh-pilot/', import.meta.url)
const stateFile = new URL('state.json', cache)
await mkdir(cache, { recursive: true })
const state = existsSync(stateFile) ? await json(stateFile) : { reviewed: [] }
const [mode, ...args] = process.argv.slice(2)
const localTime = date => new Date(date).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
const seconds = ms => ms == null ? '未测量' : `${(ms / 1000).toFixed(1)}s`

const key = item => {
  const url = new URL(item.url)
  if (url.hostname === 'mp.weixin.qq.com' && url.searchParams.has('__biz'))
    return ['__biz', 'mid', 'idx'].map(k => url.searchParams.get(k)).join(':')
  if (url.hostname.endsWith('xiaohongshu.com'))
    return `xhs:${url.pathname.split('/').filter(Boolean).at(-1)}`
  url.hash = ''
  for (const name of [...url.searchParams.keys()])
    if (name.startsWith('utm_')) url.searchParams.delete(name)
  return url.href
}

if (mode === 'read') {
  const [file, ...numbers] = args
  const run = await json(file)
  const selected = [...new Set(numbers.map(Number))]
  if (!selected.length || selected.length > config.maxArticles)
    throw new Error(`请选择 1–${config.maxArticles} 篇正文`)
  const articles = selected.map(number => {
    const candidate = run.candidates.find(item => item.number === number)
    if (!candidate) throw new Error(`候选 ${number} 不存在`)
    return candidate
  })
  const readNumbers = [...new Set([...(run.readArticles ?? []), ...articles.filter(article => article.hasContent).map(article => article.number)])]
  const readKeys = new Set([...run.browserReadKeys, ...readNumbers.map(number => run.candidates.find(item => item.number === number).key)])
  if (readKeys.size > run.maxArticles)
    throw new Error(`本次试跑累计精读不能超过 ${run.maxArticles} 篇`)
  for (const article of articles) {
    const { content, contentScope, detailStatus } = run.sources.flatMap(s => s.items).find(item => key(item) === article.key)
    console.log(`\n## ${article.number}. ${article.title}\n来源：${article.source}\n发布时间：${article.published || '未核实'}\n原文：${article.url}\n\n${content || '没有正文，需要通过已登录浏览器读取原文。'}`)
    if (contentScope) console.log(`\n正文范围：${contentScope}`)
    if (content && detailStatus !== 'partial') state.reviewed.push(article.key)
  }
  state.reviewed = [...new Set(state.reviewed)]
  run.readArticles = readNumbers
  await save(file, run)
  await save(stateFile, state)
  process.exit(0)
}

const started = Date.now()
const sourcesConfig = await json(new URL('fresh-sources.json', import.meta.url))
const wechat = await Promise.all(config.wechat.map(async id => {
  const { name, url, tag, limit } = sourcesConfig.sources.find(source => source.id === id)
  const start = Date.now()
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(config.timeoutMs), headers: { 'user-agent': 'Mozilla/5.0' } })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = await response.text()
    if (!/<(?:rss|feed)(?:\s|>)/.test(body)) throw new Error('返回内容不是 RSS/Atom')
    const items = parseRSS(body, limit, true)
    return { id, name, url, tag, platform: 'wechat', status: items.length ? 'ok' : 'empty', elapsedMs: Date.now() - start, items }
  }
  catch (error) {
    return { id, name, url, tag, platform: 'wechat', status: 'error', error: error.message, elapsedMs: Date.now() - start, items: [] }
  }
}))
const imported = mode ? await json(mode) : null
const browserReadKeys = [...new Set((imported?.sources ?? []).flatMap(s => s.items).filter(item => item.content).map(key))]
if (browserReadKeys.length > config.maxArticles)
  throw new Error(`浏览器精读不能超过 ${config.maxArticles} 篇`)
const targets = [
  ...config.xhs.keywords.map(keyword => ({ name: keyword, url: `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}` })),
  ...config.xhs.authors.map(url => ({ name: url, url })),
]
const xhs = targets.map((target, index) => ({
  id: `xhs-${index + 1}`, platform: 'xhs', ...target,
  ...(imported?.sources.find(source => source.name === target.name) ?? {
    status: 'pending_browser', elapsedMs: null, items: [], error: '需要通过已登录浏览器采集，尚未导入结果',
  }),
})).map(source => ({ ...source, items: source.items.slice(0, config.xhs.limit) }))
const sources = [...wechat, ...xhs]
const candidates = []
const seen = new Set(state.reviewed)
for (const source of sources) {
  let recent = 0, undated = 0, old = 0, future = 0, duplicates = 0
  for (const item of source.items) {
    const published = Date.parse(item.published)
    if (Number.isFinite(published)) {
      if (published > started) { future++; continue }
      if (published < started - config.windowHours * 3600000) { old++; continue }
      recent++
    }
    else undated++
    const id = key(item)
    if (seen.has(id)) { duplicates++; continue }
    seen.add(id)
    const { content, ...preview } = item
    candidates.push({ ...preview, key: id, source: source.name, platform: source.platform, tag: source.tag,
      published: Number.isFinite(published) ? new Date(published).toISOString() : null,
      needsDateVerification: !Number.isFinite(published), hasContent: Boolean(content),
    })
  }
  source.counts = { total: source.items.length, recent, undated, old, future, duplicates }
  source.latestPublished = source.items.map(item => Date.parse(item.published)).filter(Number.isFinite).sort((a, b) => b - a)[0]
  if (source.status === 'ok' && !recent && !undated) source.status = 'no_recent'
}
candidates.sort((a, b) => Number(b.hasContent) - Number(a.hasContent) || (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0))
candidates.forEach((item, index) => { item.number = index + 1 })
const stamp = localTime(started).replace(/[ :]/g, '-')
const file = new URL(`${stamp}.json`, cache)
const run = { collectedAt: new Date(started).toISOString(), elapsedMs: Date.now() - started,
  browserElapsedMs: imported?.elapsedMs ?? null, windowHours: config.windowHours, maxArticles: config.maxArticles,
  browserNotes: imported?.notes ?? null,
  browserReadKeys,
  coverage: '第三方 RSS 和浏览器可见结果；未与账号实际发布列表对照，漏抓率和更新延迟尚未验证',
  sources, candidates,
}
await save(file, run)
const labels = { ok: '有条目', no_recent: '无近期内容', empty: '空源', error: '失败', pending_browser: '待浏览器采集', needs_attention: '需要人工检查' }
const report = [
  '# 热点采集试跑', '',
  `采集时间：${localTime(started)}（Asia/Shanghai）；窗口 ${config.windowHours} 小时；最多精读 ${config.maxArticles} 篇。`,
  `本次脚本耗时 ${seconds(run.elapsedMs)}；浏览器采集耗时 ${seconds(run.browserElapsedMs)}（另计）。`,
  ...(run.browserNotes ? ['', run.browserNotes] : []),
  '', run.coverage, '',
  `| 来源 | 状态 | 总条目 | 近 ${config.windowHours}h | 日期未知 | 去重 | 耗时 |`,
  '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ...sources.map(s => `| ${s.name} | ${labels[s.status]} | ${s.counts.total} | ${s.counts.recent} | ${s.counts.undated} | ${s.counts.duplicates} | ${seconds(s.elapsedMs)} |`),
  '', '来源说明：', '',
  ...sources.map(s => `- ${s.name}：${s.error || (s.latestPublished ? `源中最新文章 ${localTime(s.latestPublished)}` : '没有可核实的发布时间')}。`),
  '', `## 候选（${candidates.length} 条）`, '',
  ...candidates.map(i => `${i.number}. [${i.title}](${i.url}) · ${i.source} · ${i.published ? localTime(i.published) : `日期未核实${i.publishedText ? `（页面：${i.publishedText}）` : ''}，不得作为当日新闻`}\n   ${i.summary || ''}${i.contentScope ? `\n   正文范围：${i.contentScope}` : ''}`),
  '', '由 Agent 按选题价值选择序号，再用 read 命令读取缓存正文；这里没有使用标题关键词自动判定文章价值。',
  '', '```bash', `node scripts/fetch-pilot.mjs read ${fileURLToPath(file)} <候选序号...>`, '```', '',
].join('\n')
await writeFile(new URL(`${stamp}.md`, cache), report)
console.log(report)
console.log(`\nJSON：${fileURLToPath(file)}`)
