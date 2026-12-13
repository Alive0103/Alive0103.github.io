/**
 * B站采集器：支持登录、读取个人观看历史、以及按关键词搜索热门/前沿视频。
 *
 * 用法：
 *   node scripts/fetch-bilibili.mjs login         # 打开浏览器扫码登录 B站（持久化到 scripts/.cache/chrome-bili）
 *   node scripts/fetch-bilibili.mjs history       # 读取最近 30 条 B站观看历史
 *   node scripts/fetch-bilibili.mjs [关键词...]    # 按今日规划或指定关键词搜索视频
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const stripHtml = text => String(text ?? '').replace(/<[^>]+>/g, '').trim()

async function launchBiliChrome() {
  return chromium.launchPersistentContext(resolve(rootDir, 'scripts/.cache/chrome-bili'), {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false,
    viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled'],
  })
}

async function resolveKeywords(cliArgs) {
  if (cliArgs.length) return cliArgs
  const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
  const planFile = new URL(`.cache/plan-${date}.json`, import.meta.url)
  if (existsSync(planFile)) {
    const plan = JSON.parse(await readFile(planFile, 'utf8'))
    if (plan.bilibiliKeywords?.length) return plan.bilibiliKeywords
  }
  const profileFile = new URL('fresh-profile.json', import.meta.url)
  if (existsSync(profileFile)) {
    const profile = JSON.parse(await readFile(profileFile, 'utf8'))
    if (profile.fixedKeywords?.bilibili?.length) return profile.fixedKeywords.bilibili
  }
  return ['Agent开发', 'LLM']
}

async function searchBilibili(keyword, limit = 10) {
  const params = new URLSearchParams({
    search_type: 'video',
    keyword,
    order: 'totalrank',
    page: '1',
    page_size: String(limit),
  })
  const res = await fetch(`https://api.bilibili.com/x/web-interface/wbi/search/type?${params}`, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      referer: 'https://www.bilibili.com/',
    },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  if (json.code !== 0) throw new Error(`B站接口错误: ${json.code} ${json.message}`)

  const list = json.data?.result ?? []
  return list.slice(0, limit).map(v => ({
    title: stripHtml(v.title),
    url: v.arcurl || `https://www.bilibili.com/video/${v.bvid}`,
    bvid: v.bvid,
    author: v.author || '',
    play: v.play ?? 0,
    favorites: v.favorites ?? 0,
    danmaku: v.video_review ?? 0,
    duration: v.duration || '',
    published: v.pubdate ? new Date(v.pubdate * 1000).toISOString() : null,
    summary: stripHtml(v.description).slice(0, 200),
  }))
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2)
  const cacheDir = new URL('.cache/bilibili/', import.meta.url)
  await mkdir(cacheDir, { recursive: true })

  if (mode === 'login') {
    const context = await launchBiliChrome()
    const page = context.pages()[0]
    await page.goto('https://www.bilibili.com', { waitUntil: 'domcontentloaded' })
    console.log('请在专用窗口点击右上角登录并用 B站 App 扫码确认；登录成功后会自动保存并关闭窗口。')
    let closed = false
    page.on('close', () => { closed = true })
    while (!closed) {
      const cookies = await context.cookies('https://www.bilibili.com').catch(() => [])
      if (cookies.some(c => c.name === 'SESSDATA' && c.value)) {
        await page.waitForTimeout(2000)
        console.log('检测到 B站登录成功（SESSDATA 已保存）！')
        break
      }
      await new Promise(r => setTimeout(r, 1000))
    }
    await context.close()
    process.exit(0)
  }

  if (mode === 'history') {
    const context = await launchBiliChrome()
    const page = context.pages()[0]
    try {
      await page.goto('https://www.bilibili.com', { waitUntil: 'commit', timeout: 25000 })
      await page.waitForTimeout(2500)
      const data = await page.evaluate(async () => {
        const res = await fetch('https://api.bilibili.com/x/web-interface/history/cursor?ps=30&type=archive', { credentials: 'include' })
        return res.json()
      })
      if (data?.code !== 0) throw new Error(`未登录或接口受限：${data?.message || data?.code}`)
      const history = (data.data?.list ?? []).map(item => ({
        title: item.title || '',
        bvid: item.history?.bvid || '',
        author: item.author_name || '',
        tag: item.tag_name || '',
        url: item.history?.bvid ? `https://www.bilibili.com/video/${item.history.bvid}` : '',
      })).filter(i => i.title)
      const outFile = new URL('history.json', cacheDir)
      await writeFile(outFile, JSON.stringify({ collectedAt: new Date().toISOString(), count: history.length, history }, null, 2))
      console.log(`B站观看历史：${history.length} 条 -> ${fileURLToPath(outFile)}`)
    }
    finally {
      await context.close()
    }
    process.exit(0)
  }

  const started = Date.now()
  const keywords = await resolveKeywords(mode ? [mode, ...rest] : [])
  const sources = []
  for (const keyword of keywords) {
    const start = Date.now()
    console.log(`开始 B站：${keyword}`)
    try {
      const items = await searchBilibili(keyword, 10)
      sources.push({
        name: keyword,
        keyword,
        status: items.length ? 'ok' : 'empty',
        elapsedMs: Date.now() - start,
        items,
      })
      console.log(`B站 ${keyword}：${items.length} 条，${Date.now() - start}ms`)
    }
    catch (err) {
      console.log(`B站 ${keyword} 失败：${err.message}`)
      sources.push({
        name: keyword,
        keyword,
        status: 'error',
        error: err.message,
        elapsedMs: Date.now() - start,
        items: [],
      })
    }
  }

  const stamp = new Date(started).toISOString().replace(/[:.]/g, '-')
  const outFile = new URL(`${stamp}.json`, cacheDir)
  await writeFile(outFile, JSON.stringify({
    collectedAt: new Date(started).toISOString(),
    elapsedMs: Date.now() - started,
    sources,
  }, null, 2))
  console.log(`B站结果：${fileURLToPath(outFile)}`)
}

main().catch(err => {
  console.error('B站采集失败：', err)
  process.exit(1)
})
