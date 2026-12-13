<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  loadKnowledgeGraph,
  normalizeArticlePath,
  resolveLiveRoutePath,
} from '../composables/useKnowledgeGraph'
import type {
  GraphArticle,
  GraphCluster,
  GraphConcept,
  GraphEdge,
  GraphTrail,
  KnowledgeGraphData,
} from '../composables/useKnowledgeGraph'

type SimNode = (GraphArticle | GraphConcept) & {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  fx: number | null
  fy: number | null
}

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const loadError = ref(false)
const graphData = ref<KnowledgeGraphData | null>(null)
const isDark = ref(false)

// Controls & Filters
const searchQuery = ref('')
const searchFocused = ref(false)
const activeCluster = ref<string>('ALL')
const showConcepts = ref(true)
const includeDrafts = ref(true)
const activeTrailId = ref<string | null>(null)
const physicsRunning = ref(true)

// Selection & Hover state
const selectedId = ref<string | null>(null)
const hoveredNodeId = ref<string | null>(null)
const hoveredEdgeId = ref<string | null>(null)
const hoverScreen = ref({ x: 0, y: 0 })

// Canvas & Camera state
const stageEl = ref<HTMLElement>()
const canvasEl = ref<HTMLCanvasElement>()
const viewport = ref({ width: 960, height: 620 })
const camera = ref({ x: 0, y: 0, zoom: 1 })
let targetCamera: { x: number, y: number, zoom: number } | null = null

// Physics state (non-reactive arrays for 60fps canvas loop)
let simNodes: SimNode[] = []
let simNodeMap = new Map<string, SimNode>()
let visibleNodeIds = new Set<string>()
let visibleEdges: GraphEdge[] = []
let alpha = 1
let rafId = 0
let resizeObserver: ResizeObserver | undefined
let darkObserver: MutationObserver | undefined

// Pointer / gesture tracking
const pointers = new Map<number, { x: number, y: number }>()
let draggedNode: SimNode | null = null
let panStart: { x: number, y: number, camX: number, camY: number } | null = null
let pinchStartDist = 0
let pinchStartZoom = 1
let pointerMoved = false
let pointerDownPos = { x: 0, y: 0 }

// Decorative subtle background stars
const bgStars = Array.from({ length: 70 }, (_, i) => ({
  x: ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1,
  y: ((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1,
  r: 0.7 + (i % 3) * 0.45,
  phase: i * 0.65,
}))

const clusterMap = computed(() => {
  const m = new Map<string, GraphCluster>()
  for (const c of graphData.value?.clusters || [])
    m.set(c.id, c)
  return m
})

const activeTrail = computed<GraphTrail | null>(() => {
  if (!activeTrailId.value || !graphData.value)
    return null
  return graphData.value.trails.find(t => t.id === activeTrailId.value) || null
})

const selectedNode = computed<SimNode | null>(() => {
  if (!selectedId.value)
    return null
  return simNodeMap.get(selectedId.value) || null
})

const hoveredEdge = computed<GraphEdge | null>(() => {
  if (!hoveredEdgeId.value || !graphData.value)
    return null
  return graphData.value.edges.find(e => e.id === hoveredEdgeId.value) || null
})

const hoveredNode = computed<SimNode | null>(() => {
  if (!hoveredNodeId.value)
    return null
  return simNodeMap.get(hoveredNodeId.value) || null
})

// Neighbor detail list for the side drawer
const selectedConnections = computed(() => {
  const node = selectedNode.value
  const data = graphData.value
  if (!node || !data)
    return { concepts: [] as { node: GraphConcept, reason: string }[], articles: [] as { node: GraphArticle, reason: string, relationLabel: string }[] }

  const conceptItems: { node: GraphConcept, reason: string }[] = []
  const articleItems: { node: GraphArticle, reason: string, relationLabel: string }[] = []

  for (const edge of data.edges) {
    if (edge.source !== node.id && edge.target !== node.id)
      continue
    const peerId = edge.source === node.id ? edge.target : edge.source
    const peer = simNodeMap.get(peerId)
    if (!peer)
      continue
    if (!includeDrafts.value && peer.type === 'article' && peer.draft)
      continue

    if (peer.type === 'concept') {
      conceptItems.push({ node: peer, reason: edge.reason })
    }
    else {
      articleItems.push({
        node: peer,
        reason: edge.reason,
        relationLabel: edge.relationLabel,
      })
    }
  }

  articleItems.sort((a, b) => Number(a.node.draft) - Number(b.node.draft))
  return { concepts: conceptItems, articles: articleItems }
})

const selectedNodeLivePath = computed(() => {
  const node = selectedNode.value
  if (!node || node.type !== 'article')
    return null
  return resolveLiveRoutePath(router, node.path, node.draft)
})

const selectedNodeTrails = computed(() => {
  const node = selectedNode.value
  if (!node || node.type !== 'article' || !graphData.value)
    return []
  return graphData.value.trails.filter(t => t.stops.includes(node.id))
})

// Instant search results dropdown
const searchResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q || !graphData.value)
    return []
  const hits: { id: string, title: string, type: 'article' | 'concept', cluster: string, badge: string, draft?: boolean }[] = []

  for (const c of graphData.value.concepts) {
    if (c.title.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q) || c.keywords.some(k => k.toLowerCase().includes(q))) {
      hits.push({ id: c.id, title: c.title, type: 'concept', cluster: c.cluster, badge: '概念母题' })
    }
  }
  for (const a of graphData.value.articles) {
    if (!includeDrafts.value && a.draft)
      continue
    const inText = a.title.toLowerCase().includes(q)
      || a.summary.toLowerCase().includes(q)
      || a.tags.some(t => t.toLowerCase().includes(q))
      || a.headings.some(h => h.toLowerCase().includes(q))
    if (inText) {
      hits.push({
        id: a.id,
        title: a.title,
        type: 'article',
        cluster: a.cluster,
        badge: a.sectionLabel,
        draft: a.draft,
      })
    }
  }
  return hits.slice(0, 12)
})

// Cluster counts
const clusterCounts = computed(() => {
  const counts: Record<string, number> = { ALL: 0 }
  if (!graphData.value)
    return counts
  for (const c of graphData.value.clusters)
    counts[c.id] = 0
  for (const a of graphData.value.articles) {
    if (!includeDrafts.value && a.draft)
      continue
    counts.ALL++
    counts[a.cluster] = (counts[a.cluster] || 0) + 1
  }
  if (showConcepts.value) {
    for (const c of graphData.value.concepts) {
      counts.ALL++
      counts[c.cluster] = (counts[c.cluster] || 0) + 1
    }
  }
  return counts
})

function clusterColor(clusterId: string) {
  const c = clusterMap.value.get(clusterId)
  if (!c)
    return isDark.value ? '#a78bfa' : '#7c6ae6'
  return isDark.value ? c.darkColor : c.color
}

function peerLivePath(art: GraphArticle) {
  return resolveLiveRoutePath(router, art.path, art.draft)
}

function initSimulation(data: KnowledgeGraphData) {
  const cMap = new Map(data.clusters.map(c => [c.id, c]))
  const clusterIndex = new Map<string, number>()

  simNodes = []
  simNodeMap = new Map()

  const allRawNodes: (GraphArticle | GraphConcept)[] = [...data.concepts, ...data.articles]
  for (const raw of allRawNodes) {
    const idx = clusterIndex.get(raw.cluster) || 0
    clusterIndex.set(raw.cluster, idx + 1)

    const anchor = cMap.get(raw.cluster)?.anchor || { x: 0, y: 0 }
    // Deterministic golden-angle placement around cluster anchor
    const angle = idx * 2.399963
    const dist = raw.type === 'concept' ? 28 + (idx % 4) * 26 : 55 + Math.sqrt(idx + 1) * 42

    const degree = raw.type === 'article' ? raw.degree : 6
    const radius = raw.type === 'concept'
      ? 11.5
      : Math.min(13.5, Math.max(6.2, 5.5 + Math.sqrt(Math.max(1, raw.wordCount)) * 0.065 + degree * 0.22))

    const simNode: SimNode = {
      ...raw,
      x: anchor.x + Math.cos(angle) * dist,
      y: anchor.y + Math.sin(angle) * dist,
      vx: 0,
      vy: 0,
      radius,
      fx: null,
      fy: null,
    }
    simNodes.push(simNode)
    simNodeMap.set(simNode.id, simNode)
  }

  rebuildVisibility()
  fitView(false)
}

