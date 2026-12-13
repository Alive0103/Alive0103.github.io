/**
 * 对最新抓取的小红书笔记与 B站视频进行精选精读（Top N），补全正文、评论与视频字幕，带随机延时防风控。
 *
 * 用法：
 *   node scripts/deep-read-social.mjs [--xhs-limit 8] [--bili-limit 8]
 */
import { existsSync } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const sleepRandom = (minMs = 2200, maxMs = 4800) =>
  new Promise(r => setTimeout(r, minMs + Math.floor(Math.random() * (maxMs - minMs + 1))))

async function findLatestJson(dir) {
  if (!existsSync(dir)) return null
  const entries = (await readdir(dir)).filter(n => n.endsWith('.json') && n !== 'history.json')
  if (!entries.length) return null
  const withTime = await Promise.all(entries.map(async n => ({
    path: resolve(dir, n),
    mtimeMs: (await stat(resolve(dir, n))).mtimeMs,
  })))
  withTime.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return withTime[0].path
}

function parseLimit(flag, fallback) {
  const idx = process.argv.indexOf(flag)
  return idx !== -1 && process.argv[idx + 1] ? Number(process.argv[idx + 1]) : fallback
}

function parseStatNumber(str) {
  const s = String(str ?? '').trim()
  if (!s) return 0
  if (s.endsWith('万')) return parseFloat(s) * 10000
  return parseFloat(s.replace(/[^\d.]/g, '')) || 0
}

async function enrichXhs(xhsPath, limit) {
  if (!xhsPath) return console.log('未找到小红书缓存文件，跳过精读。')
  const data = JSON.parse(await readFile(xhsPath, 'utf8'))
  const candidates = []
  const seen = new Set()

  for (const source of data.sources ?? []) {
    for (const item of source.items ?? []) {
      if (!item.url || item.content) continue
      const noteId = item.url.split('/').pop()?.split('?')[0]
      if (!noteId || seen.has(noteId)) continue
      seen.add(noteId)
      candidates.push({ item, score: parseStatNumber(item.stats) + (source.name.includes('发现页') ? 500 : 0) })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  const picked = candidates.slice(0, limit)
  if (!picked.length) return console.log('小红书无需补充精读的条目。')

  console.log(`开始小红书精选精读（${picked.length} 篇，带随机延时）...`)
  const context = await chromium.launchPersistentContext(resolve(rootDir, 'scripts/.cache/chrome-xhs'), {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false,
    viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled'],
  })

  try {
    for (const [idx, { item }] of picked.entries()) {
      if (idx > 0) await sleepRandom(2500, 5200)
      const page = await context.newPage()
      try {
        await page.goto(item.url, { waitUntil: 'commit', timeout: 25000 })
        await page.locator('#detail-desc, .note-content').first().waitFor({ state: 'visible', timeout: 12000 })
        const detail = await page.evaluate(() => {
          const body = document.querySelector('#detail-desc')?.innerText?.trim() || ''
          const dateText = document.querySelector('.note-content .date, .bottom-container .date')?.textContent?.trim() || ''
          const comments = [...document.querySelectorAll('.comment-item .content, .parent-comment .content')]
            .slice(0, 8)
            .map(el => el.textContent?.trim())
            .filter(Boolean)
          return { body, dateText, comments }
        })
        if (detail.dateText) item.publishedText = detail.dateText
        const commentBlock = detail.comments.length ? `\n\n[热门评论]\n- ${detail.comments.join('\n- ')}` : ''
        item.content = `${detail.body}${commentBlock}`.trim()
        console.log(`  [${idx + 1}/${picked.length}] ${item.title.slice(0, 28)}... (${item.content.length} 字)`)
      }
      catch (err) {
        console.log(`  [${idx + 1}/${picked.length}] 跳过 ${item.title.slice(0, 24)}：${err.message.split('\n')[0]}`)
      }
      finally {
        await page.close()
      }
    }
  }
  finally {
    await context.close()
  }

  await writeFile(xhsPath, JSON.stringify(data, null, 2), 'utf8')
  console.log(`已更新小红书精读结果：${xhsPath}`)
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      referer: 'https://www.bilibili.com/',
    },
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function enrichBilibili(biliPath, limit) {
  if (!biliPath) return console.log('未找到 B站缓存文件，跳过精读。')
  const data = JSON.parse(await readFile(biliPath, 'utf8'))
  const candidates = []
  const seen = new Set()

  for (const source of data.sources ?? []) {
    for (const item of source.items ?? []) {
      if (!item.bvid || item.content) continue
      if (seen.has(item.bvid)) continue
      seen.add(item.bvid)
      candidates.push({ item, score: Number(item.play ?? 0) + Number(item.favorites ?? 0) * 10 })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  const picked = candidates.slice(0, limit)
  if (!picked.length) return console.log('B站无需补充精读的条目。')

  console.log(`开始 B站精选精读（${picked.length} 个视频，抓完整简介+热评，带随机延时）...`)
  const context = await chromium.launchPersistentContext(resolve(rootDir, 'scripts/.cache/chrome-bili'), {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false,
    viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled'],
  })

  try {
    for (const [idx, { item }] of picked.entries()) {
      if (idx > 0) await sleepRandom(1800, 3800)
      const page = await context.newPage()
      try {
        await page.goto(`https://www.bilibili.com/video/${item.bvid}`, { waitUntil: 'domcontentloaded', timeout: 25000 })
        await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {})
        await page.waitForTimeout(1800)
        await page.evaluate(() => window.scrollBy(0, 900))
        await page.waitForTimeout(1200)
        const detail = await page.evaluate(() => {
          const desc = document.querySelector('.desc-info-text, #v_desc .basic-desc-info')?.textContent?.trim() || ''
          const tags = [...document.querySelectorAll('.tag-link')].map(e => e.textContent?.trim()).filter(Boolean).slice(0, 8)
          const comments = [...document.querySelectorAll('.reply-item .reply-content, #commentapp .reply-content')]
            .slice(0, 6)
            .map(e => e.textContent?.trim())
            .filter(Boolean)
          return { desc, tags, comments }
        })
        const parts = []
        if (detail.desc) parts.push(`[完整简介]\n${detail.desc.slice(0, 900)}`)
        if (detail.tags.length) parts.push(`[标签] ${detail.tags.join('、')}`)
        if (detail.comments.length) parts.push(`[热门评论]\n- ${detail.comments.join('\n- ')}`)
        item.content = parts.join('\n\n').trim()
        console.log(`  [${idx + 1}/${picked.length}] ${item.title.slice(0, 28)}... (${item.content.length} 字)`)
      }
      catch (err) {
        console.log(`  [${idx + 1}/${picked.length}] 跳过 ${item.bvid}：${err.message.split('\n')[0]}`)
      }
      finally {
        await page.close()
      }
    }
  }
  finally {
    await context.close()
  }

  await writeFile(biliPath, JSON.stringify(data, null, 2), 'utf8')
  console.log(`已更新 B站精读结果：${biliPath}`)
}

async function main() {
  const xhsLimit = parseLimit('--xhs-limit', 8)
  const biliLimit = parseLimit('--bili-limit', 8)
  const xhsPath = await findLatestJson(resolve(rootDir, 'scripts/.cache/xhs'))
  const biliPath = await findLatestJson(resolve(rootDir, 'scripts/.cache/bilibili'))

  await enrichXhs(xhsPath, xhsLimit)
  await enrichBilibili(biliPath, biliLimit)
}

main().catch(err => {
  console.error('精读失败：', err)
  process.exit(1)
})
