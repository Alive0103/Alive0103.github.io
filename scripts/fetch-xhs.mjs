/**
 * 实验性独立 Chrome 采集器，当前试跑已停用。
 * 独立配置可能触发账号设备登录上限；日常采集优先复用已登录的 Chrome。
 * 登录态保存在 scripts/.cache/chrome-xhs。
 * node scripts/fetch-xhs.mjs login                # 登录后手动关闭专用窗口
 * node scripts/fetch-xhs.mjs fetch Agent 后端架构   # 收集关键词候选
 * node scripts/fetch-xhs.mjs pilot                # 使用 fresh-pilot.json
 * node scripts/fetch-xhs.mjs read <笔记链接...>     # 最多读取 10 篇正文
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const { chromium } = await import('playwright-core')
  .catch(() => import('/Users/alive/.workbuddy/binaries/node/workspace/node_modules/playwright-core/index.js'))
  .then(m => m.default ?? m)

const config = JSON.parse(await readFile(new URL('fresh-pilot.json', import.meta.url), 'utf8'))
const [mode, ...args] = process.argv.slice(2)
const values = args.filter(arg => arg !== '--headless')
const cache = new URL('.cache/xhs/', import.meta.url)
await mkdir(cache, { recursive: true })

if (!['login', 'fetch', 'pilot', 'read', 'history'].includes(mode))
  throw new Error('用法：fetch-xhs.mjs login | history | pilot | fetch <关键词...> | read <笔记链接...>')
if (mode === 'read' && (!values.length || values.length > config.maxArticles))
  throw new Error(`每次只能读取 1–${config.maxArticles} 篇正文`)

const started = Date.now()
const context = await chromium.launchPersistentContext(fileURLToPath(new URL('.cache/chrome-xhs/', import.meta.url)), {
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: mode !== 'login' && args.includes('--headless'),
  viewport: { width: 1280, height: 900 },
  ignoreDefaultArgs: ['--enable-automation'],
  args: ['--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled'],
})

if (mode === 'history') {
  const page = context.pages()[0]
  const grabCards = async () => {
    await page.locator('section.note-item').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    return page.locator('section.note-item').evaluateAll(els => els.map(el => {
      const links = [...el.querySelectorAll('a[href]')].map(a => a.href).filter(url => /\/(?:search_result|explore)\//.test(url))
      return {
        title: el.querySelector('a.title span, .title')?.textContent?.trim() || '',
        url: links.find(url => new URL(url).searchParams.has('xsec_token')) || links[0] || '',
        author: el.querySelector('.author-wrapper .name, .author .name')?.textContent?.trim() || '',
        stats: el.querySelector('.like-wrapper .count')?.textContent?.trim() || '',
      }
    }).filter(item => item.title).slice(0, 30))
  }
  try {
    await page.goto('https://www.xiaohongshu.com/explore', { waitUntil: 'domcontentloaded', timeout: config.timeoutMs })
    const profileHref = await page.locator('a[href*="/user/profile/"]').first().getAttribute('href', { timeout: 15000 })
    if (!profileHref) throw new Error('未找到个人主页入口（可能未登录）')
    await page.goto(new URL(profileHref, 'https://www.xiaohongshu.com').href, { waitUntil: 'domcontentloaded', timeout: config.timeoutMs })

    await page.getByText('浏览记录', { exact: true }).first().click({ timeout: 15000 })
    const history = await grabCards()

    await page.getByText('收藏', { exact: true }).first().click({ timeout: 15000 })
    await page.waitForTimeout(1500)
    const favorites = await grabCards()

    const historyFile = new URL('history.json', cache)
    await writeFile(historyFile, JSON.stringify({
      collectedAt: new Date(started).toISOString(),
      historyCount: history.length,
      favoritesCount: favorites.length,
      history,
      favorites,
    }, null, 2))
    console.log(`小红书浏览记录：${history.length} 条，收藏：${favorites.length} 条 -> ${fileURLToPath(historyFile)}`)
  }
  finally {
    await context.close()
  }
  process.exit(0)
}

if (mode === 'login') {
  const page = context.pages()[0]
  await page.goto('https://www.xiaohongshu.com/explore', { waitUntil: 'domcontentloaded' })
  console.log('请在专用窗口完成小红书登录，随后手动关闭此窗口。登录是否有效以后续真实搜索结果为准。')
  await page.waitForEvent('close', { timeout: 0 })
  await context.close()
  process.exit(0)
}

const todayDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
const planFile = new URL(`.cache/plan-${todayDate}.json`, import.meta.url)
const plannedKeywords = existsSync(planFile)
  ? JSON.parse(await readFile(planFile, 'utf8')).xhsKeywords
  : null
const pilotKeywords = plannedKeywords?.length ? plannedKeywords : config.xhs.keywords

const exploreTarget = { name: '小红书发现页时兴热点', url: 'https://www.xiaohongshu.com/explore' }
const search = keyword => ({ name: keyword, keyword, url: `https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword, type: '51' })}` })
const targets = mode === 'pilot'
  ? [exploreTarget, ...pilotKeywords.map(search), ...config.xhs.authors.map(url => ({ name: url, url }))]
  : mode === 'read' ? values.map(url => ({ name: url, url })) : values.map(search)
const sources = []
const stamp = new Date(started).toISOString().replace(/[:.]/g, '-')
const capture = async (page, index) => {
  const screenshot = fileURLToPath(new URL(`${stamp}-${index + 1}.png`, cache))
  return page.screenshot({ path: screenshot, timeout: 3000 })
    .then(() => ({ screenshot }), error => ({ screenshotError: error.message }))
}

const sleepRandom = (minMs = 1800, maxMs = 4200) =>
  new Promise(resolve => setTimeout(resolve, minMs + Math.floor(Math.random() * (maxMs - minMs + 1))))

try {
  for (const [index, target] of targets.entries()) {
    if (index > 0) await sleepRandom(2000, 4500)
    const start = Date.now()
    const page = await context.newPage()
    console.log(`开始：${target.name}`)
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: config.timeoutMs })
      const selector = mode === 'read' ? '#detail-desc' : 'section.note-item'
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: 25000 })
      const items = mode === 'read'
        ? [await page.evaluate(() => ({
            title: document.querySelector('#detail-title')?.textContent?.trim() || document.title,
            url: location.href,
            author: document.querySelector('.author-container .username')?.textContent?.trim() || '',
            published: document.querySelector('time[datetime]')?.getAttribute('datetime') || document.querySelector('meta[property="article:published_time"]')?.content || null,
            publishedText: document.querySelector('.note-content .date, .bottom-container .date')?.textContent?.trim() || '',
            content: document.querySelector('#detail-desc').innerText,
          }))]
        : await page.locator('section.note-item').evaluateAll((elements, limit) => elements.map(el => {
          const links = [...el.querySelectorAll('a[href]')].map(a => a.href).filter(url => /\/(?:search_result|explore)\//.test(url))
          return {
            title: el.querySelector('a.title span, .title')?.textContent?.trim() || '',
            url: links.find(url => new URL(url).searchParams.has('xsec_token')) || links[0],
            author: el.querySelector('.author-wrapper .name, .author .name')?.textContent?.trim() || '',
            authorUrl: el.querySelector('a[href*="/user/profile/"]')?.href,
            stats: el.querySelector('.like-wrapper .count')?.textContent?.trim() || '',
            published: null,
            summary: '',
          }
        }).filter(item => item.title && item.url).slice(0, limit), config.xhs.limit)
      const screenshot = await capture(page, index)
      sources.push({ ...target, status: items.length ? 'ok' : 'empty', ...screenshot, elapsedMs: Date.now() - start, items })
      console.log(`${target.name}：${items.length} 条，${Date.now() - start}ms`)
    }
    catch (error) {
      const reason = `未取得${mode === 'read' ? '正文' : '笔记列表'}：${error.message}`
      console.log(`${target.name}：${reason}`)
      const screenshot = await capture(page, index)
      sources.push({ ...target, status: 'needs_attention', error: reason, ...screenshot, elapsedMs: Date.now() - start, items: [] })
    }
    finally {
      await page.close()
    }
  }
}
finally {
  await context.close()
}

const result = { collectedAt: new Date(started).toISOString(), elapsedMs: Date.now() - started, sources }
const file = new URL(`${stamp}.json`, cache)
await writeFile(file, JSON.stringify(result, null, 2))
console.log(`结果：${fileURLToPath(file)}`)
if (mode === 'pilot') console.log(`汇总：node scripts/fetch-pilot.mjs ${fileURLToPath(file)}`)