function rebuildVisibility() {
  if (!graphData.value)
    return
  const nextVisible = new Set<string>()
  const trailSet = activeTrail.value ? new Set(activeTrail.value.stops) : null

  for (const n of simNodes) {
    if (n.type === 'concept' && !showConcepts.value)
      continue
    if (n.type === 'article' && !includeDrafts.value && n.draft)
      continue
    if (activeCluster.value !== 'ALL' && n.cluster !== activeCluster.value) {
      // Keep trail stops visible even if cluster filter changes, or keep only cluster when no trail
      if (!trailSet?.has(n.id))
        continue
    }
    nextVisible.add(n.id)
  }

  visibleNodeIds = nextVisible
  visibleEdges = graphData.value.edges.filter(
    e => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target),
  )
  alpha = Math.max(alpha, 0.55)
}

function stepPhysics() {
  if (!physicsRunning.value && !draggedNode)
    return
  if (alpha < 0.008 && !draggedNode)
    return

  const active = simNodes.filter(n => visibleNodeIds.has(n.id))
  const len = active.length
  const cMap = clusterMap.value

  // 1. Repulsion (O(N^2) for N<=90 is < 0.2ms per frame)
  for (let i = 0; i < len; i++) {
    const a = active[i]
    for (let j = i + 1; j < len; j++) {
      const b = active[j]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let distSq = dx * dx + dy * dy
      if (distSq < 1) {
        dx = (i % 2 ? 1 : -1) * 0.7
        dy = (j % 2 ? 1 : -1) * 0.7
        distSq = 1
      }
      const dist = Math.sqrt(distSq)
      const bothConcept = a.type === 'concept' && b.type === 'concept'
      const repulse = bothConcept ? 4200 : (a.type === 'concept' || b.type === 'concept' ? 2800 : 2100)
      const force = (repulse * alpha) / Math.max(distSq, 160)
      const fx = (dx / dist) * force
      const fy = (dy / dist) * force
      a.vx -= fx
      a.vy -= fy
      b.vx += fx
      b.vy += fy

      // Collision prevention
      const minGap = a.radius + b.radius + 22
      if (dist < minGap) {
        const push = ((minGap - dist) / dist) * 0.38
        a.vx -= dx * push
        a.vy -= dy * push
        b.vx += dx * push
        b.vy += dy * push
      }
    }
  }

  // 2. Edge springs
  for (const edge of visibleEdges) {
    const a = simNodeMap.get(edge.source)
    const b = simNodeMap.get(edge.target)
    if (!a || !b)
      continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const dist = Math.sqrt(dx * dx + dy * dy) || 1
    const sameCluster = a.cluster === b.cluster
    const targetDist = edge.kind === 'article-concept'
      ? (sameCluster ? 115 : 170)
      : (sameCluster ? 108 : 188)
    const strength = edge.kind === 'article-article' ? 0.042 : 0.03
    const k = ((dist - targetDist) / dist) * strength * alpha
    a.vx += dx * k
    a.vy += dy * k
    b.vx -= dx * k
    b.vy -= dy * k
  }

  // 3. Cluster gravity & centering
  for (const n of active) {
    const anchor = cMap.get(n.cluster)?.anchor || { x: 0, y: 0 }
    const pull = activeCluster.value === 'ALL' ? 0.022 : 0.008
    const targetX = activeCluster.value === 'ALL' ? anchor.x : 0
    const targetY = activeCluster.value === 'ALL' ? anchor.y : 0
    n.vx += (targetX - n.x) * pull * alpha
    n.vy += (targetY - n.y) * pull * alpha

    if (n.fx !== null && n.fy !== null) {
      n.x = n.fx
      n.y = n.fy
      n.vx = 0
      n.vy = 0
    }
    else {
      n.vx *= 0.84
      n.vy *= 0.84
      n.x += n.vx
      n.y += n.vy
    }
  }

  alpha *= 0.99
}

function worldToScreen(wx: number, wy: number) {
  const { width, height } = viewport.value
  return {
    x: (wx - camera.value.x) * camera.value.zoom + width / 2,
    y: (wy - camera.value.y) * camera.value.zoom + height / 2,
  }
}

function screenToWorld(sx: number, sy: number) {
  const { width, height } = viewport.value
  return {
    x: (sx - width / 2) / camera.value.zoom + camera.value.x,
    y: (sy - height / 2) / camera.value.zoom + camera.value.y,
  }
}

function edgeControlPoint(a: SimNode, b: SimNode) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const dx = b.x - a.x
  const dy = b.y - a.y
  const bend = 0.08
  return {
    cx: mx - dy * bend,
    cy: my + dx * bend,
  }
}

