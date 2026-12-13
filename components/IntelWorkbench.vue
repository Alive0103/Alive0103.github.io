<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

interface PrimarySource {
  kind: 'arxiv' | 'github' | 'hn' | 'official' | 'blog'
  label: string
  url: string
  title?: string
  arxivId?: string
  authors?: string[]
  published?: string | null
  abstract?: string
  pdfUrl?: string | null
  repo?: string
  description?: string
  stars?: number
  language?: string | null
  points?: number
  comments?: number
  primaryUrl?: string | null
}

interface IntelItem {
  id: string
  platform: 'rss' | 'xhs' | 'bilibili'
  platformLabel: string
  domain: string
  title: string
  url: string
  author?: string
  published?: string | null
  summary?: string
  content?: string
  signalScore: number
  isNoise?: boolean
  insight?: string
  isXhsFavorite?: boolean
  isWatchedHistory?: boolean
  starred?: boolean
  muted?: boolean
  userNote?: string
  draftPath?: string | null
  metrics?: {
    likes?: number
    play?: number
    favorites?: number
    duration?: string
  }
  primarySources?: PrimarySource[]
}

interface IntelCluster {
  id: string
  title: string
  domain: string
  signalScore: number
  isCrossPlatform: boolean
  platforms: string[]
  itemCount: number
  leadInsight: string
  primarySources: PrimarySource[]
  itemIds: string[]
}

const LOCAL_API = 'http://127.0.0.1:4399'
const SESSION_KEY = 'alive:intel:pwd'
const ENC_PAT_KEY = 'alive:intel:ghpat:v1'
const LOCAL_CURATION_KEY = 'alive:intel:cloud-curation'

const unlocked = ref(false)
const unlocking = ref(false)
const showPwd = ref(false)
const passwordInput = ref('')
const activePassword = ref('')
const authHex = ref('')
const unlockError = ref('')
const vaultPackedAt = ref('')

const connMode = ref<'local' | 'cloud'>('cloud')
const activeTab = ref<'stream' | 'docs' | 'sources' | 'console'>('stream')
const toastMsg = ref('')
let toastTimer: number | undefined
let eventSource: EventSource | null = null

const repoSlug = ref('Alive0103/Alive0103.github.io')
const repoBranch = ref('main')
const githubToken = ref('')
const showTokenModal = ref(false)
const tokenInput = ref('')

const hub = ref<any>(null)
const profile = reactive({
  role: '',
  interestsText: '',
  excludeText: '',
  xhsKwText: '',
  biliKwText: '',
})
const runs = ref<any[]>([])
const docs = ref<{ briefs: any[], drafts: any[] }>({ briefs: [], drafts: [] })
const activeJob = ref<any>(null)
const terminalLog = ref('等待触发任务...\n')

// Filters & Interaction State
const filterPlatform = ref('all')
const filterDomain = ref('all')
const filterClusterId = ref<string | null>(null)
const minScore = ref(52)
const showNoise = ref(false)
const searchQuery = ref('')
const selectedIds = reactive(new Set<string>())
const expandedBodyIds = reactive(new Set<string>())
const expandedNoteIds = reactive(new Set<string>())
const noteDrafts = reactive<Record<string, string>>({})
const basketAngle = ref('')
const busyAction = ref(false)

// Markdown Reader Drawer
const drawerOpen = ref(false)
const drawerDoc = reactive({
  title: '',
  path: '',
  audio: '',
  html: '',
})

const PLATFORMS = [
  { id: 'all', label: '全部情报' },
  { id: 'starred', label: '★ 看板精选' },
  { id: 'xhs-fav', label: '❤️ 小红书我的收藏' },
  { id: 'traced', label: '🔗 有一手原链' },
  { id: 'xhs', label: '小红书' },
  { id: 'bilibili', label: 'B站' },
  { id: 'rss', label: 'RSS / arXiv / HN' },
]

const DOMAINS = ['all', 'Agent与记忆', '大模型科研', '程序员与架构', '大厂与行业', '客服与对话', '投资与证券', '个人成长']

function notify(msg: string, ms = 2800) {
  toastMsg.value = msg
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMsg.value = ''
  }, ms)
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations = 210000) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function decryptVaultEnvelope(envelope: any, password: string) {
  const salt = b64ToBytes(envelope.salt)
  const iv = b64ToBytes(envelope.iv)
  const ct = b64ToBytes(envelope.ct)
  const key = await deriveAesKey(password, salt, envelope.iter || 210000)
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct)
  return JSON.parse(new TextDecoder().decode(plainBuf))
}

async function encryptLocalToken(token: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveAesKey(password, salt, 120000)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token))
  return JSON.stringify({
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(ct)),
  })
}

async function decryptLocalToken(rawJson: string, password: string): Promise<string> {
  const env = JSON.parse(rawJson)
  const key = await deriveAesKey(password, b64ToBytes(env.salt), 120000)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.ct))
  return new TextDecoder().decode(plain)
}

function hydrateProfileForm(p: any) {
  profile.role = p?.role || ''
  profile.interestsText = (p?.interests || []).join('\n')
  profile.excludeText = (p?.exclude || []).join('\n')
  profile.xhsKwText = (p?.fixedKeywords?.xhs || []).join(', ')
  profile.biliKwText = (p?.fixedKeywords?.bilibili || []).join(', ')
}

function applyCloudLocalCuration(items: IntelItem[]) {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_CURATION_KEY) || '{}')
    for (const item of items) {
      const c = saved[item.id]
      if (c) {
        if ('starred' in c) item.starred = Boolean(c.starred)
        if ('muted' in c) item.muted = Boolean(c.muted)
        if ('userNote' in c) item.userNote = c.userNote
      }
      noteDrafts[item.id] = item.userNote || ''
    }
  }
  catch {}
}

function saveCloudLocalCuration(id: string, patch: Record<string, any>) {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_CURATION_KEY) || '{}')
    saved[id] = { ...(saved[id] || {}), ...patch }
    localStorage.setItem(LOCAL_CURATION_KEY, JSON.stringify(saved))
  }
  catch {}
}

