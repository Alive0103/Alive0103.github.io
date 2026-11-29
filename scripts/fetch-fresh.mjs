/**
 * 新鲜事候选抓取。用法：node scripts/fetch-fresh.mjs [sourceId...]
 * 源清单在 scripts/fresh-sources.json，支持 rss / json / html 三类。
 * 候选与采集状态仅供内部筛选，不进入公开简报。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { parseRSS, strip } from './fresh-rss.mjs'

const cfg = JSON.parse(await readFile(new URL('fresh-sources.json', import.meta.url), 'utf8'))
const env = { ...cfg.env, ...process.env }
const wanted = process.argv.slice(2)
const sources = cfg.sources.filter(s => s.enabled !== false && (!wanted.length || wanted.includes(s.id)))
const startedAt = Date.now()

const fill = tpl => tpl.replace(/\$\{(\w+)}/g, (_, k) => env[k] ?? '')
const dig = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj)
const interpolate = (tpl, item) => tpl.replace(/\{(\w+)}/g, (_, k) => item[k] ?? '')
const recent = item => {
  const published = new Date(item.published).getTime()
  return published <= startedAt && startedAt - published <= 48 * 60 * 60 * 1000
}

const request = async (s) => {
  const res = await fetch(fill(s.url), {
    headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126 Safari/537.36', cookie: env[s.cookieEnv] ?? '' },
    signal: AbortSignal.timeout(+env.FETCH_TIMEOUT),
  })
  if (!res.ok)
    throw new Error(`HTTP ${res.status}`)
  return res.text()
}

const parseSource = (body, s) => {
  const limit = s.limit ?? 10
  if (s.type === 'rss')
    return parseRSS(body, limit)

  if (s.type === 'json') {
    const { title, summary, url, urlTemplate, published } = s.fields
    return (dig(JSON.parse(body), s.list) ?? []).slice(0, limit).map(i => ({
      title: strip(i[title] ?? ''),
      url: urlTemplate ? interpolate(urlTemplate, i) : i[url],
      summary: strip(i[summary] ?? '').slice(0, 180),
      published: s.timestampSeconds ? new Date(+i[published] * 1000).toISOString() : i[published],
    }))
  }

  return [...body.matchAll(new RegExp(s.pattern, 'g'))].slice(0, limit).map(m => ({
    title: strip(m[2]),
    url: new URL(m[1], s.base ?? s.url).href,
    summary: '',
    published: undefined,
  }))
}

const results = await Promise.all(sources.map(async (s) => {
  try {
    const body = await request(s)
    if (s.type === 'rss' && !/<(?:rss|feed)(?:\s|>)/.test(body))
      throw new Error('返回内容不是 RSS/Atom')
    const items = parseSource(body, s)
    return {
      ...s, status: items.length ? 'ok' : 'empty', items,
      recent: items.filter(recent),
      undated: items.filter(item => !Number.isFinite(new Date(item.published).getTime())),
    }
  }
  catch (e) {
    return { ...s, status: 'error', error: e.message, items: [], recent: [], undated: [] }
  }
}))

const groups = results
  .filter(s => s.items.length)
  .reduce((acc, s) => ({ ...acc, [s.tag]: [...(acc[s.tag] ?? []), s] }), {})

for (const [tag, list] of Object.entries(groups)) {
  console.log(`\n## ${tag}`)
  for (const s of list) {
    console.log(`\n### ${s.name}（近 48 小时 ${s.recent.length} / 日期待核实 ${s.undated.length} / 源中 ${s.items.length}）`)
    for (const i of s.recent)
      console.log(`- [${i.title}](${i.url})${i.published ? ` · ${i.published}` : ''}\n  ${i.summary}`)
    for (const i of s.undated)
      console.log(`- [日期待核实] [${i.title}](${i.url})\n  ${i.summary}`)
  }
}

const failed = results.filter(s => s.error)
const empty = results.filter(s => s.status === 'empty')
console.log(`\n## 内部采集日志（不进入简报）\n有条目 ${results.length - failed.length - empty.length} / 空源 ${empty.length} / 失败 ${failed.length} / 共 ${results.length}`)
for (const s of empty)
  console.log(`- ${s.name}：源中没有解析到条目`)
for (const s of failed)
  console.log(`- ${s.name}：${s.error}`)

await mkdir(new URL('.cache/', import.meta.url), { recursive: true })
const date = new Date(startedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
await writeFile(new URL(`.cache/fresh-${date}.json`, import.meta.url), JSON.stringify(results, null, 2))