function renderScene(timeMs: number) {
  const canvas = canvasEl.value
  if (!canvas)
    return
  const ctx = canvas.getContext('2d')
  if (!ctx)
    return

  const { width, height } = viewport.value
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
  }

  // Smooth camera animation
  if (targetCamera) {
    camera.value.x += (targetCamera.x - camera.value.x) * 0.14
    camera.value.y += (targetCamera.y - camera.value.y) * 0.14
    camera.value.zoom += (targetCamera.zoom - camera.value.zoom) * 0.14
    if (
      Math.abs(targetCamera.x - camera.value.x) < 0.4
      && Math.abs(targetCamera.y - camera.value.y) < 0.4
      && Math.abs(targetCamera.zoom - camera.value.zoom) < 0.004
    ) {
      camera.value = { ...targetCamera }
      targetCamera = null
    }
  }

  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.clearRect(0, 0, width, height)

  const dark = isDark.value

  // 1. Background starfield / dot matrix
  if (dark) {
    for (const s of bgStars) {
      const twinkle = 0.25 + 0.35 * Math.sin(timeMs * 0.0014 + s.phase)
      ctx.fillStyle = `rgba(226, 232, 240, ${twinkle.toFixed(2)})`
      ctx.beginPath()
      ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  else {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.14)'
    const spacing = 28
    const ox = ((-camera.value.x * camera.value.zoom * 0.2) % spacing + spacing) % spacing
    const oy = ((-camera.value.y * camera.value.zoom * 0.2) % spacing + spacing) % spacing
    for (let x = ox; x < width; x += spacing) {
      for (let y = oy; y < height; y += spacing) {
        ctx.fillRect(x, y, 1.2, 1.2)
      }
    }
  }

  // Active focus set
  const focusId = hoveredNodeId.value || selectedId.value
  const oneHopNodes = new Set<string>()
  const oneHopEdges = new Set<string>()
  if (focusId) {
    oneHopNodes.add(focusId)
    for (const e of visibleEdges) {
      if (e.source === focusId || e.target === focusId) {
        oneHopEdges.add(e.id)
        oneHopNodes.add(e.source)
        oneHopNodes.add(e.target)
      }
    }
  }

  const trail = activeTrail.value
  const trailSet = trail ? new Set(trail.stops) : null
  const trailEdgePairs = new Set<string>()
  if (trail) {
    for (let i = 0; i < trail.stops.length - 1; i++) {
      trailEdgePairs.add(`${trail.stops[i]}->${trail.stops[i + 1]}`)
      trailEdgePairs.add(`${trail.stops[i + 1]}->${trail.stops[i]}`)
    }
  }

  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.scale(camera.value.zoom, camera.value.zoom)
  ctx.translate(-camera.value.x, -camera.value.y)

  // 2. Subtle cluster nebula halos when viewing ALL
  if (activeCluster.value === 'ALL' && !trail) {
    for (const c of graphData.value?.clusters || []) {
      const col = dark ? c.darkColor : c.color
      const grad = ctx.createRadialGradient(c.anchor.x, c.anchor.y, 10, c.anchor.x, c.anchor.y, 195)
      grad.addColorStop(0, `${col}${dark ? '1c' : '12'}`)
      grad.addColorStop(1, 'transparent')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(c.anchor.x, c.anchor.y, 195, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 3. Draw edges
  const labeledEdgeBadges: { x: number, y: number, label: string, color: string }[] = []

  for (const edge of visibleEdges) {
    const a = simNodeMap.get(edge.source)
    const b = simNodeMap.get(edge.target)
    if (!a || !b)
      continue

    const isOneHop = oneHopEdges.has(edge.id)
    const isEdgeHovered = hoveredEdgeId.value === edge.id
    const isTrailEdge = trailEdgePairs.has(`${edge.source}->${edge.target}`)

    let strokeAlpha = dark ? 0.17 : 0.18
    let lineWidth = edge.kind === 'article-article' ? 1.1 : 0.85

    if (trail) {
      strokeAlpha = isTrailEdge ? 0.72 : 0.05
      if (isTrailEdge) lineWidth = 2.2
    }
    if (focusId) {
      if (isOneHop) {
        strokeAlpha = 0.82
        lineWidth = edge.kind === 'article-article' ? 2.1 : 1.65
      }
      else if (!trail) {
        strokeAlpha = 0.05
      }
    }
    if (isEdgeHovered) {
      strokeAlpha = 0.95
      lineWidth = 2.6
    }

    const baseCol = isTrailEdge && trail
      ? clusterColor(trail.cluster)
      : edge.relationType === 'tension'
        ? (dark ? '#fb7185' : '#e11d48')
        : clusterColor(a.cluster)

    const { cx, cy } = edgeControlPoint(a, b)

    ctx.save()
    ctx.globalAlpha = strokeAlpha
    ctx.strokeStyle = baseCol
    ctx.lineWidth = lineWidth / Math.sqrt(camera.value.zoom)
    if (edge.kind === 'article-concept' && !isOneHop && !isEdgeHovered)
      ctx.setLineDash([4 / camera.value.zoom, 4 / camera.value.zoom])
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(cx, cy, b.x, b.y)
    ctx.stroke()
    ctx.restore()

    if ((isOneHop || isEdgeHovered) && camera.value.zoom > 0.52) {
      // Midpoint of quadratic bezier at t=0.5
      const mx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x
      const my = 0.25 * a.y + 0.5 * cy + 0.25 * b.y
      labeledEdgeBadges.push({ x: mx, y: my, label: edge.relationLabel, color: baseCol })
    }
  }

  // Draw explicit trail connectors if two consecutive stops don't have a direct edge
  if (trail) {
    for (let i = 0; i < trail.stops.length - 1; i++) {
      const a = simNodeMap.get(trail.stops[i])
      const b = simNodeMap.get(trail.stops[i + 1])
      if (!a || !b)
        continue
      const col = clusterColor(trail.cluster)
      const { cx, cy } = edgeControlPoint(a, b)
      ctx.save()
      ctx.strokeStyle = col
      ctx.lineWidth = 2.6 / Math.sqrt(camera.value.zoom)
      ctx.globalAlpha = 0.88
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.quadraticCurveTo(cx, cy, b.x, b.y)
      ctx.stroke()

      // Arrowhead near target
      const t = 0.82
      const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x
      const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y
      const tx = 2 * (1 - t) * (cx - a.x) + 2 * t * (b.x - cx)
      const ty = 2 * (1 - t) * (cy - a.y) + 2 * t * (b.y - cy)
      const ang = Math.atan2(ty, tx)
      const headSize = 8 / Math.sqrt(camera.value.zoom)
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.moveTo(px + Math.cos(ang) * headSize, py + Math.sin(ang) * headSize)
      ctx.lineTo(px + Math.cos(ang + 2.5) * headSize * 0.75, py + Math.sin(ang + 2.5) * headSize * 0.75)
      ctx.lineTo(px + Math.cos(ang - 2.5) * headSize * 0.75, py + Math.sin(ang - 2.5) * headSize * 0.75)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }

  // 4. Draw nodes
  const labelQueue: { node: SimNode, priority: number, trailIdx?: number }[] = []

  for (const n of simNodes) {
    if (!visibleNodeIds.has(n.id))
      continue

    const col = clusterColor(n.cluster)
    const isSelected = selectedId.value === n.id
    const isHovered = hoveredNodeId.value === n.id
    const isNeighbor = oneHopNodes.has(n.id)
    const trailIdx = trail ? trail.stops.indexOf(n.id) : -1
    const inTrail = trailIdx >= 0

    let nodeAlpha = 1
    if (trail && !inTrail && !isNeighbor)
      nodeAlpha = 0.16
    else if (focusId && !isNeighbor && !inTrail)
      nodeAlpha = 0.2

    ctx.save()
    ctx.globalAlpha = nodeAlpha

    // Outer glow for selected/hovered/concept/trail
    if (isSelected || isHovered || inTrail || n.type === 'concept') {
      const haloR = n.radius * (isSelected || isHovered ? 2.6 : 2.0)
      const halo = ctx.createRadialGradient(n.x, n.y, n.radius * 0.2, n.x, n.y, haloR)
      halo.addColorStop(0, `${col}${isSelected || isHovered ? '66' : '30'}`)
      halo.addColorStop(1, 'transparent')
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(n.x, n.y, haloR, 0, Math.PI * 2)
      ctx.fill()
    }

    if (n.type === 'concept') {
      // 4-point star / diamond hub
      const r = n.radius * (isHovered || isSelected ? 1.18 : 1)
      ctx.fillStyle = dark ? '#181c30' : '#ffffff'
      ctx.strokeStyle = col
      ctx.lineWidth = (isSelected ? 2.8 : 2.0) / Math.sqrt(camera.value.zoom)
      ctx.beginPath()
      ctx.moveTo(n.x, n.y - r)
      ctx.lineTo(n.x + r, n.y)
      ctx.lineTo(n.x, n.y + r)
      ctx.lineTo(n.x - r, n.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Inner star core
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(n.x, n.y, r * 0.34, 0, Math.PI * 2)
      ctx.fill()
    }
    else {
      const r = n.radius * (isHovered || isSelected ? 1.22 : 1)
      ctx.beginPath()
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2)
      if (n.draft) {
        ctx.fillStyle = dark ? '#1b1f33' : '#fffdf9'
        ctx.fill()
        ctx.setLineDash([3, 2.5])
        ctx.strokeStyle = col
        ctx.lineWidth = 1.7 / Math.sqrt(camera.value.zoom)
        ctx.stroke()
        ctx.setLineDash([])

        ctx.fillStyle = col
        ctx.beginPath()
        ctx.arc(n.x, n.y, r * 0.45, 0, Math.PI * 2)
        ctx.fill()
      }
      else {
        ctx.fillStyle = col
        ctx.fill()
        ctx.strokeStyle = dark ? '#e2e8f0' : '#ffffff'
        ctx.lineWidth = (isSelected ? 2.4 : 1.4) / Math.sqrt(camera.value.zoom)
        ctx.stroke()
      }
    }

    // Selected pulse ring
    if (isSelected) {
      const pulse = 1 + 0.14 * Math.sin(timeMs * 0.005)
      ctx.strokeStyle = col
      ctx.lineWidth = 1.6 / Math.sqrt(camera.value.zoom)
      ctx.beginPath()
      ctx.arc(n.x, n.y, (n.radius + 5) * pulse, 0, Math.PI * 2)
      ctx.stroke()
    }

    // Trail step badge
    if (inTrail) {
      const bx = n.x + n.radius + 4
      const by = n.y - n.radius - 4
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(bx, by, 7.5 / Math.sqrt(camera.value.zoom), 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.font = `700 ${Math.round(9 / Math.sqrt(camera.value.zoom))}px ui-monospace, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(trailIdx + 1), bx, by + 0.5)
    }

    ctx.restore()

    // Determine label priority
    let priority = 0
    if (isSelected || isHovered) priority = 100
    else if (inTrail) priority = 85
    else if (isNeighbor && focusId) priority = 70
    else if (n.type === 'concept' && camera.value.zoom >= 0.7) priority = 50
    else if (n.type === 'article' && !n.draft && camera.value.zoom >= 0.85) priority = 30
    else if (camera.value.zoom >= 1.32) priority = 18

    if (priority > 0)
      labelQueue.push({ node: n, priority, trailIdx })
  }

  // 5. Node text labels FIRST (higher visual priority than edge relation badges)
  labelQueue.sort((a, b) => b.priority - a.priority)
  const occupiedBoxes: { x: number, y: number, w: number, h: number }[] = []

  for (const item of labelQueue) {
    const n = item.node
    const screen = worldToScreen(n.x, n.y)
    if (screen.x < -80 || screen.x > width + 80 || screen.y < -40 || screen.y > height + 40)
      continue

    // Also reserve node circle area so edge badges never sit on top of a node dot
    const rScreen = n.radius * camera.value.zoom
    occupiedBoxes.push({ x: screen.x - rScreen - 4, y: screen.y - rScreen - 4, w: rScreen * 2 + 8, h: rScreen * 2 + 8 })

    const shortTitle = n.title.length > 16 ? `${n.title.slice(0, 15)}…` : n.title
    const fontSize = (n.type === 'concept' || item.priority >= 80 ? 11.5 : 10.5) / Math.sqrt(camera.value.zoom)
    ctx.font = `${n.type === 'concept' || item.priority >= 80 ? '650' : '500'} ${fontSize}px system-ui, -apple-system, sans-serif`
    const textW = ctx.measureText(shortTitle).width * camera.value.zoom
    const box = {
      x: screen.x - textW / 2 - 4,
      y: screen.y + n.radius * camera.value.zoom + 3,
      w: textW + 8,
      h: 16,
    }

    const collides = item.priority < 95 && occupiedBoxes.some(
      b => !(box.x + box.w < b.x || box.x > b.x + b.w || box.y + box.h < b.y || box.y > b.y + b.h),
    )
    if (collides)
      continue
    occupiedBoxes.push(box)

    const labelY = n.y + n.radius + 11 / Math.sqrt(camera.value.zoom)
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    // Crisp text halo
    ctx.lineWidth = 3 / Math.sqrt(camera.value.zoom)
    ctx.strokeStyle = dark ? 'rgba(13, 15, 26, 0.88)' : 'rgba(255, 252, 247, 0.92)'
    ctx.strokeText(shortTitle, n.x, labelY)
    ctx.fillStyle = item.priority >= 70
      ? (dark ? '#f8fafc' : '#0f172a')
      : (dark ? 'rgba(226, 232, 240, 0.86)' : 'rgba(30, 41, 59, 0.84)')
    ctx.fillText(shortTitle, n.x, labelY)
    ctx.restore()
  }

  // 6. Edge relation midpoint pills (placed only in free space clear of node circles & labels)
  if (labeledEdgeBadges.length && camera.value.zoom >= 0.72) {
    const fontSize = Math.max(9.5, 10.5 / Math.sqrt(camera.value.zoom))
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`
    let drawn = 0
    for (const badge of labeledEdgeBadges) {
      if (drawn >= 5)
        break
      const sPos = worldToScreen(badge.x, badge.y)
      const tw = ctx.measureText(badge.label).width * camera.value.zoom
      const sBox = {
        x: sPos.x - tw / 2 - 8,
        y: sPos.y - 10,
        w: tw + 16,
        h: 20,
      }
      const overlaps = occupiedBoxes.some(
        b => !(sBox.x + sBox.w < b.x || sBox.x > b.x + b.w || sBox.y + sBox.h < b.y || sBox.y > b.y + b.h),
      )
      if (overlaps)
        continue
      occupiedBoxes.push(sBox)
      drawn++

      const rawTw = ctx.measureText(badge.label).width
      const pw = rawTw + 10 / Math.sqrt(camera.value.zoom)
      const ph = 17 / Math.sqrt(camera.value.zoom)
      ctx.save()
      ctx.fillStyle = dark ? 'rgba(20, 24, 38, 0.92)' : 'rgba(255, 255, 255, 0.94)'
      ctx.strokeStyle = badge.color
      ctx.lineWidth = 1 / Math.sqrt(camera.value.zoom)
      roundRect(ctx, badge.x - pw / 2, badge.y - ph / 2, pw, ph, ph / 2)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = dark ? '#e2e8f0' : '#334155'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(badge.label, badge.x, badge.y + 0.5)
      ctx.restore()
    }
  }

  ctx.restore()
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function startLoop() {
  cancelAnimationFrame(rafId)
  const tick = (t: number) => {
    stepPhysics()
    renderScene(t)
    rafId = requestAnimationFrame(tick)
  }
  rafId = requestAnimationFrame(tick)
}

function hitTestNode(wx: number, wy: number): SimNode | null {
  const pad = 6 / camera.value.zoom
  for (let i = simNodes.length - 1; i >= 0; i--) {
    const n = simNodes[i]
    if (!visibleNodeIds.has(n.id))
      continue
    const dist = Math.hypot(wx - n.x, wy - n.y)
    if (dist <= n.radius + pad)
      return n
  }
  return null
}

function hitTestEdge(wx: number, wy: number): GraphEdge | null {
  const threshold = 10 / camera.value.zoom
  let best: GraphEdge | null = null
  let bestDist = threshold

  for (const edge of visibleEdges) {
    const a = simNodeMap.get(edge.source)
    const b = simNodeMap.get(edge.target)
    if (!a || !b)
      continue
    const { cx, cy } = edgeControlPoint(a, b)
    // Sample quadratic curve at 5 points
    for (let s = 1; s <= 5; s++) {
      const t = s / 6
      const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x
      const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y
      const d = Math.hypot(wx - px, wy - py)
      if (d < bestDist) {
        bestDist = d
        best = edge
      }
    }
  }
  return best
}

function canvasPoint(event: PointerEvent | WheelEvent) {
  const rect = canvasEl.value!.getBoundingClientRect()
  return {
    sx: event.clientX - rect.left,
    sy: event.clientY - rect.top,
  }
}

function onPointerDown(event: PointerEvent) {
  if (!canvasEl.value)
    return
  canvasEl.value.setPointerCapture(event.pointerId)
  const { sx, sy } = canvasPoint(event)
  pointers.set(event.pointerId, { x: sx, y: sy })
  pointerMoved = false
  pointerDownPos = { x: sx, y: sy }
  targetCamera = null

  if (pointers.size === 2) {
    const [p1, p2] = [...pointers.values()]
    pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1
    pinchStartZoom = camera.value.zoom
    draggedNode = null
    panStart = null
    return
  }

  const { x: wx, y: wy } = screenToWorld(sx, sy)
  const hit = hitTestNode(wx, wy)
  if (hit) {
    draggedNode = hit
    hit.fx = hit.x
    hit.fy = hit.y
    alpha = Math.max(alpha, 0.35)
  }
  else {
    panStart = { x: sx, y: sy, camX: camera.value.x, camY: camera.value.y }
  }
}

function onPointerMove(event: PointerEvent) {
  if (!canvasEl.value)
    return
  const { sx, sy } = canvasPoint(event)
  hoverScreen.value = { x: sx, y: sy }

  if (pointers.has(event.pointerId))
    pointers.set(event.pointerId, { x: sx, y: sy })

  if (pointers.size === 2) {
    const [p1, p2] = [...pointers.values()]
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1
    camera.value.zoom = Math.min(2.6, Math.max(0.35, pinchStartZoom * (dist / pinchStartDist)))
    pointerMoved = true
    return
  }

  if (draggedNode) {
    if (Math.hypot(sx - pointerDownPos.x, sy - pointerDownPos.y) > 4)
      pointerMoved = true
    const { x: wx, y: wy } = screenToWorld(sx, sy)
    draggedNode.fx = wx
    draggedNode.fy = wy
    alpha = Math.max(alpha, 0.3)
    return
  }

  if (panStart) {
    if (Math.hypot(sx - pointerDownPos.x, sy - pointerDownPos.y) > 4)
      pointerMoved = true
    camera.value.x = panStart.camX - (sx - panStart.x) / camera.value.zoom
    camera.value.y = panStart.camY - (sy - panStart.y) / camera.value.zoom
    return
  }

  // Hover detection
  const { x: wx, y: wy } = screenToWorld(sx, sy)
  const hitNode = hitTestNode(wx, wy)
  if (hitNode) {
    hoveredNodeId.value = hitNode.id
    hoveredEdgeId.value = null
  }
  else {
    hoveredNodeId.value = null
    const hitEdge = hitTestEdge(wx, wy)
    hoveredEdgeId.value = hitEdge ? hitEdge.id : null
  }
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId)
  if (draggedNode) {
    const clickedNode = !pointerMoved ? draggedNode : null
    draggedNode.fx = null
    draggedNode.fy = null
    draggedNode = null
    if (clickedNode)
      selectNode(clickedNode.id, false)
  }
  else if (panStart) {
    panStart = null
    if (!pointerMoved) {
      const { sx, sy } = canvasPoint(event)
      const { x: wx, y: wy } = screenToWorld(sx, sy)
      if (!hitTestNode(wx, wy) && !hitTestEdge(wx, wy))
        selectedId.value = null
    }
  }
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  targetCamera = null
  const { sx, sy } = canvasPoint(event)
  const before = screenToWorld(sx, sy)
  const factor = Math.exp(-event.deltaY * 0.0012)
  const nextZoom = Math.min(2.6, Math.max(0.35, camera.value.zoom * factor))
  camera.value.zoom = nextZoom
  const after = screenToWorld(sx, sy)
  camera.value.x += before.x - after.x
  camera.value.y += before.y - after.y
}

function selectNode(id: string, flyTo = true) {
  const node = simNodeMap.get(id)
  if (!node)
    return
  // Ensure node is visible if user selected via search/query
  if (!visibleNodeIds.has(id)) {
    if (node.type === 'concept') showConcepts.value = true
    if (node.type === 'article' && node.draft) includeDrafts.value = true
    if (activeCluster.value !== 'ALL' && node.cluster !== activeCluster.value)
      activeCluster.value = 'ALL'
    rebuildVisibility()
  }
  selectedId.value = id
  searchFocused.value = false
  if (flyTo) {
    targetCamera = {
      x: node.x,
      y: node.y,
      zoom: Math.max(camera.value.zoom, 1.18),
    }
  }
}

function fitView(animate = true) {
  const active = simNodes.filter(n => visibleNodeIds.has(n.id))
  if (!active.length) {
    const fallback = { x: 0, y: 0, zoom: 1 }
    if (animate) targetCamera = fallback
    else camera.value = fallback
    return
  }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const n of active) {
    if (n.x < minX) minX = n.x
    if (n.x > maxX) maxX = n.x
    if (n.y < minY) minY = n.y
    if (n.y > maxY) maxY = n.y
  }
  const spanW = Math.max(260, maxX - minX + 140)
  const spanH = Math.max(260, maxY - minY + 140)
  const nextZoom = Math.min(1.35, Math.max(0.45, Math.min(viewport.value.width / spanW, viewport.value.height / spanH)))
  const goal = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom: nextZoom,
  }
  if (animate) targetCamera = goal
  else camera.value = goal
}

function zoomBy(factor: number) {
  targetCamera = {
    x: camera.value.x,
    y: camera.value.y,
    zoom: Math.min(2.6, Math.max(0.35, camera.value.zoom * factor)),
  }
}

function selectTrail(trailId: string | null) {
  activeTrailId.value = activeTrailId.value === trailId ? null : trailId
  if (activeTrailId.value) {
    activeCluster.value = 'ALL'
    includeDrafts.value = true
  }
  rebuildVisibility()
  if (activeTrail.value?.stops.length) {
    selectNode(activeTrail.value.stops[0], true)
  }
  else {
    fitView(true)
  }
}

function stepTrail(delta: -1 | 1) {
  const trail = activeTrail.value
  if (!trail || !trail.stops.length)
    return
  const curIdx = selectedId.value ? trail.stops.indexOf(selectedId.value) : -1
  const nextIdx = curIdx === -1
    ? 0
    : (curIdx + delta + trail.stops.length) % trail.stops.length
  selectNode(trail.stops[nextIdx], true)
}

function applyRouteQuery() {
  const qNode = typeof route.query.node === 'string' ? normalizeArticlePath(route.query.node) : ''
  const qTrail = typeof route.query.trail === 'string' ? route.query.trail : ''

  if (qTrail && graphData.value?.trails.some(t => t.id === qTrail)) {
    activeTrailId.value = qTrail
    includeDrafts.value = true
    rebuildVisibility()
  }

  if (qNode && simNodeMap.has(qNode)) {
    selectNode(qNode, true)
  }
  else if (qTrail && activeTrail.value?.stops.length) {
    selectNode(activeTrail.value.stops[0], true)
  }
}

watch([activeCluster, showConcepts, includeDrafts], () => {
  rebuildVisibility()
  if (!selectedId.value)
    fitView(true)
})

watch(() => route.query, () => {
  if (graphData.value)
    applyRouteQuery()
})

onMounted(async () => {
  isDark.value = document.documentElement.classList.contains('dark')
  darkObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark')
  })
  darkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  if (stageEl.value) {
    const rect = stageEl.value.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0)
      viewport.value = { width: rect.width, height: rect.height }
    resizeObserver = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (box && box.width > 0 && box.height > 0)
        viewport.value = { width: box.width, height: box.height }
    })
    resizeObserver.observe(stageEl.value)
  }

  const data = await loadKnowledgeGraph()
  loading.value = false
  if (!data) {
    loadError.value = true
    return
  }

  graphData.value = data
  initSimulation(data)
  await nextTick()
  applyRouteQuery()
  startLoop()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
  darkObserver?.disconnect()
})
</script>