async function localApi(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${LOCAL_API}${path}`, {
    ...opts,
    headers: {
      'content-type': 'application/json',
      'x-intel-auth': authHex.value,
      ...(opts.headers || {}),
    },
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

function connectLocalSse() {
  eventSource?.close()
  const es = new EventSource(`${LOCAL_API}/api/pipeline/stream?auth=${encodeURIComponent(authHex.value)}`)
  eventSource = es
  es.onmessage = async (ev) => {
    try {
      const msg = JSON.parse(ev.data)
      if (msg.type === 'hello' || msg.type === 'job-state') {
        activeJob.value = msg.activeJob
      }
      else if (msg.type === 'start') {
        terminalLog.value += `\n▶ 开始任务 ${msg.runId} [${msg.mode}]（共 ${msg.totalSteps} 步）\n`
      }
      else if (msg.type === 'step-start') {
        terminalLog.value += `\n── [${msg.index}/${msg.total}] ${msg.label} ──\n`
      }
      else if (msg.type === 'log') {
        terminalLog.value += `  ${msg.line}\n`
      }
      else if (msg.type === 'done') {
        terminalLog.value += `\n🏁 执行完毕 [${msg.record.status}]，总耗时 ${(msg.record.elapsedMs / 1000).toFixed(1)}s\n`
        notify(`✅ 流水线 [${msg.record.mode}] 已完成`)
        const fresh = await localApi('/api/overview')
        hub.value = fresh.hub
        runs.value = fresh.runs || []
        docs.value = fresh.docs || { briefs: [], drafts: [] }
      }
    }
    catch {}
  }
}

async function unlockVault(pwdArg?: string) {
  const pwd = (pwdArg ?? passwordInput.value).trim()
  if (!pwd) {
    unlockError.value = '请输入工作台解锁口令'
    return
  }
  unlocking.value = true
  unlockError.value = ''

  try {
    const hex = await sha256Hex(`alive-intel:${pwd}`)
    let localData: any = null
    let localRejected = false

    // 1. 先以 1.3s 超时快速探测本机满血服务是否在线
    try {
      const res = await fetch(`${LOCAL_API}/api/overview`, {
        headers: { 'x-intel-auth': hex },
        signal: AbortSignal.timeout(1300),
      })
      if (res.status === 401 || res.status === 429) {
        localRejected = true
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || '口令错误')
      }
      if (res.ok) {
        localData = await res.json()
      }
    }
    catch (err: any) {
      if (localRejected) throw err
    }

    // 2. 同时尝试解密静态保险箱（用于云端模式，或在直连模式下提取预置配置）
    let vaultData: any = null
    try {
      const vRes = await fetch(`/data/intel-vault.enc.json?t=${Date.now()}`, { cache: 'no-store' })
      if (vRes.ok) {
        const envelope = await vRes.json()
        vaultPackedAt.value = envelope.packedAt || ''
        vaultData = await decryptVaultEnvelope(envelope, pwd)
      }
    }
    catch {
      if (!localData) {
        throw new Error('口令错误：AES-256-GCM 密文认证标签校验未通过')
      }
    }

    if (!localData && !vaultData) {
      throw new Error('未找到加密保险箱文件且本机服务未开启，请先运行 pnpm intel:pack')
    }

    activePassword.value = pwd
    authHex.value = hex
    sessionStorage.setItem(SESSION_KEY, pwd)

    // 恢复 GitHub Token（优先读取本地用该密码加密的 Token，其次读取保险箱内置 Token）
    const encLocalPat = localStorage.getItem(ENC_PAT_KEY)
    if (encLocalPat) {
      githubToken.value = await decryptLocalToken(encLocalPat, pwd).catch(() => '')
    }
    if (!githubToken.value && vaultData?.githubToken) {
      githubToken.value = vaultData.githubToken
    }
    if (vaultData?.repo) repoSlug.value = vaultData.repo
    if (vaultData?.branch) repoBranch.value = vaultData.branch

    if (localData) {
      connMode.value = 'local'
      hub.value = localData.hub
      hydrateProfileForm(localData.profile)
      runs.value = localData.runs || []
      docs.value = localData.docs || { briefs: [], drafts: [] }
      activeJob.value = localData.activeJob
      for (const item of hub.value?.items || []) noteDrafts[item.id] = item.userNote || ''
      connectLocalSse()
    }
    else {
      connMode.value = 'cloud'
      hub.value = vaultData.hub
      hydrateProfileForm(vaultData.profile)
      runs.value = vaultData.runs || []
      docs.value = vaultData.docs || { briefs: [], drafts: [] }
      applyCloudLocalCuration(hub.value?.items || [])
    }

    unlocked.value = true
    passwordInput.value = ''
  }
  catch (err: any) {
    sessionStorage.removeItem(SESSION_KEY)
    unlockError.value = err.message || '解锁失败'
  }
  finally {
    unlocking.value = false
  }
}

function lockVault() {
  eventSource?.close()
  eventSource = null
  sessionStorage.removeItem(SESSION_KEY)
  unlocked.value = false
  activePassword.value = ''
  authHex.value = ''
  hub.value = null
}

async function saveGithubToken() {
  const tok = tokenInput.value.trim()
  githubToken.value = tok
  if (tok && activePassword.value) {
    const enc = await encryptLocalToken(tok, activePassword.value)
    localStorage.setItem(ENC_PAT_KEY, enc)
    notify('🔑 GitHub Token 已用你的工作台口令加密保存在当前设备')
  }
  else {
    localStorage.removeItem(ENC_PAT_KEY)
    notify('已清除当前设备保存的 GitHub Token')
  }
  tokenInput.value = ''
  showTokenModal.value = false
}

// GitHub Cloud Write Helpers
async function ghApi(path: string, opts: RequestInit = {}) {
  if (!githubToken.value) {
    showTokenModal.value = true
    throw new Error('云端远程写入需先配置一枚仅限本仓库权限的 GitHub Token')
  }
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${githubToken.value}`,
      'content-type': 'application/json',
      ...(opts.headers || {}),
    },
  })
  if (res.status === 204) return {}
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || `GitHub API HTTP ${res.status}`)
  return data
}

async function ghMutateRepoFile(relPath: string, mutator: (prev: string) => string, commitMsg: string) {
  const encodedPath = relPath.split('/').map(encodeURIComponent).join('/')
  const fileObj = await ghApi(`/repos/${repoSlug.value}/contents/${encodedPath}?ref=${encodeURIComponent(repoBranch.value)}`)
  const prevText = new TextDecoder().decode(b64ToBytes(fileObj.content || ''))
  const nextText = mutator(prevText)
  await ghApi(`/repos/${repoSlug.value}/contents/${encodedPath}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: commitMsg,
      content: bytesToB64(new TextEncoder().encode(nextText)),
      sha: fileObj.sha,
      branch: repoBranch.value,
    }),
  })
}

async function ghTriggerRemoteAction(action: string, extraInputs: Record<string, string> = {}) {
  await ghApi(`/repos/${repoSlug.value}/actions/workflows/intel-remote.yml/dispatches`, {
    method: 'POST',
    body: JSON.stringify({
      ref: repoBranch.value,
      inputs: {
        action,
        ...extraInputs,
      },
    }),
  })
}

// Computed Feed & Stats
const visibleItems = computed<IntelItem[]>(() => {
  const all: IntelItem[] = hub.value?.items || []
  const activeCluster = filterClusterId.value
    ? (hub.value?.clusters || []).find((c: IntelCluster) => c.id === filterClusterId.value)
    : null
  const clusterSet = activeCluster ? new Set(activeCluster.itemIds) : null
  const q = searchQuery.value.trim().toLowerCase()

  return all.filter((item) => {
    if (clusterSet && !clusterSet.has(item.id)) return false
    if (!showNoise.value && (item.isNoise || item.muted) && filterPlatform.value !== 'starred') return false
    if (item.signalScore < minScore.value && filterPlatform.value !== 'starred' && !clusterSet) return false

    if (filterPlatform.value === 'starred' && !item.starred) return false
    if (filterPlatform.value === 'xhs-fav' && !item.isXhsFavorite) return false
    if (filterPlatform.value === 'traced' && !item.primarySources?.length) return false
    if (filterPlatform.value === 'xhs' && item.platform !== 'xhs') return false
    if (filterPlatform.value === 'bilibili' && item.platform !== 'bilibili') return false
    if (filterPlatform.value === 'rss' && item.platform !== 'rss') return false

    if (filterDomain.value !== 'all' && item.domain !== filterDomain.value) return false

    if (q) {
      const hay = `${item.title} ${item.insight || ''} ${item.author || ''} ${item.summary || ''} ${item.content || ''} ${(item.primarySources || []).map(p => `${p.title || ''} ${p.repo || ''} ${p.arxivId || ''}`).join(' ')}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

const starredCount = computed(() => (hub.value?.items || []).filter((i: IntelItem) => i.starred).length)

function formatNum(n?: number) {
  const v = Number(n || 0)
  if (!v) return ''
  return v >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v)
}

function formatTime(iso?: string) {
  if (!iso) return '未知'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function escHtml(s: string) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c] || c))
}

