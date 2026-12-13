/**
 * 私有情报工作台保险箱加密打包器（AES-256-GCM + PBKDF2-SHA256）：
 * 将本机最新多源情报（hub.json + curation.json）、兴趣画像、新鲜事简报、以及所有未公开草稿（draft: true）
 * 与可选的单仓 GitHub Token 使用 INTEL_PASSWORD 加密为静态密文包 public/data/intel-vault.enc.json。
 *
 * 特点：
 * - 纯密文发布到静态站点，无密码者在源码或网络包中无法获知任何一条情报、私人收藏或草稿内容
 * - 浏览器端使用原生 WebCrypto (crypto.subtle) 零第三方依赖毫秒级解密
 *
 * 用法：
 *   node scripts/build-intel-vault.mjs [--if-configured]
 */
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { buildIntelHub, hubFilePath, loadCurationState } from './intel-hub.mjs'
import { runsFilePath } from './intel-pipeline.mjs'
import { loadDotEnv, rootDir, shanghaiDate } from './gemini-helper.mjs'

export const vaultOutputPath = resolve(rootDir, 'public/data/intel-vault.enc.json')
const PBKDF2_ITERATIONS = 210_000

function parseFrontmatter(markdown) {
  const m = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return { meta: {}, body: markdown }
  const meta = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!kv) continue
    const [, k, vRaw] = kv
    const v = vRaw.trim()
    if (v === 'true') meta[k] = true
    else if (v === 'false') meta[k] = false
    else if (/^\d+$/.test(v)) meta[k] = Number(v)
    else meta[k] = v.replace(/^['"]|['"]$/g, '')
  }
  return { meta, body: markdown.slice(m[0].length).trim() }
}

async function walkMarkdownFiles(dirPath) {
  if (!existsSync(dirPath)) return []
  const out = []
  const entries = await readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walkMarkdownFiles(full)))
    }
    else if (entry.isFile() && entry.name.endsWith('.md') && entry.name !== 'index.md') {
      out.push(full)
    }
  }
  return out
}

async function collectVaultDocs() {
  const freshFiles = await walkMarkdownFiles(resolve(rootDir, 'pages/fresh'))
  const briefs = []
  for (const full of freshFiles.sort().reverse().slice(0, 20)) {
    const raw = await readFile(full, 'utf8')
    const { meta, body } = parseFrontmatter(raw)
    const relPath = relative(rootDir, full).replace(/\\/g, '/')
    briefs.push({
      file: full.split('/').pop(),
      relPath,
      title: meta.title || relPath,
      date: meta.date || '',
      type: meta.type || (relPath.includes('weekly-') ? 'weekly' : 'daily'),
      marked: meta.mark === true,
      audio: meta.audio || null,
      itemCount: meta.itemCount || null,
      description: meta.description || '',
      body,
    })
  }

  // 收集 pages/posts/ 下所有未公开草稿（draft: true）及 research-*.md，支持在外地加密审阅与一键转正发布
  const postFiles = await walkMarkdownFiles(resolve(rootDir, 'pages/posts'))
  const drafts = []
  for (const full of postFiles) {
    const raw = await readFile(full, 'utf8')
    const { meta, body } = parseFrontmatter(raw)
    const relPath = relative(rootDir, full).replace(/\\/g, '/')
    const fileName = full.split('/').pop() || ''
    if (meta.draft === true || fileName.startsWith('research-')) {
      const info = await stat(full)
      drafts.push({
        file: fileName,
        relPath,
        title: meta.title || fileName,
        date: meta.date || '',
        categories: meta.categories || '',
        draft: meta.draft === true,
        description: meta.description || '',
        updatedAt: new Date(info.mtimeMs).toISOString(),
        wordCount: body.length,
        body,
      })
    }
  }
  drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return { briefs, drafts }
}

export function encryptPayloadAesGcm(plaintextObj, password) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, PBKDF2_ITERATIONS, 32, 'sha256')
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const jsonBytes = Buffer.from(JSON.stringify(plaintextObj), 'utf8')
  const encrypted = Buffer.concat([cipher.update(jsonBytes), cipher.final()])
  const authTag = cipher.getAuthTag()
  // WebCrypto AES-GCM expects ciphertext || 16-byte authTag
  const combined = Buffer.concat([encrypted, authTag])

  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: combined.toString('base64'),
    packedAt: new Date().toISOString(),
  }
}

export async function buildIntelVault({ ifConfigured = false } = {}) {
  await loadDotEnv()
  const password = process.env.INTEL_PASSWORD
  if (!password) {
    if (ifConfigured) {
      console.log('[IntelVault] 未检测到 INTEL_PASSWORD，保留已有加密保险箱跳过重打包。')
      return null
    }
    throw new Error('缺少 INTEL_PASSWORD：请在 .env 或 GitHub Secrets 中配置工作台密码。')
  }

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
  const runs = existsSync(runsFilePath) ? JSON.parse(await readFile(runsFilePath, 'utf8')).slice(0, 12) : []
  const docs = await collectVaultDocs()

  const payload = {
    packedAt: new Date().toISOString(),
    repo: process.env.INTEL_GITHUB_REPO || 'Alive0103/Alive0103.github.io',
    branch: process.env.INTEL_GITHUB_BRANCH || 'main',
    githubToken: process.env.INTEL_GITHUB_TOKEN || '',
    hub,
    profile,
    runs,
    docs,
  }

  const envelope = encryptPayloadAesGcm(payload, password)
  await mkdir(resolve(vaultOutputPath, '..'), { recursive: true })
  await writeFile(vaultOutputPath, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8')

  const sizeKb = (Buffer.byteLength(JSON.stringify(envelope)) / 1024).toFixed(1)
  console.log(
    `🔐 已生成 AES-256-GCM 加密情报保险箱：public/data/intel-vault.enc.json (${sizeKb} KB | 情报 ${hub.items?.length ?? 0} 条 | 简报 ${docs.briefs.length} 篇 | 私密草稿 ${docs.drafts.length} 篇)`,
  )
  return envelope
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)
if (isMain) {
  const ifConfigured = process.argv.includes('--if-configured')
  buildIntelVault({ ifConfigured }).catch((err) => {
    console.error('加密打包失败：', err)
    process.exit(1)
  })
}