<template>
  <section class="kg-shell" aria-label="全站静态知识星图">
    <!-- 顶部控制栏：搜索、显示选项与统计 -->
    <div class="kg-toolbar">
      <div class="kg-search">
        <span class="kg-search__icon" aria-hidden="true">⌕</span>
        <input
          v-model="searchQuery"
          type="search"
          placeholder="搜索文章、概念母题或关键词…"
          aria-label="在知识星图中搜索节点"
          @focus="searchFocused = true"
          @keydown.esc="searchFocused = false"
        >
        <button
          v-if="searchQuery"
          type="button"
          class="kg-search__clear"
          aria-label="清空搜索"
          @click="searchQuery = ''"
        >
          ✕
        </button>

        <div v-if="searchFocused && searchQuery.trim()" class="kg-search__dropdown" role="listbox">
          <button
            v-for="hit in searchResults"
            :key="hit.id"
            type="button"
            class="kg-search__item"
            role="option"
            @click="selectNode(hit.id, true)"
          >
            <span class="kg-dot" :style="{ background: clusterColor(hit.cluster) }" />
            <span class="kg-search__item-title">{{ hit.title }}</span>
            <span class="kg-search__item-badge">
              {{ hit.badge }}<template v-if="hit.draft"> · 草稿</template>
            </span>
          </button>
          <p v-if="!searchResults.length" class="kg-search__empty">
            没有找到匹配的节点，换个词试试～
          </p>
        </div>
      </div>

      <div class="kg-toggles">
        <button
          type="button"
          class="kg-chip"
          :aria-pressed="showConcepts"
          @click="showConcepts = !showConcepts"
        >
          <span>◆ 概念母题</span>
        </button>
        <button
          type="button"
          class="kg-chip"
          :aria-pressed="includeDrafts"
          @click="includeDrafts = !includeDrafts"
        >
          <span>{{ includeDrafts ? '含草稿馆藏' : '仅已发布' }}</span>
        </button>
        <span v-if="graphData" class="kg-stats">
          {{ graphData.stats.articles }} 篇 · {{ graphData.stats.concepts }} 母题 · {{ graphData.stats.articleEdges + graphData.stats.conceptEdges }} 联结
        </span>
      </div>
    </div>

    <!-- 主题星群筛选条 -->
    <div v-if="graphData" class="kg-clusters" role="group" aria-label="按主题星群筛选">
      <button
        type="button"
        class="kg-cluster-btn"
        :aria-pressed="activeCluster === 'ALL'"
        @click="activeCluster = 'ALL'"
      >
        <span>全部星群</span>
        <span class="kg-cluster-btn__num">{{ clusterCounts.ALL }}</span>
      </button>
      <button
        v-for="c in graphData.clusters"
        :key="c.id"
        type="button"
        class="kg-cluster-btn"
        :aria-pressed="activeCluster === c.id"
        :style="{ '--cluster-col': isDark ? c.darkColor : c.color }"
        @click="activeCluster = c.id"
      >
        <span class="kg-dot" :style="{ background: isDark ? c.darkColor : c.color }" />
        <span>{{ c.name }}</span>
        <span class="kg-cluster-btn__num">{{ clusterCounts[c.id] || 0 }}</span>
      </button>
    </div>

    <!-- 主画布舞台 + 悬浮导览 + 详情抽屉 -->
    <div ref="stageEl" class="kg-stage" :class="{ 'is-dark': isDark }">
      <div v-if="loading" class="kg-state">
        正在点亮知识星图……
      </div>
      <div v-else-if="loadError" class="kg-state">
        知识星图数据加载失败，请刷新重试。
      </div>

      <canvas
        v-show="!loading && !loadError"
        ref="canvasEl"
        class="kg-canvas"
        :class="{ 'is-pointer': Boolean(hoveredNodeId || hoveredEdgeId) }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="() => { hoveredNodeId = null; hoveredEdgeId = null }"
        @wheel="onWheel"
      />

      <!-- 悬浮提示卡（悬停节点或关联边时显示具体语义理由） -->
      <div
        v-if="hoveredEdge && !hoveredNode"
        class="kg-tooltip kg-tooltip--edge"
        :style="{
          left: `${Math.min(viewport.width - 280, Math.max(12, hoverScreen.x + 14))}px`,
          top: `${Math.min(viewport.height - 110, Math.max(12, hoverScreen.y + 14))}px`,
        }"
      >
        <div class="kg-tooltip__head">
          <span class="kg-tooltip__badge">{{ hoveredEdge.relationLabel }}</span>
        </div>
        <p class="kg-tooltip__body">{{ hoveredEdge.reason }}</p>
      </div>

      <div
        v-else-if="hoveredNode"
        class="kg-tooltip"
        :style="{
          left: `${Math.min(viewport.width - 260, Math.max(12, hoverScreen.x + 14))}px`,
          top: `${Math.min(viewport.height - 110, Math.max(12, hoverScreen.y + 14))}px`,
        }"
      >
        <div class="kg-tooltip__head">
          <span class="kg-dot" :style="{ background: clusterColor(hoveredNode.cluster) }" />
          <strong>{{ hoveredNode.title }}</strong>
        </div>
        <p class="kg-tooltip__sub">
          {{ hoveredNode.type === 'concept' ? '核心概念母题' : `${hoveredNode.sectionLabel}${hoveredNode.draft ? ' · 草稿' : ''}` }} · 点击查看脉络
        </p>
      </div>

      <!-- 当前策展路线浮动导览条 -->
      <div v-if="activeTrail" class="kg-trail-hud">
        <div class="kg-trail-hud__top">
          <div>
            <span class="kg-trail-hud__eyebrow">策展阅读路线 · {{ activeTrail.stops.length }} 站</span>
            <h3>{{ activeTrail.title }}</h3>
          </div>
          <button type="button" class="kg-trail-hud__close" aria-label="退出路线导览" @click="selectTrail(null)">
            ✕
          </button>
        </div>
        <p class="kg-trail-hud__desc">{{ activeTrail.description }}</p>
        <div class="kg-trail-hud__steps">
          <button
            v-for="(stopId, idx) in activeTrail.stops"
            :key="stopId"
            type="button"
            class="kg-trail-step"
            :class="{ 'is-current': selectedId === stopId }"
            @click="selectNode(stopId, true)"
          >
            <span class="kg-trail-step__num">{{ String(idx + 1).padStart(2, '0') }}</span>
            <span class="kg-trail-step__name">{{ simNodeMap.get(stopId)?.title || stopId }}</span>
          </button>
        </div>
        <div class="kg-trail-hud__nav">
          <button type="button" @click="stepTrail(-1)">← 上一站</button>
          <button type="button" @click="stepTrail(1)">下一站 →</button>
        </div>
      </div>

      <!-- 左下角画布控制 + 图例 -->
      <div class="kg-controls">
        <div class="kg-zoom-group" role="group" aria-label="画布缩放与物理控制">
          <button type="button" title="放大" aria-label="放大星图" @click="zoomBy(1.25)">+</button>
          <button type="button" title="缩小" aria-label="缩小星图" @click="zoomBy(0.8)">−</button>
          <button type="button" title="居中适应全图" aria-label="重置视图" @click="fitView(true)">⌖</button>
          <button
            type="button"
            :title="physicsRunning ? '暂停物理漂浮' : '恢复物理漂浮'"
            :aria-label="physicsRunning ? '暂停物理漂浮' : '恢复物理漂浮'"
            @click="physicsRunning = !physicsRunning"
          >
            {{ physicsRunning ? '⏸' : '▶' }}
          </button>
        </div>
        <div class="kg-legend" aria-hidden="true">
          <span><i class="leg-pub" /> 已发布文章</span>
          <span><i class="leg-draft" /> 草稿馆藏</span>
          <span><i class="leg-concept">◆</i> 核心母题</span>
        </div>
      </div>

      <!-- 右侧节点详情抽屉 -->
      <aside v-if="selectedNode" class="kg-drawer" aria-label="节点详情">
        <div class="kg-drawer__head">
          <div class="kg-drawer__badges">
            <span class="kg-drawer__cluster" :style="{ color: clusterColor(selectedNode.cluster), borderColor: clusterColor(selectedNode.cluster) }">
              {{ clusterMap.get(selectedNode.cluster)?.name }}
            </span>
            <span v-if="selectedNode.type === 'concept'" class="kg-drawer__tag">核心概念母题</span>
            <span v-else class="kg-drawer__tag">{{ selectedNode.sectionLabel }}</span>
            <span v-if="selectedNode.type === 'article' && selectedNode.draft" class="kg-drawer__draft">草稿</span>
          </div>
          <button type="button" class="kg-drawer__close" aria-label="关闭详情面板" @click="selectedId = null">
            ✕
          </button>
        </div>

        <h2 class="kg-drawer__title">{{ selectedNode.title }}</h2>

        <div v-if="selectedNode.type === 'article'" class="kg-drawer__meta">
          <span v-if="selectedNode.date">{{ selectedNode.date }}</span>
          <span>{{ selectedNode.wordCount }} 字</span>
          <span>约 {{ selectedNode.readingTime }} 分钟</span>
        </div>

        <p class="kg-drawer__summary">{{ selectedNode.summary }}</p>

        <!-- 海苔专属点评 -->
        <div v-if="selectedNode.type === 'article' && selectedNode.haiTaiComment" class="kg-drawer__cat">
          <span class="kg-drawer__cat-label">🐾 海苔笔记</span>
          <p>{{ selectedNode.haiTaiComment }}</p>
        </div>

        <!-- 所属策展阅读路线 -->
        <div v-if="selectedNodeTrails.length" class="kg-drawer__section">
          <h4>所属阅读路线</h4>
          <div class="kg-drawer__pills">
            <button
              v-for="t in selectedNodeTrails"
              :key="t.id"
              type="button"
              class="kg-pill kg-pill--trail"
              @click="selectTrail(t.id)"
            >
              ✦ {{ t.title }}
            </button>
          </div>
        </div>

        <!-- 关联概念母题 -->
        <div v-if="selectedConnections.concepts.length" class="kg-drawer__section">
          <h4>关联核心母题</h4>
          <div class="kg-drawer__links">
            <button
              v-for="item in selectedConnections.concepts"
              :key="item.node.id"
              type="button"
              class="kg-link-card"
              @click="selectNode(item.node.id, true)"
            >
              <div class="kg-link-card__top">
                <span class="kg-link-card__title">◆ {{ item.node.title }}</span>
                <span class="kg-link-card__focus">聚焦</span>
              </div>
              <p class="kg-link-card__reason">{{ item.reason }}</p>
            </button>
          </div>
        </div>

        <!-- 关联文章与语义连接理由 -->
        <div v-if="selectedConnections.articles.length" class="kg-drawer__section">
          <h4>语义联结文章（{{ selectedConnections.articles.length }}）</h4>
          <div class="kg-drawer__links">
            <article
              v-for="item in selectedConnections.articles"
              :key="item.node.id"
              class="kg-link-card kg-link-card--article"
            >
              <button
                type="button"
                class="kg-link-card__trigger"
                @click="selectNode(item.node.id, true)"
              >
                <div class="kg-link-card__top">
                  <span class="kg-link-card__title">{{ item.node.title }}</span>
                  <span class="kg-link-card__rel">{{ item.relationLabel }}</span>
                </div>
                <p class="kg-link-card__reason">{{ item.reason }}</p>
              </button>
              <div class="kg-link-card__actions">
                <span class="kg-link-card__sec">{{ item.node.sectionLabel }}<template v-if="item.node.draft"> · 草稿</template></span>
                <AppLink
                  v-if="peerLivePath(item.node)"
                  :to="peerLivePath(item.node)!"
                  class="kg-link-card__go"
                >
                  打开阅读 ↗
                </AppLink>
              </div>
            </article>
          </div>
        </div>

        <!-- 文章底部的直达按钮（SSG 安全：草稿在生产构建不跳 404） -->
        <div v-if="selectedNode.type === 'article'" class="kg-drawer__footer">
          <AppLink
            v-if="selectedNodeLivePath"
            :to="selectedNodeLivePath"
            class="kg-drawer__cta"
          >
            前往阅读全文 ↗
          </AppLink>
          <p v-else class="kg-drawer__draft-tip">
            该篇目前标记为草稿，仅在本地 dev 预览模式生成独立全文路由；可在上方「语义联结」中继续跳转已发布关联文章。
          </p>
        </div>
      </aside>
    </div>

    <!-- 底部策展阅读路线（5 条精选主题漫游） -->
    <div v-if="graphData" class="kg-trails">
      <div class="kg-trails__header">
        <div>
          <p class="kg-trails__eyebrow">CURATED READING TRAILS · 主题漫游路线</p>
          <h2>顺着一条问题线，穿过整个数字花园</h2>
        </div>
        <span class="kg-trails__hint">点击任意路线在星图中点亮航道</span>
      </div>

      <div class="kg-trails__grid">
        <button
          v-for="(trail, idx) in graphData.trails"
          :key="trail.id"
          type="button"
          class="kg-trail-card"
          :class="{ 'is-active': activeTrailId === trail.id }"
          :style="{ '--trail-col': clusterColor(trail.cluster) }"
          @click="selectTrail(trail.id)"
        >
          <div class="kg-trail-card__top">
            <span class="kg-trail-card__idx">TRAIL 0{{ idx + 1 }}</span>
            <span class="kg-trail-card__count">{{ trail.stops.length }} 站</span>
          </div>
          <h3>{{ trail.title }}</h3>
          <p>{{ trail.description }}</p>
          <div class="kg-trail-card__stops">
            <span v-for="(s, sIdx) in trail.stops.slice(0, 3)" :key="s">
              {{ simNodeMap.get(s)?.title || s }}<template v-if="sIdx < Math.min(2, trail.stops.length - 1)"> → </template>
            </span>
            <span v-if="trail.stops.length > 3">…</span>
          </div>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.kg-shell {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.kg-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.kg-search {
  position: relative;
  width: min(340px, 100%);

  &__icon {
    position: absolute;
    left: 0.8rem;
    top: 50%;
    transform: translateY(-50%);
    color: var(--va-c-text-light);
    pointer-events: none;
  }

  input {
    width: 100%;
    padding: 0.5rem 2rem 0.5rem 2.1rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 999px;
    background: var(--va-c-bg-light);
    color: var(--va-c-text);
    font: inherit;
    font-size: 0.84rem;
    outline: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;

    &:focus {
      border-color: var(--va-c-primary);
      box-shadow: 0 0 0 3px rgba(124, 106, 230, 0.14);
    }

    &::-webkit-search-cancel-button {
      -webkit-appearance: none;
    }
  }

  &__clear {
    position: absolute;
    right: 0.65rem;
    top: 50%;
    transform: translateY(-50%);
    border: none;
    background: transparent;
    color: var(--va-c-text-light);
    cursor: pointer;
    font-size: 0.76rem;
  }

  &__dropdown {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 30;
    max-height: 310px;
    overflow-y: auto;
    padding: 0.35rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 0.85rem;
    background: var(--va-c-bg-light);
    box-shadow: 0 16px 36px rgba(15, 23, 42, 0.14);
  }

  &__item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.5rem 0.65rem;
    border: none;
    border-radius: 0.55rem;
    background: transparent;
    color: var(--va-c-text);
    text-align: left;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;

    &:hover {
      background: var(--va-c-bg-soft);
    }
  }

  &__item-title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__item-badge {
    flex-shrink: 0;
    font-size: 0.7rem;
    color: var(--va-c-text-light);
  }

  &__empty {
    margin: 0;
    padding: 0.75rem;
    text-align: center;
    font-size: 0.8rem;
    color: var(--va-c-text-light);
  }
}