function renderMarkdownLite(md: string) {
  const lines = String(md || '').split(/\r?\n/)
  let html = ''
  let inCode = false
  let inList = false
  const inline = (s: string) => escHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')

  for (const rawLine of lines) {
    if (rawLine.startsWith('```')) {
      if (inList) { html += '</ul>'; inList = false }
      html += inCode ? '</code></pre>' : '<pre><code>'
      inCode = !inCode
      continue
    }
    if (inCode) {
      html += `${escHtml(rawLine)}\n`
      continue
    }
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      if (inList) { html += '</ul>'; inList = false }
      continue
    }
    if (line.startsWith('<FreshBriefHeader')) continue
    if (line.startsWith('### ')) { if (inList) { html += '</ul>'; inList = false } html += `<h3>${inline(line.slice(4))}</h3>` }
    else if (line.startsWith('## ')) { if (inList) { html += '</ul>'; inList = false } html += `<h2>${inline(line.slice(3))}</h2>` }
    else if (line.startsWith('# ')) { if (inList) { html += '</ul>'; inList = false } html += `<h1>${inline(line.slice(2))}</h1>` }
    else if (line.startsWith('> ')) { if (inList) { html += '</ul>'; inList = false } html += `<blockquote>${inline(line.slice(2))}</blockquote>` }
    else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true }
      html += `<li>${inline(line.replace(/^([-*]|\d+\.)\s+/, ''))}</li>`
    }
    else {
      if (inList) { html += '</ul>'; inList = false }
      html += `<p>${inline(line)}</p>`
    }
  }
  if (inList) html += '</ul>'
  if (inCode) html += '</code></pre>'
  return html
}

// Actions
async function toggleStar(item: IntelItem) {
  item.starred = !item.starred
  if (connMode.value === 'local') {
    await localApi('/api/curation', { method: 'POST', body: JSON.stringify({ itemId: item.id, starred: item.starred }) })
  }
  else {
    saveCloudLocalCuration(item.id, { starred: item.starred })
  }
  notify(item.starred ? '★ 已加入看板精选' : '已取消精选')
}

async function toggleMute(item: IntelItem) {
  item.muted = !item.muted
  if (connMode.value === 'local') {
    await localApi('/api/curation', { method: 'POST', body: JSON.stringify({ itemId: item.id, muted: item.muted }) })
  }
  else {
    saveCloudLocalCuration(item.id, { muted: item.muted })
  }
  notify(item.muted ? '已折叠该条目' : '已恢复显示')
}

async function saveNote(item: IntelItem) {
  const val = noteDrafts[item.id] ?? ''
  item.userNote = val
  if (connMode.value === 'local') {
    await localApi('/api/curation', { method: 'POST', body: JSON.stringify({ itemId: item.id, userNote: val }) })
  }
  else {
    saveCloudLocalCuration(item.id, { userNote: val })
  }
  notify('✏️ 批注已保存')
}

async function traceItem(item: IntelItem) {
  if (connMode.value !== 'local') {
    const q = encodeURIComponent(item.title)
    window.open(`https://www.google.com/search?q=${q}+site:arxiv.org+OR+site:github.com`, '_blank')
    return
  }
  const custom = window.prompt('输入英文论文标题/开源仓库关键词深搜（直接点确定则由 Gemini 自动推断）：', '')
  if (custom === null) return
  busyAction.value = true
  try {
    const res = await localApi('/api/trace', { method: 'POST', body: JSON.stringify({ itemId: item.id, query: custom }) })
    Object.assign(item, res.item)
    notify(item.primarySources?.length ? `已溯源到 ${item.primarySources.length} 条一手原链！` : '暂未检索到匹配的 arXiv / GitHub / HN 原链')
  }
  catch (err: any) {
    notify(`溯源失败：${err.message}`)
  }
  finally {
    busyAction.value = false
  }
}

function toggleSelect(id: string) {
  if (selectedIds.has(id)) selectedIds.delete(id)
  else selectedIds.add(id)
}

function addClusterToBasket(c: IntelCluster) {
  c.itemIds.forEach(id => selectedIds.add(id))
  notify(`已将「${c.title}」的 ${c.itemIds.length} 条线索加入精读篮`)
}

async function generateDraftFromIds(ids: string[], angle = '') {
  if (!ids.length) return
  busyAction.value = true
  try {
    if (connMode.value === 'local') {
      notify(`正在调用本机 Gemini 深度拆解 ${ids.length} 条线索（约 12-20s）...`, 16000)
      const res = await localApi('/api/generate-draft', {
        method: 'POST',
        body: JSON.stringify({ itemIds: ids, customAngle: angle }),
      })
      selectedIds.clear()
      basketAngle.value = ''
      const fresh = await localApi('/api/overview')
      hub.value = fresh.hub
      docs.value = fresh.docs
      notify(`✨ 已生成本地草稿：${res.relPath}`)
      await openDoc(res.relPath)
    }
    else {
      await ghTriggerRemoteAction('draft', {
        item_ids: ids.join(','),
        custom_angle: angle,
      })
      selectedIds.clear()
      basketAngle.value = ''
      notify('☁️ 已触发 GitHub Actions 云端生成精读草稿，约 1-2 分钟后自动加密回传站点！', 5000)
    }
  }
  catch (err: any) {
    notify(`操作失败：${err.message}`, 4200)
  }
  finally {
    busyAction.value = false
  }
}

async function openDoc(docOrPath: any) {
  const relPath = typeof docOrPath === 'string' ? docOrPath : docOrPath.relPath
  if (connMode.value === 'local') {
    const data = await localApi(`/api/doc?path=${encodeURIComponent(relPath)}`)
    drawerDoc.title = data.meta?.title || relPath
    drawerDoc.path = data.path
    drawerDoc.audio = data.meta?.audio ? `${LOCAL_API}${data.meta.audio}` : ''
    drawerDoc.html = renderMarkdownLite(data.body)
    drawerOpen.value = true
    return
  }

  // 云端模式直接从已解密的内存保险箱读取全文（包括未公开的 draft: true 草稿！）
  const found = [...(docs.value.briefs || []), ...(docs.value.drafts || [])].find(d => d.relPath === relPath)
  if (!found) {
    notify('保险箱中未找到该文档正文')
    return
  }
  drawerDoc.title = found.title || relPath
  drawerDoc.path = found.relPath
  drawerDoc.audio = found.audio || ''
  drawerDoc.html = renderMarkdownLite(found.body || found.description || '')
  drawerOpen.value = true
}

async function toggleBriefMark(b: any) {
  try {
    if (connMode.value === 'local') {
      const res = await localApi('/api/briefs/toggle-mark', { method: 'POST', body: JSON.stringify({ file: b.file }) })
      b.marked = res.marked
      notify(res.marked ? `★ 已将 ${b.file} 标记为永久精选留存` : `已取消 ${b.file} 的精选标记`)
    }
    else {
      const nextMarked = !b.marked
      await ghMutateRepoFile(
        b.relPath,
        (raw) => {
          const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
          if (!m) return raw
          let fm = m[1]
          if (!nextMarked) fm = fm.replace(/^mark:\s*true\s*\r?\n?/m, '')
          else if (/^mark:\s*false\s*$/m.test(fm)) fm = fm.replace(/^mark:\s*false\s*$/m, 'mark: true')
          else fm = `${fm.trimEnd()}\nmark: true`
          return `---\n${fm.trim()}\n---${raw.slice(m[0].length)}`
        },
        `chore(fresh): ${nextMarked ? 'mark' : 'unmark'} ${b.file} via Intel Workbench`,
      )
      b.marked = nextMarked
      notify(`☁️ 已通过 GitHub API 提交更新：${b.file} (${nextMarked ? '★ 永久留存' : '取消精选'})`)
    }
  }
  catch (err: any) {
    notify(err.message, 3800)
  }
}

