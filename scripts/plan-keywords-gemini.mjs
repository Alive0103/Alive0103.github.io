/**
 * 根据 fresh-profile.json 与近期博客/新鲜事记录，调用 Gemini 动态规划今日小红书 & B站搜索关键词。
 *
 * 用法：
 *   node scripts/plan-keywords-gemini.mjs [--date YYYY-MM-DD]
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoogleGenAI } from '@google/genai'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))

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

async function collectRecentTitles(dir, limit = 10) {
  if (!existsSync(dir)) return []
  const files = (await readdir(dir)).filter(f => f.endsWith('.md')).sort().slice(-limit)
  const items = []
  for (const file of files) {
    const content = await readFile(resolve(dir, file), 'utf8')
    const titleMatch = content.match(/^title:\s*(.+)$/m)
    if (titleMatch) items.push(`${file}: ${titleMatch[1].trim()}`)
  }
  return items
}

async function main() {
  await loadDotEnv(resolve(rootDir, '.env'))
  const dateArgIdx = process.argv.indexOf('--date')
  const date = dateArgIdx !== -1 && process.argv[dateArgIdx + 1]
    ? process.argv[dateArgIdx + 1]
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })

  const profile = JSON.parse(await readFile(resolve(rootDir, 'scripts/fresh-profile.json'), 'utf8'))
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen'

  if (!process.env.GEMINI_API_KEY) {
    console.error('缺少 GEMINI_API_KEY，回退使用固定关键词。')
    process.exit(1)
  }

  const recentFresh = profile.readRecentFreshBriefs
    ? await collectRecentTitles(resolve(rootDir, 'pages/fresh'), 5)
    : []
  const recentPosts = profile.readRecentBlogPosts
    ? [
        ...(await collectRecentTitles(resolve(rootDir, 'pages/posts'), 5)),
        ...(await collectRecentTitles(resolve(rootDir, 'pages/essays'), 5)),
      ]
    : []

  const xhsHistoryPath = resolve(rootDir, 'scripts/.cache/xhs/history.json')
  const xhsProfileData = existsSync(xhsHistoryPath) ? JSON.parse(await readFile(xhsHistoryPath, 'utf8')) : {}
  const formatNotes = list => (list ?? []).slice(0, 30).map(i => `${i.title}${i.author ? ` (@${i.author})` : ''}`)
  const xhsFavorites = formatNotes(xhsProfileData.favorites)
  const xhsHistory = formatNotes(xhsProfileData.history ?? xhsProfileData.items)

  const biliHistoryPath = resolve(rootDir, 'scripts/.cache/bilibili/history.json')
  const biliHistory = existsSync(biliHistoryPath)
    ? (JSON.parse(await readFile(biliHistoryPath, 'utf8')).history ?? []).slice(0, 30).map(i => `${i.title}${i.author ? ` (@${i.author})` : ''}`)
    : []

  const count = profile.dynamicKeywordCount ?? 3
  const prompt = `今天是 ${date}。请根据用户的兴趣偏好与近期浏览/收藏记录，为其规划今天要去「小红书」和「B站」主动搜索的关键词。

用户兴趣偏好：
${JSON.stringify(profile, null, 2)}

用户近期小红书「收藏」（代表认为实用、有高价值的内容，请重点参考）：
${xhsFavorites.join('\n') || '暂无'}

用户近期小红书「浏览记录」（代表日常感兴趣、正在探索的内容）：
${xhsHistory.join('\n') || '暂无'}

用户近期 B站「观看历史」（代表在 B站真正花时间看的视频主题）：
${biliHistory.join('\n') || '暂无'}

近期日报标题：
${recentFresh.join('\n') || '无'}

近期博客文章/随笔标题：
${recentPosts.join('\n') || '无'}

要求：
1. 用户是**一线程序员 & AI Agent 开发者**，拒绝空泛大词（严禁生成“AI 前沿”“人工智能”“科技热点”这类信息密度低的宽泛词）。
2. 除了固定保底词外，为小红书和 B站各额外生成 ${count} 个**严格贴合用户真实浏览/收藏记录与兴趣方向**的具体词（不要强行塞入工具/IDE广告词，且不与保底词重复）。
3. 严格只输出合法 JSON，不要包含 markdown 代码块，格式如下：
{
  "date": "${date}",
  "reasoning": "一句话说明今天的选题侧重",
  "xhsKeywords": ["词1", "词2"],
  "bilibiliKeywords": ["词1", "词2"]
}`

  const client = new GoogleGenAI({})
  const interaction = await client.interactions.create({
    model,
    input: prompt,
  })

  const rawText = (interaction.output_text || '').replace(/^```json\s*|\s*```$/g, '').trim()
  const parsed = JSON.parse(rawText)

  const xhsKeywords = [...new Set([...(profile.fixedKeywords?.xhs ?? []), ...(parsed.xhsKeywords ?? [])])]
  const bilibiliKeywords = [...new Set([...(profile.fixedKeywords?.bilibili ?? []), ...(parsed.bilibiliKeywords ?? [])])]

  const plan = {
    date,
    generatedAt: new Date().toISOString(),
    reasoning: parsed.reasoning || '',
    xhsKeywords,
    bilibiliKeywords,
  }

  const cacheDir = resolve(rootDir, 'scripts/.cache')
  await mkdir(cacheDir, { recursive: true })
  const outPath = resolve(cacheDir, `plan-${date}.json`)
  await writeFile(outPath, JSON.stringify(plan, null, 2), 'utf8')
  console.log(`已生成今日搜索计划：${outPath}`)
  console.log(`小红书关键词 (${xhsKeywords.length})：${xhsKeywords.join('、')}`)
  console.log(`B站关键词 (${bilibiliKeywords.length})：${bilibiliKeywords.join('、')}`)
}

main().catch(err => {
  console.error('关键词规划失败：', err)
  process.exit(1)
})
