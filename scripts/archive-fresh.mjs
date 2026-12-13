/** 周报成稿后删除该周已归档的日报：node scripts/archive-fresh.mjs <周报路径> */
import { readFile, readdir, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { load, JSON_SCHEMA } = createRequire(require.resolve('valaxy/package.json'))('js-yaml')
const directory = new URL('../pages/fresh/', import.meta.url)
const file = resolve(process.argv[2])
const markdown = await readFile(file, 'utf8')
const { type, draft, periodStart, periodEnd, dailyDates } = load(markdown.split('---')[1], { schema: JSON_SCHEMA })
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })

if (type !== 'weekly' || draft || !markdown.includes('<FreshBriefHeader />'))
  throw new Error('请先完成周报正文，再归档日报。')
if (periodEnd > today)
  throw new Error('本周尚未结束，暂不归档。')

const files = await readdir(directory)
for (const date of dailyDates) {
  if (date < periodStart || date > periodEnd)
    throw new Error(`${date} 不在周报区间内。`)
}
for (const date of dailyDates) {
  const name = `${date}.md`
  if (files.includes(name)) {
    const dailyUrl = new URL(name, directory)
    const dailyMd = await readFile(dailyUrl, 'utf8')
    const dailyFm = load(dailyMd.split('---')[1] ?? '', { schema: JSON_SCHEMA }) ?? {}
    if (dailyFm.mark) {
      console.log(`已保留精选日报（mark: true）：${name}`)
      continue
    }
    await unlink(dailyUrl)
    console.log(`已归档：${name}`)
  }
}