async function toggleDraftPublish(d: any) {
  try {
    if (connMode.value === 'local') {
      const res = await localApi('/api/drafts/toggle-publish', { method: 'POST', body: JSON.stringify({ relPath: d.relPath }) })
      d.draft = res.draft
      notify(res.draft ? `已将 ${d.file} 撤回为本地草稿` : `🚀 已移除 ${d.file} 的 draft 标记（下次构建或推送即公开上线）`)
    }
    else {
      const nextDraft = !d.draft
      await ghMutateRepoFile(
        d.relPath,
        (raw) => {
          const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
          if (!m) return raw
          let fm = m[1]
          if (!nextDraft) fm = fm.replace(/^draft:\s*true\s*\r?\n?/m, '')
          else if (/^draft:\s*false\s*$/m.test(fm)) fm = fm.replace(/^draft:\s*false\s*$/m, 'draft: true')
          else fm = `${fm.trimEnd()}\ndraft: true`
          return `---\n${fm.trim()}\n---${raw.slice(m[0].length)}`
        },
        `docs(post): ${nextDraft ? 'draft' : 'publish'} ${d.file} via Intel Workbench`,
      )
      d.draft = nextDraft
      notify(nextDraft ? `☁️ 已提交撤回草稿：${d.file}` : `🚀 已提交正式发布：${d.file}，GitHub Pages 正在自动部署上线！`, 4500)
    }
  }
  catch (err: any) {
    notify(err.message, 3800)
  }
}

async function saveProfile() {
  const payload = {
    role: profile.role.trim(),
    interests: profile.interestsText.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    exclude: profile.excludeText.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    fixedKeywords: {
      xhs: profile.xhsKwText.split(/[,，]/).map(s => s.trim()).filter(Boolean),
      bilibili: profile.biliKwText.split(/[,，]/).map(s => s.trim()).filter(Boolean),
    },
  }
  try {
    if (connMode.value === 'local') {
      await localApi('/api/profile', { method: 'POST', body: JSON.stringify(payload) })
      notify('💾 兴趣画像已保存至本机 scripts/fresh-profile.json')
    }
    else {
      await ghMutateRepoFile(
        'scripts/fresh-profile.json',
        (prev) => {
          const cur = JSON.parse(prev || '{}')
          return `${JSON.stringify({ ...cur, ...payload }, null, 2)}\n`
        },
        'chore(intel): update fresh-profile.json via Intel Workbench',
      )
      notify('☁️ 兴趣画像已直接提交至 GitHub 仓库')
    }
  }
  catch (err: any) {
    notify(err.message, 3800)
  }
}

async function triggerPipeline(mode: string) {
  try {
    if (connMode.value === 'local') {
      terminalLog.value = `[${new Date().toLocaleTimeString()}] 请求本机启动流水线 [${mode}]...\n`
      await localApi('/api/pipeline/run', { method: 'POST', body: JSON.stringify({ mode }) })
      notify(`🚀 本机已后台启动 [${mode}] 流水线`)
    }
    else {
      const actionMap: Record<string, string> = { quick: 'sync', rss: 'sync', hub: 'sync', brief: 'brief' }
      const cloudAction = actionMap[mode] || 'sync'
      await ghTriggerRemoteAction(cloudAction)
      terminalLog.value += `[${new Date().toLocaleTimeString()}] ☁️ 已远程触发 GitHub Actions 工作流 [${cloudAction}]！\n请前往 https://github.com/${repoSlug.value}/actions 查看云端执行进度。\n`
      notify(`☁️ 已远程触发 GitHub Actions [${cloudAction}]，跑完将自动重加密并更新线上站点！`, 4800)
    }
  }
  catch (err: any) {
    notify(err.message, 4000)
  }
}

