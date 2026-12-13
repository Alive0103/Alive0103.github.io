/**
 * 多源情报统一编排流水线（Intel Pipeline）：
 * 将原本分散的 8 个脚本串联为可容错、可追踪耗时的标准模式，并记录运行遥测到 scripts/.cache/intel/runs.json。
 *
 * 用法：
 *   node scripts/intel-pipeline.mjs quick    # 轻量静默同步（默认）：关键词规划(按需) -> RSS 全源抓取 -> B站 API 抓取 -> 情报中枢聚类与一手原链溯源（不弹窗）
 *   node scripts/intel-pipeline.mjs hub      # 仅基于本地已有缓存重建情报中枢、打分聚类与一手原链溯源
 *   node scripts/intel-pipeline.mjs social   # 浏览器社媒同步：小红书发现/搜索 -> B站 -> Top N 正文与热评精读 -> 重建情报中枢
 *   node scripts/intel-pipeline.mjs brief    # 生成/更新今日「新鲜事」日报 + 早安语音 TTS + 海苔今日台词
 *   node scripts/intel-pipeline.mjs full     # 全链路完整执行（规划 -> RSS+社媒采集 -> 精读 -> 情报中枢溯源 -> 日报+语音+科研草稿）
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { intelCacheDir } from './intel-hub.mjs'
import { rootDir, shanghaiDate } from './gemini-helper.mjs'

export const runsFilePath = resolve(intelCacheDir, 'runs.json')

async function loadRuns() {
  if (!existsSync(runsFilePath)) return []
  try {
    return JSON.parse(await readFile(runsFilePath, 'utf8'))
  }
  catch {
    return []
  }
}

async function recordRun(entry) {
  await mkdir(intelCacheDir, { recursive: true })
  const history = await loadRuns()
  const next = [entry, ...history.filter(r => r.id !== entry.id)].slice(0, 25)
  await writeFile(runsFilePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
}

function runNodeScript(scriptRelPath, args = [], onLine) {
  return new Promise((resolvePromise) => {
    const started = Date.now()
    const fullPath = resolve(rootDir, scriptRelPath)
    const child = spawn(process.execPath, [fullPath, ...args], {
      cwd: rootDir,
      env: process.env,
    })

    const tailLines = []
    const handleChunk = (chunk, streamName) => {
      const lines = chunk.toString('utf8').split(/\r?\n/).filter(Boolean)
      for (const line of lines) {
        tailLines.push(line)
        if (tailLines.length > 40) tailLines.shift()
        if (onLine) onLine(line, streamName)
        else console.log(`  │ ${line}`)
      }
    }

    child.stdout.on('data', chunk => handleChunk(chunk, 'stdout'))
    child.stderr.on('data', chunk => handleChunk(chunk, 'stderr'))
    child.on('close', (code) => {
      resolvePromise({
        ok: code === 0,
        code: code ?? -1,
        elapsedMs: Date.now() - started,
        tail: tailLines.slice(-12),
      })
    })
  })
}

export function buildPipelineSteps(mode, date) {
  const planExists = existsSync(resolve(rootDir, `scripts/.cache/plan-${date}.json`))
  const steps = []

  if (mode === 'hub') {
    steps.push({ id: 'intel-hub', label: '情报中枢聚类打分 & 一手原链溯源', script: 'scripts/intel-hub.mjs', args: ['--date', date], required: true })
    return steps
  }

  if (mode === 'rss') {
    steps.push({ id: 'fetch-fresh', label: '抓取 35+ 一手科研/技术 RSS 与 HN/GitHub', script: 'scripts/fetch-fresh.mjs', args: [], required: true })
    steps.push({ id: 'intel-hub', label: '更新情报中枢与原链溯源', script: 'scripts/intel-hub.mjs', args: ['--date', date], required: true })
    return steps
  }

  if (mode === 'brief') {
    steps.push({ id: 'generate-fresh', label: '生成今日「新鲜事」Markdown 日报', script: 'scripts/generate-fresh-gemini.mjs', args: ['--date', date], required: true })
    steps.push({ id: 'generate-extras', label: '生成早安语音播报 & 海苔今日台词', script: 'scripts/generate-daily-extras.mjs', args: ['--date', date], required: false })
    return steps
  }

  if (mode === 'social') {
    if (!planExists)
      steps.push({ id: 'plan-keywords', label: 'AI 动态规划今日搜索关键词', script: 'scripts/plan-keywords-gemini.mjs', args: ['--date', date], required: false })
    steps.push({ id: 'fetch-xhs', label: '小红书发现页与关键词采集', script: 'scripts/fetch-xhs.mjs', args: ['pilot'], required: false })
    steps.push({ id: 'fetch-bili', label: 'B站技术视频搜索采集', script: 'scripts/fetch-bilibili.mjs', args: [], required: false })
    steps.push({ id: 'deep-read', label: '小红书 & B站 Top 精选正文热评精读', script: 'scripts/deep-read-social.mjs', args: ['--xhs-limit', '6', '--bili-limit', '6'], required: false })
    steps.push({ id: 'intel-hub', label: '情报中枢聚类打分 & 一手原链溯源', script: 'scripts/intel-hub.mjs', args: ['--date', date], required: true })
    return steps
  }

  if (mode === 'full') {
    steps.push({ id: 'plan-keywords', label: 'AI 动态规划今日搜索关键词', script: 'scripts/plan-keywords-gemini.mjs', args: ['--date', date], required: false })
    steps.push({ id: 'fetch-fresh', label: '抓取全量 RSS / arXiv / HN / GitHub', script: 'scripts/fetch-fresh.mjs', args: [], required: false })
    steps.push({ id: 'fetch-xhs', label: '小红书发现页与关键词采集', script: 'scripts/fetch-xhs.mjs', args: ['pilot'], required: false })
    steps.push({ id: 'fetch-bili', label: 'B站技术视频搜索采集', script: 'scripts/fetch-bilibili.mjs', args: [], required: false })
    steps.push({ id: 'deep-read', label: '社媒 Top 精选正文与热评精读', script: 'scripts/deep-read-social.mjs', args: ['--xhs-limit', '8', '--bili-limit', '8'], required: false })
    steps.push({ id: 'intel-hub', label: '情报中枢聚类打分 & 一手原链溯源', script: 'scripts/intel-hub.mjs', args: ['--date', date], required: true })
    steps.push({ id: 'generate-fresh', label: '生成今日「新鲜事」日报', script: 'scripts/generate-fresh-gemini.mjs', args: ['--date', date], required: false })
    steps.push({ id: 'generate-extras', label: '生成早安语音播报 & 海苔今日台词', script: 'scripts/generate-daily-extras.mjs', args: ['--date', date], required: false })
    steps.push({ id: 'generate-research', label: '生成今日前沿技术精读草稿', script: 'scripts/generate-research-digest.mjs', args: ['--date', date], required: false })
    return steps
  }

  // 默认 quick：静默无弹窗极速同步
  if (!planExists)
    steps.push({ id: 'plan-keywords', label: 'AI 动态规划今日搜索关键词', script: 'scripts/plan-keywords-gemini.mjs', args: ['--date', date], required: false })
  steps.push({ id: 'fetch-fresh', label: '抓取 35+ 一手科研/技术 RSS 与 HN/GitHub', script: 'scripts/fetch-fresh.mjs', args: [], required: false })
  steps.push({ id: 'fetch-bili', label: 'B站技术视频接口静默抓取', script: 'scripts/fetch-bilibili.mjs', args: [], required: false })
  steps.push({ id: 'intel-hub', label: '情报中枢聚类打分 & 一手原链溯源', script: 'scripts/intel-hub.mjs', args: ['--date', date], required: true })
  return steps
}

export async function runPipeline({ mode = 'quick', date = shanghaiDate(), onEvent } = {}) {
  const steps = buildPipelineSteps(mode, date)
  const runId = `run-${Date.now()}`
  const startedAt = new Date().toISOString()
  const t0 = Date.now()
  const stepResults = []

  const emit = (payload) => {
    if (onEvent) onEvent(payload)
  }

  emit({ type: 'start', runId, mode, date, totalSteps: steps.length })
  if (!onEvent) {
    console.log(`\n🚀 启动多源情报流水线 [${mode}] · 日期 ${date} · 共 ${steps.length} 步`)
  }

  let overallStatus = 'ok'
  for (const [idx, step] of steps.entries()) {
    emit({ type: 'step-start', stepId: step.id, label: step.label, index: idx + 1, total: steps.length })
    if (!onEvent) {
      console.log(`\n▶ [${idx + 1}/${steps.length}] ${step.label} (${step.script})`)
    }

    const res = await runNodeScript(step.script, step.args, onEvent
      ? (line, stream) => emit({ type: 'log', stepId: step.id, stream, line })
      : undefined)

    stepResults.push({
      id: step.id,
      label: step.label,
      ok: res.ok,
      code: res.code,
      elapsedMs: res.elapsedMs,
      tail: res.tail,
    })

    emit({ type: 'step-done', stepId: step.id, ok: res.ok, elapsedMs: res.elapsedMs })
    if (!onEvent) {
      console.log(`  ${res.ok ? '✓ 完成' : '✗ 失败'} (${(res.elapsedMs / 1000).toFixed(1)}s)`)
    }

    if (!res.ok) {
      overallStatus = step.required ? 'failed' : 'partial'
      if (step.required) break
    }
  }

  const record = {
    id: runId,
    mode,
    date,
    status: overallStatus,
    startedAt,
    finishedAt: new Date().toISOString(),
    elapsedMs: Date.now() - t0,
    steps: stepResults,
  }
  await recordRun(record)
  emit({ type: 'done', record })
  if (!onEvent) {
    console.log(`\n🏁 流水线结束 [${overallStatus}]，总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  }
  return record
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)
if (isMain) {
  const args = process.argv.slice(2)
  const mode = args.find(a => !a.startsWith('--')) || 'quick'
  const dateIdx = args.indexOf('--date')
  const date = dateIdx !== -1 && args[dateIdx + 1] ? args[dateIdx + 1] : shanghaiDate()

  runPipeline({ mode, date }).then((rec) => {
    if (rec.status === 'failed') process.exit(1)
  }).catch((err) => {
    console.error('流水线异常：', err)
    process.exit(1)
  })
}
