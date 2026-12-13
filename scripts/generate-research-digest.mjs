/**
 * 从小红书收藏与今日前沿科研/工程 RSS 中挑选 1–2 篇最值得沉淀的硬核技术内容，
 * 调用 Gemini 拆解为结构化学习笔记草稿（draft: true），写入 pages/posts/research-YYYY-MM-DD.md。
 *
 * 用法：
 *   node scripts/generate-research-digest.mjs [--date YYYY-MM-DD]
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getGenAIClient, rootDir, shanghaiDate } from './gemini-helper.mjs'

async function main() {
  const idx = process.argv.indexOf('--date')
  const date = idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : shanghaiDate()

  const freshPath = resolve(rootDir, `scripts/.cache/fresh-${date}.json`)
  const xhsHistPath = resolve(rootDir, 'scripts/.cache/xhs/history.json')
  const profilePath = resolve(rootDir, 'scripts/fresh-profile.json')

  const rssRaw = existsSync(freshPath) ? JSON.parse(await readFile(freshPath, 'utf8')) : []
  const xhsHist = existsSync(xhsHistPath) ? JSON.parse(await readFile(xhsHistPath, 'utf8')) : {}
  const profile = existsSync(profilePath) ? JSON.parse(await readFile(profilePath, 'utf8')) : {}

  const techRss = rssRaw
    .filter(s => ['大模型', '程序员'].includes(s.tag) && s.items?.length)
    .flatMap(s => s.items.slice(0, 4).map(i => ({ source: s.name, title: i.title, url: i.url, summary: (i.summary ?? '').slice(0, 250) })))

  const favorites = (xhsHist.favorites ?? []).slice(0, 15).map(i => ({ title: i.title, author: i.author, url: i.url }))
  if (!techRss.length && !favorites.length) {
    console.log('暂无可用的科研/收藏素材，跳过拆解。')
    return
  }

  const ai = await getGenAIClient()
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen'
  const res = await ai.interactions.create({
    model,
    input: `请结合用户的技术兴趣（${JSON.stringify(profile.interests ?? [])}），从以下候选前沿文章与用户收藏中挑选最有技术含金量的 1–2 个主题，拆解成一篇结构化的技术精读笔记草稿（Markdown 格式，用于 Valaxy 博客 pages/posts/）。

要求：
- YAML frontmatter：title（简洁专业的技术笔记标题）、date: ${date}、categories: 技术笔记、tags: [Agent, LLM, 科研精读]、draft: true、description（80字内摘要）
- 结构清晰：## 为什么值得关注 → ## 核心机制与工程拆解 → ## 对 Agent 开发的启发 → ## 原文与延伸线索（严格保留真实链接，不编造未提供的实验数字）
- 只输出 Markdown 全文：

RSS 候选：${JSON.stringify(techRss.slice(0, 20))}
小红书收藏：${JSON.stringify(favorites)}`,
  })

  const md = res.output_text?.trim()
  if (!md) throw new Error('Gemini 未返回有效笔记内容')

  const postsDir = resolve(rootDir, 'pages/posts')
  await mkdir(postsDir, { recursive: true })
  const outPath = resolve(postsDir, `research-${date}.md`)
  await writeFile(outPath, `${md}\n`, 'utf8')
  console.log(`已生成技术精读草稿（draft: true）：${outPath}`)
}

main().catch(err => {
  console.error('科研精读生成失败：', err)
  process.exit(1)
})