.kg-toggles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.kg-chip {
  padding: 0.38rem 0.78rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 999px;
  background: var(--va-c-bg-light);
  color: var(--va-c-text-light);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;

  &[aria-pressed='true'] {
    border-color: var(--va-c-primary);
    background: color-mix(in srgb, var(--va-c-primary) 10%, var(--va-c-bg-light));
    color: var(--va-c-primary);
  }
}

.kg-stats {
  font-size: 0.76rem;
  color: var(--va-c-text-light);
  font-variant-numeric: tabular-nums;
}

.kg-clusters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.kg-cluster-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.36rem 0.78rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 999px;
  background: var(--va-c-bg-light);
  color: var(--va-c-text-light);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 550;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    color: var(--va-c-text);
    border-color: var(--cluster-col, var(--va-c-primary));
  }

  &[aria-pressed='true'] {
    color: var(--cluster-col, var(--va-c-primary));
    border-color: var(--cluster-col, var(--va-c-primary));
    background: color-mix(in srgb, var(--cluster-col, var(--va-c-primary)) 10%, var(--va-c-bg-light));
    font-weight: 700;
  }

  &__num {
    font-size: 0.7rem;
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
}

.kg-dot {
  width: 0.52rem;
  height: 0.52rem;
  border-radius: 50%;
  flex-shrink: 0;
}