onMounted(async () => {
  // 预取保险箱更新时间（无需密码，仅展示外层时间戳）
  fetch('/data/intel-vault.enc.json', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then((env) => {
      if (env?.packedAt) vaultPackedAt.value = env.packedAt
    })
    .catch(() => {})

  const savedPwd = sessionStorage.getItem(SESSION_KEY)
  if (savedPwd) {
    await unlockVault(savedPwd)
  }
})

onBeforeUnmount(() => {
  eventSource?.close()
})
</script>

<template>
  <div class="iw-root">
    <!-- 1. LOCK SCREEN -->
    <div v-if="!unlocked" class="iw-lock-stage">
      <div class="iw-lock-card">
        <div class="iw-lock-eyebrow">PRIVATE INTEL VAULT · AES-256-GCM</div>
        <h1 class="iw-lock-title">🔐 温铮的情报工作台</h1>
        <p class="iw-lock-desc">
          多源情报流、一手论文原链溯源、小红书私人收藏与未公开技术草稿均已通过
          <code>PBKDF2-SHA256 + AES-256-GCM</code> 端到端加密。口令仅在当前浏览器内存派生密钥。
        </p>

        <form class="iw-lock-form" @submit.prevent="unlockVault()">
          <div class="iw-pwd-wrap">
            <input
              v-model="passwordInput"
              :type="showPwd ? 'text' : 'password'"
              class="iw-input iw-pwd-input"
              placeholder="输入工作台解锁口令..."
              autocomplete="current-password"
              autofocus
            >
            <button type="button" class="iw-eye-btn" @click="showPwd = !showPwd">
              {{ showPwd ? '隐藏' : '显示' }}
            </button>
          </div>
          <button type="submit" class="iw-btn iw-btn-primary iw-unlock-btn" :disabled="unlocking">
            {{ unlocking ? '正在校验并解密保险箱...' : '解锁进入工作台' }}
          </button>
        </form>

        <p v-if="unlockError" class="iw-lock-err">{{ unlockError }}</p>

        <div class="iw-lock-meta">
          <span v-if="vaultPackedAt">最近加密快照：{{ formatTime(vaultPackedAt) }}</span>
          <span>暗门快捷键：<kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> 随时进出</span>
        </div>
      </div>
    </div>

    <!-- 2. UNLOCKED WORKBENCH -->
    <div v-else class="iw-shell">
      <header class="iw-header">
        <div class="iw-header-left">
          <span class="iw-mode-badge" :class="connMode === 'local' ? 'is-local' : 'is-cloud'">
            <span class="iw-dot" />
            {{ connMode === 'local' ? '本机直连满血模式 (127.0.0.1:4399)' : '云端加密保险箱模式 (GitHub API)' }}
          </span>
          <span class="iw-stamp">快照 {{ hub?.date }} · {{ formatTime(hub?.generatedAt) }}</span>
        </div>

        <nav class="iw-tabs">
          <button class="iw-tab" :class="{ active: activeTab === 'stream' }" @click="activeTab = 'stream'">🔥 情报流</button>
          <button class="iw-tab" :class="{ active: activeTab === 'docs' }" @click="activeTab = 'docs'">
            📚 简报与草稿 ({{ (docs.drafts || []).length }})
          </button>
          <button class="iw-tab" :class="{ active: activeTab === 'sources' }" @click="activeTab = 'sources'">📡 信源雷达</button>
          <button class="iw-tab" :class="{ active: activeTab === 'console' }" @click="activeTab = 'console'">⚙️ 画像与任务</button>
        </nav>

        <div class="iw-header-right">
          <span v-if="activeJob" class="iw-running-pill">⚡ {{ activeJob.mode }} 运行中...</span>
          <button class="iw-btn iw-btn-primary iw-btn-sm" :disabled="Boolean(activeJob)" @click="triggerPipeline('quick')">
            ⚡ {{ connMode === 'local' ? '静默快刷' : '云端快刷' }}
          </button>
          <button v-if="connMode === 'cloud'" class="iw-btn iw-btn-sm" @click="showTokenModal = true">
            🔑 {{ githubToken ? '已绑 Token' : '绑云端 Token' }}
          </button>
          <button class="iw-btn iw-btn-sm" title="立即清除会话密钥并锁定" @click="lockVault">🔒 锁定</button>
        </div>
      </header>

      <!-- TAB 1: STREAM -->
      <section v-show="activeTab === 'stream'">
        <div class="iw-kpi-grid">
          <div class="iw-kpi" @click="filterPlatform = 'all'; minScore = 0; showNoise = false; filterClusterId = null">
            <div class="iw-kpi-label">多源汇聚总量</div>
            <div class="iw-kpi-val">{{ hub?.stats?.totalItems || 0 }}</div>
            <div class="iw-kpi-sub">RSS {{ hub?.stats?.byPlatform?.rss || 0 }} · 小红书 {{ hub?.stats?.byPlatform?.xhs || 0 }} · B站 {{ hub?.stats?.byPlatform?.bilibili || 0 }}</div>
          </div>
          <div class="iw-kpi" @click="filterPlatform = 'all'; minScore = 75; showNoise = false; filterClusterId = null">
            <div class="iw-kpi-label">高信号干货 (≥75)</div>
            <div class="iw-kpi-val">{{ hub?.stats?.highSignalCount || 0 }}</div>
            <div class="iw-kpi-sub">紧贴 Agent / 科研 / 架构画像</div>
          </div>
          <div class="iw-kpi" @click="filterPlatform = 'traced'; minScore = 50; showNoise = false; filterClusterId = null">
            <div class="iw-kpi-label">一手原链已就位</div>
            <div class="iw-kpi-val">{{ hub?.stats?.withPrimaryCount || 0 }}</div>
            <div class="iw-kpi-sub">跨源自动溯源 {{ hub?.stats?.tracedItemsCount || 0 }} 条</div>
          </div>
          <div class="iw-kpi" @click="filterPlatform = 'xhs-fav'; minScore = 0; showNoise = false; filterClusterId = null">
            <div class="iw-kpi-label">小红书收藏 / 精选</div>
            <div class="iw-kpi-val">{{ hub?.stats?.byPlatform?.xhsFavorites || 0 }} / {{ starredCount }}</div>
            <div class="iw-kpi-sub">私人收藏夹 + 看板星标</div>
          </div>
          <div class="iw-kpi" @click="showNoise = !showNoise">
            <div class="iw-kpi-label">自动折叠营销/水帖</div>
            <div class="iw-kpi-val">{{ hub?.stats?.noiseFoldedCount || 0 }}</div>
            <div class="iw-kpi-sub">信源健康 {{ hub?.stats?.rssSourcesOk || 0 }}/{{ hub?.stats?.rssSourcesEnabled || 0 }}</div>
          </div>
        </div>

        <!-- Story Clusters -->
        <div v-if="hub?.clusters?.length" class="iw-clusters-section">
          <div class="iw-sec-head">
            <span class="iw-sec-title">⚡ 跨平台共振 & 高信号事件簇</span>
            <button v-if="filterClusterId" class="iw-btn iw-btn-sm" @click="filterClusterId = null">清除事件簇过滤 ✕</button>
          </div>
          <div class="iw-clusters-grid">
            <div
              v-for="c in hub.clusters.slice(0, 8)"
              :key="c.id"
              class="iw-cluster-card"
              :class="{ active: filterClusterId === c.id }"
              @click="filterClusterId = filterClusterId === c.id ? null : c.id"
            >
              <div class="iw-cluster-top">
                <div class="iw-tags-inline">
                  <span v-for="p in c.platforms" :key="p" class="iw-tag">{{ p === 'rss' ? 'RSS/一手' : p === 'xhs' ? '小红书' : 'B站' }}</span>
                </div>
                <span class="iw-tag is-emerald">{{ c.signalScore }} 分 · {{ c.itemCount }} 篇</span>
              </div>
              <div class="iw-cluster-title">{{ c.title }}</div>
              <div class="iw-cluster-desc">{{ c.leadInsight }}</div>
              <div class="iw-cluster-foot">
                <span class="iw-emerald-txt">{{ c.primarySources?.length ? `🔗 ${c.primarySources.length} 个一手原链` : c.domain }}</span>
                <button class="iw-btn iw-btn-sm" @click.stop="addClusterToBasket(c)">📥 整簇入篮</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Filter Box -->
        <div class="iw-filter-box">
          <div class="iw-pill-row">
            <button
              v-for="p in PLATFORMS"
              :key="p.id"
              class="iw-pill"
              :class="{ active: filterPlatform === p.id }"
              @click="filterPlatform = p.id"
            >
              {{ p.label }}
            </button>
          </div>
          <div class="iw-pill-row">
            <button
              v-for="d in DOMAINS"
              :key="d"
              class="iw-pill"
              :class="{ active: filterDomain === d }"
              @click="filterDomain = d"
            >
              {{ d === 'all' ? '全部领域' : d }}
            </button>
          </div>
          <div class="iw-filter-controls">
            <input v-model="searchQuery" type="search" class="iw-input iw-search" placeholder="搜索标题、技术关键词、arXiv 编号、GitHub 仓库或 UP 主...">
            <label class="iw-range-label">
              <span>最低信号分 <strong>{{ minScore }}</strong></span>
              <input v-model.number="minScore" type="range" min="0" max="85" step="2">
            </label>
            <label class="iw-chk-label">
              <input v-model="showNoise" type="checkbox">
              <span>显示已折叠水帖</span>
            </label>
          </div>
        </div>

        <div class="iw-count-bar">
          当前展示 {{ visibleItems.length }} / 共 {{ hub?.items?.length || 0 }} 条情报
        </div>

        <!-- Feed List -->
        <div class="iw-feed-list">
          <article
            v-for="item in visibleItems.slice(0, 120)"
            :key="item.id"
            class="iw-card"
            :class="{ 'is-muted': item.isNoise || item.muted }"
          >
            <div class="iw-score-col">
              <div
                class="iw-score-box"
                :class="item.isNoise ? 'is-noise' : item.signalScore >= 78 ? 'is-high' : item.signalScore >= 60 ? 'is-mid' : 'is-low'"
              >
                {{ item.signalScore }}
              </div>
              <input
                type="checkbox"
                :checked="selectedIds.has(item.id)"
                title="加入精读草稿合成篮"
                @change="toggleSelect(item.id)"
              >
            </div>

            <div class="iw-card-body">
              <div class="iw-meta-row">
                <span class="iw-tag" :class="`is-${item.platform}`">{{ item.platformLabel }}</span>
                <span class="iw-tag is-outline">{{ item.domain }}</span>
                <span v-if="item.isXhsFavorite" class="iw-tag is-fav">❤️ 我的小红书收藏</span>
                <span v-if="item.author && item.author !== item.platformLabel">@{{ item.author }}</span>
                <span v-if="item.metrics?.likes">· 👍 {{ formatNum(item.metrics.likes) }}</span>
                <span v-if="item.metrics?.play">· ▶ {{ formatNum(item.metrics.play) }}</span>
                <span v-if="item.metrics?.favorites">· ⭐ {{ formatNum(item.metrics.favorites) }}</span>
                <span v-if="item.published">· {{ String(item.published).slice(0, 10) }}</span>
                <button v-if="item.draftPath" class="iw-btn iw-btn-sm is-emerald-border" @click="openDoc(item.draftPath)">
                  📝 查看草稿
                </button>
              </div>

              <h3 class="iw-card-title">
                <a :href="item.url" target="_blank" rel="noopener">{{ item.title }}</a>
              </h3>

              <div v-if="item.insight" class="iw-insight">{{ item.insight }}</div>

              <!-- Traced Primary Sources -->
              <div v-if="item.primarySources?.length" class="iw-primary-stack">
                <div v-for="p in item.primarySources" :key="p.url" class="iw-primary-card">
                  <div class="iw-primary-top">
                    <a :href="p.url" target="_blank" rel="noopener" class="iw-primary-link">
                      {{ p.kind === 'arxiv' ? '📄' : p.kind === 'github' ? '📦' : p.kind === 'hn' ? '💬' : '🏛️' }}
                      {{ p.label }}{{ p.title && p.kind === 'arxiv' ? ` · ${p.title}` : '' }}
                    </a>
                    <span v-if="p.kind === 'github' && p.stars != null" class="iw-amber-txt">
                      ★ {{ formatNum(p.stars) || p.stars }} {{ p.language ? `· ${p.language}` : '' }}
                    </span>
                    <a v-if="p.pdfUrl" :href="p.pdfUrl" target="_blank" rel="noopener" class="iw-pdf-link">[PDF]</a>
                  </div>
                  <div v-if="p.abstract || p.description" class="iw-primary-desc">
                    {{ p.abstract || p.description }}
                  </div>
                </div>
              </div>

              <div v-if="expandedBodyIds.has(item.id) && (item.content || item.summary)" class="iw-raw-content">
                {{ item.content || item.summary }}
              </div>

              <div v-if="expandedNoteIds.has(item.id) || item.userNote" class="iw-note-row">
                <input
                  v-model="noteDrafts[item.id]"
                  class="iw-input"
                  placeholder="记一句你的思考或待验证问题..."
                >
                <button class="iw-btn iw-btn-sm" @click="saveNote(item)">保存批注</button>
              </div>

              <div class="iw-actions-row">
                <button class="iw-btn iw-btn-sm" :class="{ 'is-starred': item.starred }" @click="toggleStar(item)">
                  {{ item.starred ? '★ 已精选' : '☆ 精选' }}
                </button>
                <button
                  v-if="item.content || item.summary"
                  class="iw-btn iw-btn-sm"
                  @click="expandedBodyIds.has(item.id) ? expandedBodyIds.delete(item.id) : expandedBodyIds.add(item.id)"
                >
                  {{ expandedBodyIds.has(item.id) ? '收起原文' : `📖 展开${item.content ? '精读正文与热评' : '摘要'}` }}
                </button>
                <button class="iw-btn iw-btn-sm" :disabled="busyAction" @click="traceItem(item)">
                  🔍 {{ connMode === 'local' ? '溯源一手原链' : '检索原链' }}
                </button>
                <button
                  class="iw-btn iw-btn-sm"
                  @click="expandedNoteIds.has(item.id) ? expandedNoteIds.delete(item.id) : expandedNoteIds.add(item.id)"
                >
                  ✏️ 批注
                </button>
                <button class="iw-btn iw-btn-sm" :disabled="busyAction" @click="generateDraftFromIds([item.id])">
                  ✨ 生成精读草稿
                </button>
                <button class="iw-btn iw-btn-sm iw-btn-ghost" @click="toggleMute(item)">
                  {{ item.muted ? '恢复' : '✕ 折叠' }}
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- TAB 2: DOCS & UNPUBLISHED DRAFTS -->
      <section v-show="activeTab === 'docs'" class="iw-two-col">
        <div>
          <div class="iw-sec-head">
            <span class="iw-sec-title">📰 新鲜事日报与周报（支持远程打标永久留存）</span>
            <button class="iw-btn iw-btn-sm" @click="triggerPipeline('brief')">✨ 生成今日日报</button>
          </div>
          <div v-for="b in docs.briefs" :key="b.relPath" class="iw-doc-card">
            <div class="iw-doc-top">
              <strong>{{ b.title }}</strong>
              <span class="iw-tag is-emerald">{{ b.type === 'weekly' ? '周报' : `日报${b.itemCount ? ` · ${b.itemCount}条` : ''}` }}</span>
            </div>
            <p v-if="b.description" class="iw-doc-desc">{{ b.description }}</p>
            <audio v-if="b.audio" controls preload="none" :src="connMode === 'local' ? `${LOCAL_API}${b.audio}` : b.audio" class="iw-audio" />
            <div class="iw-actions-row">
              <button class="iw-btn iw-btn-sm iw-btn-primary" @click="openDoc(b)">📖 阅读全文</button>
              <button v-if="b.type === 'daily'" class="iw-btn iw-btn-sm" :class="{ 'is-starred': b.marked }" @click="toggleBriefMark(b)">
                {{ b.marked ? '★ 精选永久留存 (mark: true)' : '☆ 设为永久留存' }}
              </button>
            </div>
          </div>
        </div>

        <div>
          <div class="iw-sec-head">
            <span class="iw-sec-title">🧪 私密未公开草稿箱（含技术长文草稿 & 科研精读）</span>
          </div>
          <div v-for="d in docs.drafts" :key="d.relPath" class="iw-doc-card">
            <div class="iw-doc-top">
              <strong>{{ d.title }}</strong>
              <span class="iw-tag" :class="d.draft ? 'is-amber' : 'is-emerald'">
                {{ d.draft ? '私密草稿 draft: true' : '已转正公开' }}
              </span>
            </div>
            <div class="iw-doc-path">
              {{ d.relPath }} {{ d.wordCount ? `· 约 ${d.wordCount} 字` : '' }} · {{ formatTime(d.updatedAt) }}
            </div>
            <p v-if="d.description" class="iw-doc-desc">{{ d.description }}</p>
            <div class="iw-actions-row">
              <button class="iw-btn iw-btn-sm iw-btn-primary" @click="openDoc(d)">📖 在线审阅全文</button>
              <button class="iw-btn iw-btn-sm" @click="toggleDraftPublish(d)">
                {{ d.draft ? '🚀 去掉 draft 正式发布' : '↩ 撤回为私密草稿' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- TAB 3: SOURCES -->
      <section v-show="activeTab === 'sources'">
        <div v-if="hub?.plan" class="iw-doc-card" style="margin-bottom: 14px">
          <strong>🧭 今日 AI 搜索词规划（{{ hub.plan.date }}）</strong>
          <p class="iw-doc-desc">{{ hub.plan.reasoning }}</p>
          <div class="iw-pill-row" style="margin-bottom:6px">
            <span style="font-size:12px">小红书：</span>
            <span v-for="k in hub.plan.xhsKeywords" :key="k" class="iw-tag is-xhs">{{ k }}</span>
          </div>
          <div class="iw-pill-row">
            <span style="font-size:12px">B站：</span>
            <span v-for="k in hub.plan.bilibiliKeywords" :key="k" class="iw-tag is-bilibili">{{ k }}</span>
          </div>
        </div>

        <div class="iw-sources-grid">
          <div
            v-for="s in hub?.sourceHealth?.rss || []"
            :key="s.id"
            class="iw-src-item"
            :class="{ 'is-disabled': !s.enabled }"
          >
            <div class="iw-doc-top">
              <span>
                <span class="iw-status-dot" :class="!s.enabled ? 'off' : s.status" />
                <strong>{{ s.name }}</strong>
              </span>
              <span class="iw-tag">{{ s.tag }}</span>
            </div>
            <div class="iw-src-sub">
              <template v-if="!s.enabled">已停用：{{ s.note }}</template>
              <template v-else-if="s.status === 'ok'">近 48h 新增 <strong>{{ s.recent48hCount }}</strong> 条 / 源内 {{ s.totalItems }} 条</template>
              <template v-else>{{ s.error || s.status }}</template>
            </div>
          </div>
        </div>
      </section>

      <!-- TAB 4: CONSOLE -->
      <section v-show="activeTab === 'console'" class="iw-two-col">
        <div class="iw-doc-card">
          <div class="iw-sec-title" style="margin-bottom: 12px">🎯 兴趣画像与降噪配置（fresh-profile.json）</div>
          <label class="iw-field-label">角色定位</label>
          <input v-model="profile.role" class="iw-input" style="margin-bottom: 10px">
          <label class="iw-field-label">核心关注方向（每行一条）</label>
          <textarea v-model="profile.interestsText" class="iw-textarea" />
          <label class="iw-field-label">折叠排除规则（每行一条）</label>
          <textarea v-model="profile.excludeText" class="iw-textarea" />
          <label class="iw-field-label">小红书固定词（逗号分隔）</label>
          <input v-model="profile.xhsKwText" class="iw-input" style="margin-bottom: 10px">
          <label class="iw-field-label">B站固定词（逗号分隔）</label>
          <input v-model="profile.biliKwText" class="iw-input" style="margin-bottom: 12px">
          <button class="iw-btn iw-btn-primary" @click="saveProfile">
            💾 {{ connMode === 'local' ? '保存至本机配置' : '提交至 GitHub 仓库' }}
          </button>
        </div>

        <div>
          <div class="iw-doc-card">
            <div class="iw-sec-title" style="margin-bottom: 10px">
              🚀 {{ connMode === 'local' ? '本机流水线控制台' : 'GitHub Actions 云端遥控台' }}
            </div>
            <div class="iw-actions-row" style="margin-bottom: 12px">
              <button class="iw-btn iw-btn-primary" @click="triggerPipeline('quick')">⚡ 快刷情报 + 原链溯源</button>
              <button class="iw-btn" @click="triggerPipeline('brief')">📰 生成今日日报</button>
              <button v-if="connMode === 'local'" class="iw-btn" @click="triggerPipeline('social')">📱 本机社媒浏览器精读</button>
              <a
                v-if="connMode === 'cloud'"
                :href="`https://github.com/${repoSlug}/actions`"
                target="_blank"
                rel="noopener"
                class="iw-btn"
              >
                ↗ 查看 GitHub Actions 运行队列
              </a>
            </div>
            <pre class="iw-terminal">{{ terminalLog }}</pre>
          </div>
        </div>
      </section>

      <!-- Floating Synthesis Dock -->
      <div v-if="selectedIds.size > 0" class="iw-basket-dock">
        <strong class="iw-basket-badge">🧪 已选 {{ selectedIds.size }} 条线索</strong>
        <input
          v-model="basketAngle"
          class="iw-input"
          placeholder="可选：输入你想重点拆解或对比的问题角度..."
        >
        <button
          class="iw-btn iw-btn-primary"
          :disabled="busyAction"
          @click="generateDraftFromIds([...selectedIds], basketAngle)"
        >
          ✨ {{ connMode === 'local' ? '本机生成精读草稿' : '云端 Action 生成草稿' }}
        </button>
        <button class="iw-btn iw-btn-sm iw-btn-ghost" @click="selectedIds.clear()">清空</button>
      </div>
    </div>

    <!-- GitHub Token Modal -->
    <div v-if="showTokenModal" class="iw-modal-backdrop" @click.self="showTokenModal = false">
      <div class="iw-modal">
        <h3 style="margin-top:0">🔑 绑定单仓 GitHub Fine-grained Token</h3>
        <p style="font-size:12.5px;color:var(--va-c-text-light);line-height:1.6">
          在外地云端模式下，绑定一枚仅勾选 <code>Alive0103.github.io</code> 仓库
          <strong>Contents (Read & Write)</strong> 与 <strong>Actions (Read & Write)</strong> 权限的 Token，
          即可在手机或任意电脑上直接远程发布草稿、打标日报精选、改画像并遥控云端抓取。
          Token 将用你的解锁口令通过 <code>AES-256-GCM</code> 加密保存在本地（也可直接配在打包机的 <code>.env</code> <code>INTEL_GITHUB_TOKEN</code> 中免手动绑定）。
        </p>
        <input v-model="tokenInput" type="password" class="iw-input" placeholder="粘贴 github_pat_..." style="margin: 10px 0 14px">
        <div class="iw-actions-row" style="justify-content:flex-end">
          <button class="iw-btn" @click="showTokenModal = false">取消</button>
          <button class="iw-btn iw-btn-primary" @click="saveGithubToken">加密保存</button>
        </div>
      </div>
    </div>

    <!-- Slide-over Markdown Reader Drawer -->
    <div v-if="drawerOpen" class="iw-drawer-backdrop" @click.self="drawerOpen = false">
      <aside class="iw-drawer">
        <div class="iw-drawer-head">
          <div>
            <div style="font-weight:700;font-size:15.5px">{{ drawerDoc.title }}</div>
            <div style="font-size:12px;opacity:0.65">{{ drawerDoc.path }}</div>
          </div>
          <button class="iw-btn iw-btn-sm" @click="drawerOpen = false">关闭 ✕</button>
        </div>
        <div class="iw-drawer-body">
          <audio v-if="drawerDoc.audio" controls :src="drawerDoc.audio" class="iw-audio" style="margin-bottom:14px" />
          <div class="iw-md-content" v-html="drawerDoc.html" />
        </div>
      </aside>
    </div>

    <div v-if="toastMsg" class="iw-toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped lang="scss">
.iw-root {
  --iw-accent: var(--va-c-primary, #6b5ce7);
  --iw-bg-card: var(--va-c-bg-soft, rgba(128, 128, 145, 0.08));
  --iw-border: var(--va-c-divider, rgba(128, 128, 145, 0.2));
  --iw-emerald: #10b981;
  --iw-amber: #f59e0b;
  --iw-rose: #f43f5e;
  --iw-sky: #0ea5e9;
  color: var(--va-c-text);
  font-size: 14px;
  line-height: 1.6;
}

.iw-lock-stage {
  display: flex;
  justify-content: center;
  padding: 3.5rem 1rem;
}
.iw-lock-card {
  width: 100%;
  max-width: 460px;
  padding: 2rem 1.85rem;
  border-radius: 1.15rem;
  border: 1px solid var(--iw-border);
  background: var(--va-c-bg-alt, var(--iw-bg-card));
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.12);
  text-align: center;
}
.iw-lock-eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--iw-accent);
}
.iw-lock-title {
  margin: 0.5rem 0 0.65rem;
  font-size: 1.55rem;
  font-weight: 800;
}
.iw-lock-desc {
  font-size: 13px;
  color: var(--va-c-text-light);
  margin-bottom: 1.35rem;
}
.iw-lock-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.iw-pwd-wrap {
  position: relative;
  display: flex;
}
.iw-pwd-input {
  padding-right: 58px !important;
}
.iw-eye-btn {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: transparent;
  font-size: 12px;
  color: var(--va-c-text-light);
  cursor: pointer;
}
.iw-unlock-btn {
  justify-content: center;
  padding: 10px 16px !important;
  font-weight: 600;
}
.iw-lock-err {
  margin: 10px 0 0;
  color: var(--iw-rose);
  font-size: 12.5px;
  font-weight: 600;
}
.iw-lock-meta {
  margin-top: 1.3rem;
  padding-top: 0.9rem;
  border-top: 1px dashed var(--iw-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--va-c-text-light);
}

.iw-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 16px;
  border: 1px solid var(--iw-border);
  border-radius: 12px;
  background: var(--iw-bg-card);
}
.iw-header-left, .iw-header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.iw-mode-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  &.is-local { background: rgba(16, 185, 129, 0.14); color: var(--iw-emerald); }
  &.is-cloud { background: rgba(14, 165, 233, 0.14); color: var(--iw-sky); }
}
.iw-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.iw-stamp {
  font-size: 12px;
  opacity: 0.65;
}

