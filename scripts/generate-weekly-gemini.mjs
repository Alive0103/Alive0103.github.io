/**
 * 每周日生成：
 * 1) 「新鲜事」周报（pages/fresh/weekly-YYYY-MM-DD.md）
 * 2) 周报极简科技风封面图（public/img/fresh-weekly-YYYY-MM-DD.png）
 * 3) 本地私密「个人输入复盘」（scripts/.cache/reviews/weekly-YYYY-MM-DD.md，不公开发布）
 *
 * 用法：
 *   node scripts/generate-weekly-gemini.mjs [--end YYYY-MM-DD]
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getGenAIClient, rootDir, shanghaiDate } from './gemini-helper.mjs'

function getWeekRange(endStr) {
  const end = new Date(`${endStr}T12:00:00+08:00`)
  const day = end.getDay() || 7
  const monday = new Date(end.getTime() - (day - 1) * 86400000)
  const sunday = new Date(monday.getTime() + 6 * 86400000)
  return {
    periodStart: shanghaiDate(monday),
    periodEnd: shanghaiDate(sunday),
  }
}

function extractImageOutput(interaction) {
  if (interaction.output_image?.data) return interaction.output_image
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const c of step.content ?? []) {
        if (c.type === 'image' && c.data) return c
      }
    }
  }
  return null
}

async function main() {
  const idx = process.argv.indexOf('--end')
  const baseDate = idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : shanghaiDate()
  const { periodStart, periodEnd } = getWeekRange(baseDate)

  const freshDir = resolve(rootDir, 'pages/fresh')
  const files = existsSync(freshDir) ? (await readdir(freshDir)).filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort() : []
  const weekFiles = files.filter(f => {
    const d = f.slice(0, 10)
    return d >= periodStart && d <= periodEnd
  })

  if (!weekFiles.length) {
    console.log(`本周 (${periodStart} ~ ${periodEnd}) 暂无日报可汇总。`)
    return
  }

  const dailies = await Promise.all(weekFiles.map(async f => ({
    date: f.slice(0, 10),
    content: await readFile(resolve(freshDir, f), 'utf8'),
  })))
  const dailyDates = dailies.map(d => d.date)
  const ai = await getGenAIClient()
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen'

  // 1. 生成封面图
  let coverPublicUrl = ''
  try {
    const imgRes = await ai.interactions.create({
      model: 'gemini-nano-banana-2.1',
      response_modalities: ['image'],
      input: 'Minimalist modern tech editorial cover illustration, abstract geometric neural network nodes and glowing light trails on deep slate blue background, clean flat vector aesthetic, no text, no words, 16:9',
    })
    const img = extractImageOutput(imgRes)
    if (img?.data) {
      const imgDir = resolve(rootDir, 'public/img')
      await mkdir(imgDir, { recursive: true })
      const ext = img.mime_type?.includes('jpeg') ? 'jpg' : 'png'
      const imgPath = resolve(imgDir, `fresh-weekly-${periodEnd}.${ext}`)
      await writeFile(imgPath, Buffer.from(img.data, 'base64'))
      coverPublicUrl = `/img/fresh-weekly-${periodEnd}.${ext}`
      console.log(`已生成周报封面：${imgPath}`)
    }
  }
  catch (err) {
    console.log(`封面图生成跳过：${err.message}`)
  }

  // 2. 生成周报 Markdown
  const weeklyRes = await ai.interactions.create({
    model,
    input: `请将本周（${periodStart} 至 ${periodEnd}）的日报汇总提炼为一篇有深度、有趋势洞察的 Valaxy Markdown 周报。
要求：
- YAML frontmatter：title（格式：周报 · ${periodStart.slice(5).replace('-', '.')}—${periodEnd.slice(5).replace('-', '.')}｜本周最核心主线）、date: ${periodEnd}、categories: 新鲜事、icon: i-ri-newspaper-line、type: weekly、markdownClass: markdown-body fresh-brief、periodStart: ${periodStart}、periodEnd: ${periodEnd}、dailyDates: [${dailyDates.join(', ')}]${coverPublicUrl ? `、cover: ${coverPublicUrl}` : ''}、description（100字左右导语）、itemCount（整数）、topics（数组）、highlights（5-8条短标题）。
- 正文开头：<FreshBriefHeader />
- 按「## 本周主线」「## 技术与大模型深水区」「## 社区风向（小红书 & B站）」「## 下周关注」组织，合并跨天同一事件，重点写清趋势演进，不要机械拼接。只输出 Markdown 全文：\n\n${dailies.map(d => `=== ${d.date} ===\n${d.content.slice(0, 3500)}`).join('\n\n')}`,
  })
  const weeklyMd = weeklyRes.output_text?.trim()
  if (weeklyMd) {
    const weeklyPath = resolve(freshDir, `weekly-${periodEnd}.md`)
    await writeFile(weeklyPath, `${weeklyMd}\n`, 'utf8')
    console.log(`已生成周报：${weeklyPath}`)
  }

  // 3. 生成私密「个人输入复盘」（仅存本地 scripts/.cache/reviews/）
  const xhsHistPath = resolve(rootDir, 'scripts/.cache/xhs/history.json')
  const biliHistPath = resolve(rootDir, 'scripts/.cache/bilibili/history.json')
  const xhsHist = existsSync(xhsHistPath) ? JSON.parse(await readFile(xhsHistPath, 'utf8')) : {}
  const biliHist = existsSync(biliHistPath) ? JSON.parse(await readFile(biliHistPath, 'utf8')) : {}

  const reviewRes = await ai.interactions.create({
    model,
    input: `你是一位技术成长教练。请根据用户本周的小红书「收藏」（实用干货）、小红书「浏览记录」、以及 B站「观看历史」，生成一份私密《每周个人输入复盘》。
请分析：
1. 本周注意力分布（你在哪些技术方向花的时间最多？）
2. 最值得动手复现/沉淀的 3 个收藏或视频线索（为什么值得做？）
3. 信息过载提醒（哪些属于重复焦虑或低价值消耗，下周可以少看？）

小红书收藏：${JSON.stringify((xhsHist.favorites ?? []).slice(0, 20).map(i => i.title))}
小红书浏览：${JSON.stringify((xhsHist.history ?? []).slice(0, 20).map(i => i.title))}
B站观看：${JSON.stringify((biliHist.history ?? []).slice(0, 20).map(i => i.title))}`,
  })
  if (reviewRes.output_text?.trim()) {
    const revDir = resolve(rootDir, 'scripts/.cache/reviews')
    await mkdir(revDir, { recursive: true })
    const revPath = resolve(revDir, `weekly-${periodEnd}.md`)
    await writeFile(revPath, `${reviewRes.output_text.trim()}\n`, 'utf8')
    console.log(`已生成私密个人复盘：${revPath}`)
  }
}

main().catch(err => {
  console.error('周报与复盘生成失败：', err)
  process.exit(1)
})