.kg-stage {
  position: relative;
  width: 100%;
  height: clamp(500px, 68vh, 740px);
  border: 1px solid var(--va-c-divider);
  border-radius: 1.15rem;
  overflow: hidden;
  background: radial-gradient(circle at 22% 18%, rgba(124, 106, 230, 0.06), transparent 46%),
    radial-gradient(circle at 80% 78%, rgba(59, 130, 246, 0.06), transparent 48%),
    #fcfaf6;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.05);

  &.is-dark {
    background: radial-gradient(circle at 24% 20%, rgba(124, 106, 230, 0.14), transparent 48%),
      radial-gradient(circle at 82% 80%, rgba(59, 130, 246, 0.12), transparent 50%),
      #0c0f1b;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
  }
}

.kg-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;

  &:active { cursor: grabbing; }
  &.is-pointer { cursor: pointer; }
}

.kg-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--va-c-text-light);
  font-size: 0.9rem;
}

.kg-tooltip {
  position: absolute;
  z-index: 15;
  max-width: 260px;
  padding: 0.55rem 0.78rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.7rem;
  background: color-mix(in srgb, var(--va-c-bg-light) 92%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  pointer-events: none;

  &__head {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8rem;
    color: var(--va-c-text);
  }

  &__badge {
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--va-c-primary) 15%, transparent);
    color: var(--va-c-primary);
    font-size: 0.68rem;
    font-weight: 700;
  }

  &__sub,
  &__body {
    margin: 0.25rem 0 0;
    font-size: 0.74rem;
    line-height: 1.5;
    color: var(--va-c-text-light);
  }
}