.iw-tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  border: 1px solid var(--iw-border);
}
.iw-tab {
  border: none;
  background: transparent;
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12.8px;
  font-weight: 550;
  cursor: pointer;
  color: var(--va-c-text-light);
  &.active {
    background: var(--iw-accent);
    color: #fff;
  }
}

.iw-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--iw-border);
  background: var(--va-c-bg, transparent);
  color: var(--va-c-text);
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s;
  &:hover:not(:disabled) { border-color: var(--iw-accent); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}
.iw-btn-primary {
  background: var(--iw-accent);
  border-color: var(--iw-accent);
  color: #fff;
}
.iw-btn-sm { padding: 3.5px 9px; font-size: 12px; border-radius: 6px; }
.iw-btn-ghost { border-color: transparent; opacity: 0.72; }
.is-starred { color: var(--iw-amber); border-color: var(--iw-amber); font-weight: 600; }
.is-emerald-border { color: var(--iw-emerald); border-color: var(--iw-emerald); }

.iw-input, .iw-textarea {
  width: 100%;
  padding: 7px 11px;
  border-radius: 8px;
  border: 1px solid var(--iw-border);
  background: var(--va-c-bg, transparent);
  color: var(--va-c-text);
  outline: none;
  &:focus { border-color: var(--iw-accent); }
}
.iw-textarea { min-height: 78px; margin-bottom: 10px; resize: vertical; }

