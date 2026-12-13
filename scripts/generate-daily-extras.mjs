/**
 * 为当日「新鲜事」日报生成：
 * 1) 语音早安播报音频（public/audio/fresh-YYYY-MM-DD.wav）并自动写入日报 frontmatter
 * 2) 博客 Live2D 看板娘「海苔」的今日限定台词（更新 data/pet-lines.ts 的 fresh 列表）
 *
 * 用法：
 *   node scripts/generate-daily-extras.mjs [--date YYYY-MM-DD]
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { getGenAIClient, rootDir, shanghaiDate } from './gemini-helper.mjs'

function extractAudioOutput(interaction) {
  if (interaction.output_audio?.data) return interaction.output_audio
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const c of step.content ?? []) {
        if (c.type === 'audio' && c.data) return c
      }
    }
  }
  return null
}

async function generateAudio(ai, date, markdown, mdPath) {
  const scriptRes = await ai.interactions.create({
    model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    input: `请将以下博客「新鲜事」日报提炼为一段 240–320 字的中文「早安科技播报」口播稿。语气自然亲切、像朋友聊天播报，不要念 URL 链接和 Markdown 符号，结尾加一句简短的早安祝愿：\n\n${markdown.slice(0, 5000)}`,
  })
  const speechText = scriptRes.output_text?.trim()
  if (!speechText) throw new Error('未能生成语音口播稿')

  const ttsAi = await getGenAIClient('v1beta')
  const ttsRes = await ttsAi.interactions.create({
    model: 'gemini-3.8-flash-tts',
    input: speechText,
    response_modalities: ['audio'],
    generation_config: {
      speech_config: [{ voice: 'achernar', language: 'zh-CN' }],
    },
  })
  const audio = extractAudioOutput(ttsRes)
  if (!audio?.data) throw new Error('Gemini TTS 未返回音频数据')

  const ext = audio.mime_type?.includes('mpeg') ? 'mp3' : 'wav'
  const audioDir = resolve(rootDir, 'public/audio')
  await mkdir(audioDir, { recursive: true })
  const audioPath = resolve(audioDir, `fresh-${date}.${ext}`)
  await writeFile(audioPath, Buffer.from(audio.data, 'base64'))
  const publicUrl = `/audio/fresh-${date}.${ext}`

  // 将 audio 字段写入当日日报 frontmatter
  const parts = markdown.split('---')
  if (parts.length >= 3 && !/^audio:/m.test(parts[1])) {
    parts[1] = `${parts[1].trimEnd()}\naudio: ${publicUrl}\n`
    await writeFile(mdPath, parts.join('---'), 'utf8')
  }
  console.log(`已生成今日语音早报：${audioPath}`)
}

async function updatePetLines(ai, markdown) {
  const petPath = resolve(rootDir, 'data/pet-lines.ts')
  if (!existsSync(petPath)) return

  const res = await ai.interactions.create({
    model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    input: `你是博客里的巡夜小猫看板娘「海苔」，说话可爱俏皮、偶尔带点猫猫口癖或小鱼干比喻。请根据今天的新鲜事内容，生成 3 句简短的「新鲜事」栏目台词（每句不超过 26 个字）。严格只输出合法 JSON 字符串数组，不要包含 markdown 代码块：\n\n${markdown.slice(0, 3000)}`,
  })
  const raw = (res.output_text || '').replace(/^```json\s*|\s*```$/g, '').trim()
  const newLines = JSON.parse(raw)
  if (!Array.isArray(newLines) || !newLines.length) return

  const baseLines = ['报纸给你，边角被我坐热了。', '点一下卡片就能翻面看要闻哦。']
  const merged = [...baseLines, ...newLines.slice(0, 3).map(s => String(s).trim())]
  const literal = merged.map(s => `'${s.replace(/'/g, "\\'")}'`).join(', ')

  const content = await readFile(petPath, 'utf8')
  const updated = content.replace(/(\bfresh:\s*)\[[^\]]*\]/, `$1[${literal}]`)
  await writeFile(petPath, updated, 'utf8')
  console.log(`已更新看板娘「海苔」今日台词：${merged.slice(2).join(' | ')}`)
}

async function main() {
  const idx = process.argv.indexOf('--date')
  const date = idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : shanghaiDate()
  const mdPath = resolve(rootDir, `pages/fresh/${date}.md`)
  if (!existsSync(mdPath)) throw new Error(`未找到日报文件：${mdPath}`)

  const markdown = await readFile(mdPath, 'utf8')
  const ai = await getGenAIClient()

  await generateAudio(ai, date, markdown, mdPath).catch(err => {
    console.log(`语音早报跳过：${err.message}`)
  })
  await updatePetLines(ai, markdown)
}

main().catch(err => {
  console.error('每日附加生成失败：', err)
  process.exit(1)
})