.kg-trail-hud {
  position: absolute;
  top: 0.9rem;
  left: 0.9rem;
  z-index: 14;
  width: min(330px, calc(100% - 1.8rem));
  padding: 0.85rem 1rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--va-c-bg-light) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12);

  &__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;

    h3 {
      margin: 0.2rem 0 0;
      font-size: 0.9rem;
      font-weight: 750;
      color: var(--va-c-text);
      line-height: 1.35;
    }
  }

  &__eyebrow {
    font-size: 0.68rem;
    font-weight: 700;
    color: var(--va-c-primary);
    letter-spacing: 0.04em;
  }

  &__close {
    border: none;
    background: transparent;
    color: var(--va-c-text-light);
    cursor: pointer;
    font-size: 0.85rem;
    padding: 0.1rem 0.3rem;
  }

  &__desc {
    margin: 0.45rem 0 0.65rem;
    font-size: 0.74rem;
    line-height: 1.55;
    color: var(--va-c-text-light);
  }

  &__steps {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    max-height: 112px;
    overflow-y: auto;
  }

  &__nav {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.65rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--va-c-divider);

    button {
      padding: 0.28rem 0.65rem;
      border: 1px solid var(--va-c-divider);
      border-radius: 0.45rem;
      background: var(--va-c-bg-soft);
      color: var(--va-c-text);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;

      &:hover {
        border-color: var(--va-c-primary);
        color: var(--va-c-primary);
      }
    }
  }
}