.iw-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 11px;
  margin-bottom: 16px;
}
.iw-kpi {
  padding: 13px 15px;
  border-radius: 11px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  cursor: pointer;
  transition: border-color 0.15s;
  &:hover { border-color: var(--iw-accent); }
}
.iw-kpi-label { font-size: 12px; opacity: 0.72; }
.iw-kpi-val { font-size: 22px; font-weight: 750; margin: 2px 0; }
.iw-kpi-sub { font-size: 11.5px; opacity: 0.58; }

.iw-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 9px;
}
.iw-sec-title { font-weight: 680; font-size: 13.8px; }

.iw-clusters-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
.iw-cluster-card {
  padding: 12px 14px;
  border-radius: 11px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  &.active, &:hover { border-color: var(--iw-accent); }
}
.iw-cluster-top, .iw-cluster-foot, .iw-doc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.iw-cluster-title { font-weight: 660; font-size: 13.6px; }
.iw-cluster-desc {
  font-size: 12px;
  opacity: 0.75;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.iw-filter-box {
  padding: 12px 14px;
  border-radius: 11px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.iw-pill-row, .iw-tags-inline, .iw-actions-row, .iw-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.iw-pill {
  border: 1px solid var(--iw-border);
  background: transparent;
  padding: 3.5px 10px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
  &.active {
    border-color: var(--iw-accent);
    color: var(--iw-accent);
    font-weight: 650;
  }
}
.iw-filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.iw-search { flex: 1; min-width: 210px; }
.iw-range-label, .iw-chk-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}
.iw-count-bar { font-size: 12px; opacity: 0.65; margin-bottom: 8px; }

.iw-feed-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.iw-card {
  display: flex;
  gap: 13px;
  padding: 13px 15px;
  border-radius: 11px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  &.is-muted { opacity: 0.55; }
}
.iw-score-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-width: 44px;
}
.iw-score-box {
  width: 40px;
  height: 34px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-weight: 750;
  font-size: 13px;
  &.is-high { background: rgba(16, 185, 129, 0.16); color: var(--iw-emerald); }
  &.is-mid { background: rgba(107, 92, 231, 0.16); color: var(--iw-accent); }
  &.is-low { background: rgba(245, 158, 11, 0.16); color: var(--iw-amber); }
  &.is-noise { opacity: 0.5; }
}
.iw-card-body { flex: 1; min-width: 0; }
.iw-meta-row { font-size: 12px; opacity: 0.85; margin-bottom: 4px; }
.iw-tag {
  padding: 1.5px 7px;
  border-radius: 5px;
  font-size: 11.5px;
  background: rgba(128, 128, 145, 0.14);
  &.is-xhs { background: rgba(244, 63, 94, 0.15); color: var(--iw-rose); }
  &.is-bilibili { background: rgba(14, 165, 233, 0.15); color: var(--iw-sky); }
  &.is-rss, &.is-emerald { background: rgba(16, 185, 129, 0.15); color: var(--iw-emerald); }
  &.is-amber { background: rgba(245, 158, 11, 0.16); color: var(--iw-amber); }
  &.is-fav { background: rgba(244, 63, 94, 0.2); color: var(--iw-rose); font-weight: 650; }
  &.is-outline { border: 1px solid var(--iw-border); background: transparent; }
}
.iw-card-title {
  margin: 2px 0 6px;
  font-size: 15px;
  font-weight: 660;
  line-height: 1.42;
  a:hover { color: var(--iw-accent); text-decoration: underline; }
}
.iw-insight {
  font-size: 13px;
  padding: 6px 10px;
  border-left: 3px solid var(--iw-accent);
  background: rgba(128, 128, 145, 0.08);
  border-radius: 0 7px 7px 0;
  margin-bottom: 8px;
}
.iw-primary-stack { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
.iw-primary-card {
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid rgba(16, 185, 129, 0.32);
  background: rgba(16, 185, 129, 0.07);
  font-size: 12.3px;
}
.iw-primary-top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.iw-primary-link { font-weight: 650; color: var(--iw-emerald); }
.iw-primary-desc { font-size: 12px; opacity: 0.78; margin-top: 3px; }
.iw-emerald-txt { font-size: 11.5px; color: var(--iw-emerald); }
.iw-amber-txt { font-size: 11.5px; color: var(--iw-amber); font-weight: 650; }
.iw-pdf-link { font-size: 11.5px; color: var(--iw-accent); font-weight: 600; }

.iw-raw-content {
  margin: 7px 0;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid var(--iw-border);
  font-size: 12.5px;
  white-space: pre-wrap;
  max-height: 260px;
  overflow-y: auto;
}
.iw-note-row { display: flex; gap: 7px; margin: 7px 0; }

.iw-two-col {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 16px;
}
.iw-doc-card {
  padding: 13px 15px;
  border-radius: 11px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  margin-bottom: 10px;
}
.iw-doc-path { font-size: 11.5px; opacity: 0.6; margin: 3px 0 6px; }
.iw-doc-desc { font-size: 12.5px; opacity: 0.8; margin: 6px 0 9px; }
.iw-audio { width: 100%; height: 34px; margin: 4px 0 8px; }

.iw-sources-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(255px, 1fr));
  gap: 9px;
}
.iw-src-item {
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--iw-border);
  background: var(--iw-bg-card);
  font-size: 12.5px;
  &.is-disabled { opacity: 0.52; }
}
.iw-src-sub { font-size: 11.5px; opacity: 0.75; margin-top: 5px; }
.iw-status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 5px;
  background: var(--iw-amber);
  &.ok { background: var(--iw-emerald); }
  &.error { background: var(--iw-rose); }
  &.off { background: #888; }
}

