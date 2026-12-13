import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GoogleGenAI } from '@google/genai'

export const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))

export function shanghaiDate(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
}

export async function loadDotEnv(envPath = resolve(rootDir, '.env')) {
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

export async function getGenAIClient(apiVersion) {
  await loadDotEnv()
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  if (!apiKey)
    throw new Error('缺少 GEMINI_API_KEY：请在 .env 或环境变量中配置后重试。')
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { httpOptions: { apiVersion } } : {}),
  })
}

export async function findLatestScrapeJson(dirPath) {
  if (!existsSync(dirPath)) return null
  const entries = (await readdir(dirPath)).filter(name => name.endsWith('.json') && name !== 'history.json')
  if (!entries.length) return null
  const withTime = await Promise.all(
    entries.map(async (name) => {
      const fullPath = resolve(dirPath, name)
      const info = await stat(fullPath)
      return { fullPath, mtimeMs: info.mtimeMs }
    }),
  )
  withTime.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return withTime[0].fullPath
}

export async function createJsonInteraction({ ai, model, input, systemInstruction, schema }) {
  const client = ai || (await getGenAIClient())
  const targetModel = model || process.env.GEMINI_MODEL || 'gemini-4-hydrogen'
  const interaction = await client.interactions.create({
    model: targetModel,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    input,
    ...(schema
      ? {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }
      : {}),
  })
  const raw = (interaction.output_text || '').replace(/^```json\s*|\s*```$/g, '').trim()
  if (!raw) throw new Error('Gemini 未返回有效 JSON 响应')
  return JSON.parse(raw)
}