.kg-trail-step {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  padding: 0.3rem 0.45rem;
  border: none;
  border-radius: 0.45rem;
  background: transparent;
  color: var(--va-c-text-light);
  text-align: left;
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;

  &:hover {
    background: var(--va-c-bg-soft);
    color: var(--va-c-text);
  }

  &.is-current {
    background: color-mix(in srgb, var(--va-c-primary) 13%, transparent);
    color: var(--va-c-primary);
    font-weight: 700;
  }

  &__num {
    font-family: ui-monospace, monospace;
    font-size: 0.68rem;
    opacity: 0.8;
  }

  &__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.kg-controls {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 0.9rem;
  z-index: 12;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.65rem;
  max-width: calc(100% - 1.8rem);
}

.kg-zoom-group {
  display: inline-flex;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.65rem;
  overflow: hidden;
  background: color-mix(in srgb, var(--va-c-bg-light) 88%, transparent);
  backdrop-filter: blur(10px);

  button {
    width: 30px;
    height: 30px;
    border: none;
    border-right: 1px solid var(--va-c-divider);
    background: transparent;
    color: var(--va-c-text);
    font: inherit;
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;

    &:last-child { border-right: none; }
    &:hover {
      background: var(--va-c-bg-soft);
      color: var(--va-c-primary);
    }
  }
}

.kg-legend {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.34rem 0.72rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 999px;
  background: color-mix(in srgb, var(--va-c-bg-light) 84%, transparent);
  backdrop-filter: blur(8px);
  font-size: 0.71rem;
  color: var(--va-c-text-light);

  span {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .leg-pub,
  .leg-draft {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .leg-pub {
    background: var(--va-c-primary);
  }

  .leg-draft {
    border: 1.5px dashed var(--va-c-primary);
  }

  .leg-concept {
    font-style: normal;
    color: var(--va-c-primary);
    font-size: 0.75rem;
  }
}

/* 侧边详情卡 */
.kg-drawer {
  position: absolute;
  top: 0.9rem;
  right: 0.9rem;
  bottom: 0.9rem;
  z-index: 20;
  width: min(370px, calc(100% - 1.8rem));
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.15rem 1.2rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 1rem;
  background: color-mix(in srgb, var(--va-c-bg-light) 92%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
  overflow-y: auto;
  scrollbar-width: thin;

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  &__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
  }

  &__cluster {
    padding: 0.12rem 0.5rem;
    border: 1px solid currentColor;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
  }

  &__tag,
  &__draft {
    padding: 0.12rem 0.48rem;
    border-radius: 999px;
    background: var(--va-c-bg-soft);
    color: var(--va-c-text-light);
    font-size: 0.68rem;
    font-weight: 600;
  }

  &__draft {
    background: rgba(245, 158, 11, 0.16);
    color: #d97706;
  }

  &__close {
    border: none;
    background: transparent;
    color: var(--va-c-text-light);
    cursor: pointer;
    font-size: 0.95rem;
    padding: 0.1rem 0.3rem;
  }

  &__title {
    margin: 0;
    font-size: 1.12rem;
    font-weight: 750;
    line-height: 1.4;
    color: var(--va-c-text);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    font-size: 0.73rem;
    color: var(--va-c-text-light);
  }

  &__summary {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.7;
    color: var(--va-c-text);
  }

  &__cat {
    padding: 0.72rem 0.85rem;
    border-radius: 0.75rem;
    border: 1px solid rgba(174, 114, 205, 0.3);
    background: rgba(174, 114, 205, 0.08);

    &-label {
      display: inline-block;
      margin-bottom: 0.28rem;
      font-size: 0.72rem;
      font-weight: 700;
      color: #8b5cf6;
    }

    p {
      margin: 0;
      font-size: 0.79rem;
      line-height: 1.62;
      color: var(--va-c-text);
    }
  }

  &__section {
    h4 {
      margin: 0 0 0.45rem;
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--va-c-text-light);
      letter-spacing: 0.04em;
    }
  }

  &__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  &__links {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  &__footer {
    margin-top: auto;
    padding-top: 0.65rem;
    border-top: 1px solid var(--va-c-divider);
  }

  &__cta {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 0.56rem 1rem;
    border-radius: 0.65rem;
    background: var(--va-c-primary);
    color: #fff !important;
    font-size: 0.84rem;
    font-weight: 650;
    text-decoration: none;
    transition: opacity 0.2s ease;

    &:hover { opacity: 0.9; }
  }

  &__draft-tip {
    margin: 0;
    padding: 0.55rem 0.72rem;
    border-radius: 0.55rem;
    background: var(--va-c-bg-soft);
    font-size: 0.74rem;
    line-height: 1.55;
    color: var(--va-c-text-light);
  }
}

.kg-pill {
  padding: 0.26rem 0.6rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 999px;
  background: var(--va-c-bg-soft);
  color: var(--va-c-text);
  font: inherit;
  font-size: 0.73rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: var(--va-c-primary);
    color: var(--va-c-primary);
  }
}

.kg-link-card {
  padding: 0.6rem 0.72rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.68rem;
  background: var(--va-c-bg-soft);
  text-align: left;
  cursor: pointer;
  width: 100%;
  font: inherit;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: var(--va-c-primary);
  }

  &--article {
    cursor: default;
  }

  &__trigger {
    display: block;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    text-align: left;
    font: inherit;
    cursor: pointer;
  }

  &__top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.45rem;
  }

  &__title {
    font-size: 0.8rem;
    font-weight: 650;
    color: var(--va-c-text);
  }

  &__rel,
  &__focus {
    flex-shrink: 0;
    font-size: 0.67rem;
    font-weight: 700;
    color: var(--va-c-primary);
  }

  &__reason {
    margin: 0.28rem 0 0;
    font-size: 0.74rem;
    line-height: 1.52;
    color: var(--va-c-text-light);
  }

  &__actions {
    margin-top: 0.35rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.69rem;
    color: var(--va-c-text-light);
  }

  &__go {
    color: var(--va-c-primary);
    font-weight: 650;
    text-decoration: none;

    &:hover { text-decoration: underline; }
  }
}

/* 底部策展阅读路线区 */
.kg-trails {
  margin-top: 0.85rem;

  &__header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 0.9rem;

    h2 {
      margin: 0.2rem 0 0;
      font-size: 1.25rem;
      font-weight: 750;
      color: var(--va-c-text);
    }
  }

  &__eyebrow {
    margin: 0;
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: var(--va-c-primary);
  }

  &__hint {
    font-size: 0.76rem;
    color: var(--va-c-text-light);
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.95rem;
  }
}

.kg-trail-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 1.05rem 1.15rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.9rem;
  background: var(--va-c-bg-light);
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    transform: translateY(-2px);
    border-color: var(--trail-col, var(--va-c-primary));
  }

  &.is-active {
    border-color: var(--trail-col, var(--va-c-primary));
    background: color-mix(in srgb, var(--trail-col, var(--va-c-primary)) 8%, var(--va-c-bg-light));
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    font-size: 0.69rem;
    color: var(--va-c-text-light);
  }

  &__idx {
    font-family: ui-monospace, monospace;
    font-weight: 700;
    color: var(--trail-col, var(--va-c-primary));
  }

  h3 {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 720;
    line-height: 1.4;
    color: var(--va-c-text);
  }

  p {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.6;
    color: var(--va-c-text-light);
  }

  &__stops {
    margin-top: auto;
    padding-top: 0.45rem;
    font-size: 0.72rem;
    color: var(--trail-col, var(--va-c-primary));
    opacity: 0.9;
  }
}

@media (max-width: 960px) {
  .kg-trails__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .kg-clusters {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 0.2rem;
    scrollbar-width: none;

    &::-webkit-scrollbar { display: none; }
  }

  .kg-cluster-btn {
    flex-shrink: 0;
  }

  .kg-stage {
    height: clamp(460px, 64vh, 560px);
  }

  .kg-controls {
    left: auto;
    right: 0.75rem;
    bottom: 0.75rem;
    transform: none;
  }

  .kg-legend {
    display: none;
  }

  .kg-drawer {
    top: auto;
    left: 0.55rem;
    right: 0.55rem;
    bottom: 0.55rem;
    width: auto;
    max-height: 56%;
  }

  .kg-trails__grid {
    grid-template-columns: 1fr;
  }
}
</style>
