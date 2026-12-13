/**
 * 轻量级本地多源情报工作台服务（Intel Workbench Server）：
 * 零第三方 Web 框架依赖（纯 node:http），支持：
 * - 独立本地页面（http://127.0.0.1:4399）与博客内嵌隐藏工作台（/intel/）双端跨域安全直连
 * - 基于 INTEL_PASSWORD 的 SHA-256 恒定时间鉴权 + Origin 白名单 + 防爆破限流
 * - 多源情报流、精选/折叠/批注持久化、按需原链溯源、多线索一键生成精读草稿
 * - 未公开草稿（pages/posts/** 下所有 draft: true 文章）在线预览与一键转正发布
 * - 每次变更后自动后台重打包 public/data/intel-vault.enc.json 加密保险箱
 *
 * 用法：
 *   node scripts/intel-server.mjs [--port 4399]
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, extname, join, normalize, relative, resolve } from 'node:path'
import { buildIntelVault } from './build-intel-vault.mjs'
import {
  buildIntelHub,
  generateWorkbenchResearchDraft,
  hubFilePath,
  loadCurationState,
  traceSingleItemOnDemand,
  updateCurationItem,
} from './intel-hub.mjs'
import { runPipeline, runsFilePath } from './intel-pipeline.mjs'
import { loadDotEnv, rootDir, shanghaiDate } from './gemini-helper.mjs'

await loadDotEnv()

const args = process.argv.slice(2)
const portIdx = args.indexOf('--port')
const PORT = Number((portIdx !== -1 && args[portIdx + 1]) || process.env.INTEL_PORT || 4399)
const HOST = process.env.INTEL_HOST || '127.0.0.1'

let activeJob = null
const sseClients = new Set()
const failTracker = new Map()

function expectedAuthDigest() {
  const pwd = process.env.INTEL_PASSWORD || ''
  if (!pwd) return null
  return createHash('sha256').update(`alive-intel:${pwd}`).digest('hex')
}

function isAllowedOrigin(origin) {
  if (!origin) return true
  return (
    origin === 'https://alive0103.github.io'
    || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  )
}

function applyCors(req, res) {
  const origin = req.headers.origin
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'Origin')
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
    res.setHeader('access-control-allow-headers', 'Content-Type, X-Intel-Auth')
  }
}

function verifyAuth(req, url) {
  const expected = expectedAuthDigest()
  if (!expected) return { ok: true }

  const ip = req.socket.remoteAddress || 'local'
  const now = Date.now()
  const rec = failTracker.get(ip)
  if (rec && rec.blockedUntil > now) {
    return { ok: false, status: 429, error: '密码尝试过于频繁，请 60 秒后再试' }
  }

  const provided = String(req.headers['x-intel-auth'] || url.searchParams.get('auth') || '').trim()
  if (provided.length === expected.length) {
    const a = Buffer.from(provided, 'utf8')
    const b = Buffer.from(expected, 'utf8')
    if (timingSafeEqual(a, b)) {
      failTracker.delete(ip)
      return { ok: true }
    }
  }

  const count = (rec && now - rec.firstAt < 60_000 ? rec.count : 0) + 1
  failTracker.set(ip, {
    count,
    firstAt: rec && now - rec.firstAt < 60_000 ? rec.firstAt : now,
    blockedUntil: count >= 8 ? now + 60_000 : 0,
  })
  return { ok: false, status: 401, error: '工作台密码未认证或密码错误' }
}

function scheduleVaultRepack() {
  if (!process.env.INTEL_PASSWORD) return
  clearTimeout(scheduleVaultRepack._timer)
  scheduleVaultRepack._timer = setTimeout(() => {
    buildIntelVault({ ifConfigured: true }).catch(err => console.warn('[VaultRepack]', err.message))
  }, 600)
}

function broadcastSse(event) {
  const payload = `data: ${JSON.stringify(event)}\n\n`
  for (const res of sseClients) {
    try {
      res.write(payload)
    }
    catch {
      sseClients.delete(res)
    }
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(data))
}

async function readJsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  return raw ? JSON.parse(raw) : {}
}

function parseFrontmatter(markdown) {
  const m = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return { meta: {}, body: markdown }
  const block = m[1]
  const meta = {}
  for (const line of block.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!kv) continue
    const [, k, vRaw] = kv
    const v = vRaw.trim()
    if (v === 'true') meta[k] = true
    else if (v === 'false') meta[k] = false
    else if (/^\d+$/.test(v)) meta[k] = Number(v)
    else meta[k] = v.replace(/^['"]|['"]$/g, '')
  }
  return { meta, rawFrontmatter: block, body: markdown.slice(m[0].length).trim() }
}

async function walkMarkdownFiles(dirPath) {
  if (!existsSync(dirPath)) return []
  const out = []
  const entries = await readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) out.push(...(await walkMarkdownFiles(full)))
    else if (entry.isFile() && entry.name.endsWith('.md') && entry.name !== 'index.md') out.push(full)
  }
  return out
}

async function listMarkdownDocs() {
  const freshDir = resolve(rootDir, 'pages/fresh')
  const postsDir = resolve(rootDir, 'pages/posts')

  const briefs = []
  if (existsSync(freshDir)) {
    const files = (await readdir(freshDir))
      .filter(f => f.endsWith('.md') && f !== 'index.md')
      .sort()
      .reverse()
    for (const file of files) {
      const full = resolve(freshDir, file)
      const content = await readFile(full, 'utf8')
      const { meta } = parseFrontmatter(content)
      briefs.push({
        file,
        relPath: `pages/fresh/${file}`,
        title: meta.title || file,
        date: meta.date || file.replace(/\.md$/, ''),
        type: meta.type || (file.startsWith('weekly-') ? 'weekly' : 'daily'),
        marked: meta.mark === true,
        audio: meta.audio || null,
        itemCount: meta.itemCount || null,
        description: meta.description || '',
      })
    }
  }

  const drafts = []
  const allPosts = await walkMarkdownFiles(postsDir)
  for (const full of allPosts) {
    const content = await readFile(full, 'utf8')
    const { meta, body } = parseFrontmatter(content)
    const file = basename(full)
    if (meta.draft === true || file.startsWith('research-')) {
      const info = await stat(full)
      const relPath = relative(rootDir, full).replace(/\\/g, '/')
      drafts.push({
        file,
        relPath,
        title: meta.title || file,
        date: meta.date || '',
        categories: meta.categories || '',
        draft: meta.draft === true,
        description: meta.description || '',
        wordCount: body.length,
        updatedAt: new Date(info.mtimeMs).toISOString(),
      })
    }
  }
  drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return { briefs, drafts }
}

async function toggleBriefMark(fileName) {
  const safeName = basename(fileName)
  const fullPath = resolve(rootDir, 'pages/fresh', safeName)
  if (!existsSync(fullPath)) throw new Error(`未找到简报文件：${safeName}`)

  const raw = await readFile(fullPath, 'utf8')
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) throw new Error('文件缺少 YAML frontmatter')

  let fm = m[1]
  let marked = false
  if (/^mark:\s*true\s*$/m.test(fm)) {
    fm = fm.replace(/^mark:\s*true\s*\r?\n?/m, '')
    marked = false
  }
  else if (/^mark:\s*false\s*$/m.test(fm)) {
    fm = fm.replace(/^mark:\s*false\s*$/m, 'mark: true')
    marked = true
  }
  else {
    fm = `${fm.trimEnd()}\nmark: true`
    marked = true
  }

  const next = `---\n${fm.trim()}\n---${raw.slice(m[0].length)}`
  await writeFile(fullPath, next, 'utf8')
  scheduleVaultRepack()
  return { file: safeName, marked }
}

async function toggleDraftPublish(relPathInput) {
  const rel = normalize(relPathInput || '').replace(/^(\.\.(\/|\\|$))+/, '')
  if (!rel.startsWith('pages/posts/') || !rel.endsWith('.md')) {
    throw new Error('仅允许操作 pages/posts/ 下的 Markdown 文章')
  }
  const fullPath = resolve(rootDir, rel)
  if (!fullPath.startsWith(resolve(rootDir, 'pages/posts')) || !existsSync(fullPath)) {
    throw new Error('目标草稿文件不存在')
  }

  const raw = await readFile(fullPath, 'utf8')
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) throw new Error('文章缺少 YAML frontmatter')

  let fm = m[1]
  let isDraft = true
  if (/^draft:\s*true\s*$/m.test(fm)) {
    fm = fm.replace(/^draft:\s*true\s*\r?\n?/m, '')
    isDraft = false
  }
  else if (/^draft:\s*false\s*$/m.test(fm)) {
    fm = fm.replace(/^draft:\s*false\s*$/m, 'draft: true')
    isDraft = true
  }
  else {
    fm = `${fm.trimEnd()}\ndraft: true`
    isDraft = true
  }

  const next = `---\n${fm.trim()}\n---${raw.slice(m[0].length)}`
  await writeFile(fullPath, next, 'utf8')
  scheduleVaultRepack()
  return { relPath: rel, draft: isDraft }
}

async function loadOverview() {
  if (!existsSync(hubFilePath)) {
    await buildIntelHub({ date: shanghaiDate(), useAi: false, maxTrace: 10 })
  }
  const hub = JSON.parse(await readFile(hubFilePath, 'utf8'))
  const curation = await loadCurationState()

  for (const item of hub.items || []) {
    const cur = curation.items[item.id]
    if (cur) {
      if ('starred' in cur) item.starred = Boolean(cur.starred)
      if ('muted' in cur) item.muted = Boolean(cur.muted)
      if ('userNote' in cur) item.userNote = cur.userNote || ''
      if ('draftPath' in cur) item.draftPath = cur.draftPath || item.draftPath || null
    }
  }

  const profilePath = resolve(rootDir, 'scripts/fresh-profile.json')
  const profile = existsSync(profilePath) ? JSON.parse(await readFile(profilePath, 'utf8')) : {}
  const runs = existsSync(runsFilePath) ? JSON.parse(await readFile(runsFilePath, 'utf8')) : []
  const docs = await listMarkdownDocs()

  return {
    mode: 'local',
    hub,
    profile,
    runs,
    docs,
    activeJob,
  }
}

const server = createServer(async (req, res) => {
  try {
    applyCors(req, res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`)
    const pathname = url.pathname

    if (req.method === 'GET' && pathname === '/') {
      const htmlPath = resolve(rootDir, 'scripts/intel-ui.html')
      const html = await readFile(htmlPath, 'utf8')
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(html)
      return
    }

    if (req.method === 'GET' && pathname === '/api/ping') {
      sendJson(res, 200, { ok: true, requiresAuth: Boolean(expectedAuthDigest()) })
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/audio/')) {
      const safeAudio = basename(pathname)
      const audioPath = resolve(rootDir, 'public/audio', safeAudio)
      if (!existsSync(audioPath)) {
        sendJson(res, 404, { error: '音频文件不存在' })
        return
      }
      const info = await stat(audioPath)
      const ext = extname(safeAudio).toLowerCase()
      const mime = ext === '.mp3' ? 'audio/mpeg' : 'audio/wav'
      res.writeHead(200, {
        'content-type': mime,
        'content-length': info.size,
        'accept-ranges': 'bytes',
      })
      createReadStream(audioPath).pipe(res)
      return
    }

    // 所有 /api/* 接口统一校验密码摘要
    if (pathname.startsWith('/api/')) {
      const auth = verifyAuth(req, url)
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error })
        return
      }
    }

    if (req.method === 'GET' && pathname === '/api/overview') {
      const data = await loadOverview()
      sendJson(res, 200, data)
      return
    }

    if (req.method === 'POST' && pathname === '/api/curation') {
      const body = await readJsonBody(req)
      if (!body.itemId) return sendJson(res, 400, { error: '缺少 itemId' })
      const patch = {}
      if ('starred' in body) patch.starred = Boolean(body.starred)
      if ('muted' in body) patch.muted = Boolean(body.muted)
      if ('userNote' in body) patch.userNote = String(body.userNote ?? '')
      const updated = await updateCurationItem(body.itemId, patch)
      scheduleVaultRepack()
      sendJson(res, 200, { ok: true, itemId: body.itemId, curation: updated })
      return
    }

    if (req.method === 'POST' && pathname === '/api/trace') {
      const body = await readJsonBody(req)
      if (!body.itemId) return sendJson(res, 400, { error: '缺少 itemId' })
      const item = await traceSingleItemOnDemand(body.itemId, body.query || '')
      scheduleVaultRepack()
      sendJson(res, 200, { ok: true, item })
      return
    }

    if (req.method === 'POST' && pathname === '/api/generate-draft') {
      const body = await readJsonBody(req)
      const result = await generateWorkbenchResearchDraft({
        itemIds: Array.isArray(body.itemIds) ? body.itemIds : [],
        customAngle: String(body.customAngle || ''),
      })
      scheduleVaultRepack()
      sendJson(res, 200, { ok: true, ...result })
      return
    }

    if (req.method === 'GET' && pathname === '/api/doc') {
      const rel = normalize(url.searchParams.get('path') || '').replace(/^(\.\.(\/|\\|$))+/, '')
      if (!rel.startsWith('pages/fresh/') && !rel.startsWith('pages/posts/')) {
        return sendJson(res, 403, { error: '仅允许预览 pages/fresh 或 pages/posts 下的文档' })
      }
      const full = resolve(rootDir, rel)
      if (!full.startsWith(resolve(rootDir, 'pages')) || !existsSync(full)) {
        return sendJson(res, 404, { error: '文档不存在' })
      }
      const content = await readFile(full, 'utf8')
      const { meta, body } = parseFrontmatter(content)
      sendJson(res, 200, { path: rel, meta, body, raw: content })
      return
    }

    if (req.method === 'POST' && pathname === '/api/briefs/toggle-mark') {
      const body = await readJsonBody(req)
      if (!body.file) return sendJson(res, 400, { error: '缺少文件名' })
      const result = await toggleBriefMark(body.file)
      sendJson(res, 200, { ok: true, ...result })
      return
    }

    if (req.method === 'POST' && pathname === '/api/drafts/toggle-publish') {
      const body = await readJsonBody(req)
      if (!body.relPath) return sendJson(res, 400, { error: '缺少草稿路径' })
      const result = await toggleDraftPublish(body.relPath)
      sendJson(res, 200, { ok: true, ...result })
      return
    }

    if (req.method === 'POST' && pathname === '/api/profile') {
      const body = await readJsonBody(req)
      const profilePath = resolve(rootDir, 'scripts/fresh-profile.json')
      const current = existsSync(profilePath) ? JSON.parse(await readFile(profilePath, 'utf8')) : {}
      const merged = {
        ...current,
        role: typeof body.role === 'string' ? body.role.trim() : current.role,
        interests: Array.isArray(body.interests) ? body.interests.map(s => String(s).trim()).filter(Boolean) : current.interests,
        exclude: Array.isArray(body.exclude) ? body.exclude.map(s => String(s).trim()).filter(Boolean) : current.exclude,
        fixedKeywords: body.fixedKeywords && typeof body.fixedKeywords === 'object'
          ? {
              xhs: Array.isArray(body.fixedKeywords.xhs) ? body.fixedKeywords.xhs.map(s => String(s).trim()).filter(Boolean) : current.fixedKeywords?.xhs,
              bilibili: Array.isArray(body.fixedKeywords.bilibili) ? body.fixedKeywords.bilibili.map(s => String(s).trim()).filter(Boolean) : current.fixedKeywords?.bilibili,
            }
          : current.fixedKeywords,
        dynamicKeywordCount: Number.isFinite(Number(body.dynamicKeywordCount))
          ? Number(body.dynamicKeywordCount)
          : current.dynamicKeywordCount,
      }
      await writeFile(profilePath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
      scheduleVaultRepack()
      sendJson(res, 200, { ok: true, profile: merged })
      return
    }

    if (req.method === 'GET' && pathname === '/api/pipeline/stream') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      })
      res.write(`data: ${JSON.stringify({ type: 'hello', activeJob })}\n\n`)
      sseClients.add(res)
      req.on('close', () => sseClients.delete(res))
      return
    }

    if (req.method === 'POST' && pathname === '/api/pipeline/run') {
      if (activeJob) {
        return sendJson(res, 409, { error: `已有任务正在运行中：${activeJob.mode}` })
      }
      const body = await readJsonBody(req)
      const mode = ['quick', 'hub', 'rss', 'social', 'brief', 'full'].includes(body.mode) ? body.mode : 'quick'
      activeJob = { mode, startedAt: new Date().toISOString() }
      broadcastSse({ type: 'job-state', activeJob })

      runPipeline({
        mode,
        date: shanghaiDate(),
        onEvent: event => broadcastSse(event),
      })
        .then(() => scheduleVaultRepack())
        .catch(err => broadcastSse({ type: 'error', message: err.message }))
        .finally(() => {
          activeJob = null
          broadcastSse({ type: 'job-state', activeJob: null })
        })

      sendJson(res, 200, { ok: true, started: activeJob })
      return
    }

    sendJson(res, 404, { error: 'Not Found' })
  }
  catch (err) {
    console.error('[IntelServer Error]', err)
    sendJson(res, 500, { error: err.message || '服务器内部错误' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`\n✨ 温铮的多源情报工作台已启动：http://${HOST}:${PORT}`)
  console.log(`   - 密码鉴权：${expectedAuthDigest() ? '已启用 (INTEL_PASSWORD)' : '未设置'}`)
  console.log(`   - 支持博客 /intel/ 页面自动直连与云端加密保险箱同步\n`)
})