.iw-field-label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; opacity: 0.8; }
.iw-terminal {
  background: #0b0e14;
  color: #cbd5e1;
  padding: 12px;
  border-radius: 9px;
  height: 290px;
  overflow-y: auto;
  font-size: 12px;
  white-space: pre-wrap;
}

.iw-basket-dock {
  position: fixed;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 60;
  width: min(840px, calc(100vw - 28px));
  padding: 10px 14px;
  border-radius: 13px;
  border: 1px solid var(--iw-accent);
  background: var(--va-c-bg);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.25);
  display: flex;
  align-items: center;
  gap: 10px;
}
.iw-basket-badge { white-space: nowrap; color: var(--iw-accent); }

.iw-modal-backdrop, .iw-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.iw-modal {
  width: min(480px, 92vw);
  padding: 20px;
  border-radius: 12px;
  background: var(--va-c-bg);
  border: 1px solid var(--iw-border);
}
.iw-drawer-backdrop { justify-content: flex-end; }
.iw-drawer {
  width: min(800px, 94vw);
  height: 100%;
  background: var(--va-c-bg);
  border-left: 1px solid var(--iw-border);
  display: flex;
  flex-direction: column;
}
.iw-drawer-head {
  padding: 14px 20px;
  border-bottom: 1px solid var(--iw-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.iw-drawer-body {
  padding: 20px 24px 48px;
  overflow-y: auto;
  flex: 1;
}
.iw-md-content :deep(h2) {
  font-size: 1.18rem;
  margin-top: 1.3em;
  padding-bottom: 5px;
  border-bottom: 1px solid var(--iw-border);
}
.iw-md-content :deep(pre) {
  padding: 11px;
  border-radius: 8px;
  background: var(--iw-bg-card);
  overflow-x: auto;
  font-size: 12.2px;
}
.iw-md-content :deep(blockquote) {
  margin: 10px 0;
  padding: 8px 13px;
  border-left: 3px solid var(--iw-accent);
  background: var(--iw-bg-card);
}
.iw-md-content :deep(a) { color: var(--iw-accent); text-decoration: underline; }

.iw-toast {
  position: fixed;
  top: 72px;
  right: 22px;
  z-index: 130;
  padding: 9px 14px;
  border-radius: 9px;
  border: 1px solid var(--iw-accent);
  background: var(--va-c-bg);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.2);
  font-size: 12.8px;
}
.iw-running-pill {
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: var(--iw-amber);
  font-size: 12px;
  font-weight: 600;
}
</style>
