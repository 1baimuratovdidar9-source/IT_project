import { createDefaultState, newId, type GraphState, type SavedGraph } from './model'

const CURRENT_KEY = 'astra_graph_current_v1'
const SAVED_KEY = 'astra_graph_saved_v1'
const SHARE_LINKS_KEY = 'astra_graph_share_links_v1'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function sanitizeState(raw: unknown): GraphState | null {
  if (!isObject(raw) || raw.version !== 1) return null
  const base = createDefaultState()
  const expressions = Array.isArray(raw.expressions)
    ? raw.expressions
        .filter(isObject)
        .map((item) => ({
          id: typeof item.id === 'string' ? item.id : newId('expr'),
          input: typeof item.input === 'string' ? item.input : '',
          color: typeof item.color === 'string' ? item.color : base.expressions[0].color,
          visible: item.visible !== false,
        }))
    : base.expressions
  const sliders = Array.isArray(raw.sliders)
    ? raw.sliders
        .filter(isObject)
        .filter((item) => typeof item.name === 'string')
        .map((item) => {
          const min = numberOr(item.min, -5)
          const max = Math.max(min + numberOr(item.step, 1), numberOr(item.max, 5))
          const step = Math.abs(numberOr(item.step, 0.5)) || 0.5
          const value = clamp(numberOr(item.value, 1), min, max)
          return {
            name: item.name as string,
            min,
            max,
            step,
            value,
            initial: clamp(numberOr(item.initial, value), min, max),
            playing: false,
          }
        })
    : []
  const viewport = isObject(raw.viewport)
    ? {
        xMin: numberOr(raw.viewport.xMin, base.viewport.xMin),
        xMax: numberOr(raw.viewport.xMax, base.viewport.xMax),
        yMin: numberOr(raw.viewport.yMin, base.viewport.yMin),
        yMax: numberOr(raw.viewport.yMax, base.viewport.yMax),
      }
    : base.viewport
  if (viewport.xMax <= viewport.xMin || viewport.yMax <= viewport.yMin) return null
  const geometry = isObject(raw.geometry) && Array.isArray(raw.geometry.objects) ? { objects: raw.geometry.objects as GraphState['geometry']['objects'] } : base.geometry
  const guidedRaw = isObject(raw.guided) ? raw.guided : {}
  return {
    version: 1,
    mode: raw.mode === 'geometry' ? 'geometry' : 'graph',
    expressions: expressions.length > 0 ? expressions : base.expressions,
    sliders,
    viewport,
    selectedId: typeof raw.selectedId === 'string' ? raw.selectedId : null,
    guided: {
      scenarioId: typeof guidedRaw.scenarioId === 'string' ? guidedRaw.scenarioId : null,
      completed: Array.isArray(guidedRaw.completed) ? guidedRaw.completed.filter((v): v is string => typeof v === 'string') : [],
      answers: isObject(guidedRaw.answers) ? (guidedRaw.answers as Record<string, string>) : {},
    },
    geometry,
    skillId: typeof raw.skillId === 'number' ? raw.skillId : null,
    skillTitle: typeof raw.skillTitle === 'string' ? raw.skillTitle : null,
    topicTitle: typeof raw.topicTitle === 'string' ? raw.topicTitle : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function loadCurrentState(): GraphState | null {
  try {
    const raw = localStorage.getItem(CURRENT_KEY)
    if (!raw) return null
    return sanitizeState(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveCurrentState(state: GraphState): void {
  try {
    localStorage.setItem(CURRENT_KEY, JSON.stringify(state))
  } catch {
    /* storage is full or blocked */
  }
}

/** Saved graphs in the browser. Only used to move old graphs to the account once. */
export function listLocalGraphs(): SavedGraph[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const list: SavedGraph[] = []
    for (const item of parsed) {
      if (!isObject(item)) continue
      const state = sanitizeState(item.state)
      if (!state) continue
      list.push({
        id: typeof item.id === 'string' ? item.id : newId('graph'),
        name: typeof item.name === 'string' ? item.name : '—',
        savedAt: typeof item.savedAt === 'string' ? item.savedAt : new Date().toISOString(),
        state,
      })
    }
    return list
  } catch {
    return []
  }
}

export function clearLocalGraphs(): void {
  try {
    localStorage.removeItem(SAVED_KEY)
    localStorage.removeItem(CURRENT_KEY)
  } catch {
    /* storage is blocked */
  }
}

/** Share links for the owner's graphs, kept in this browser only. */
export function loadShareLinks(): Record<number, string> {
  try {
    const raw = localStorage.getItem(SHARE_LINKS_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!isObject(parsed)) return {}
    const links: Record<number, string> = {}
    for (const [key, value] of Object.entries(parsed)) {
      const id = Number(key)
      if (Number.isFinite(id) && typeof value === 'string') links[id] = value
    }
    return links
  } catch {
    return {}
  }
}

export function saveShareLinks(links: Record<number, string>): void {
  try {
    localStorage.setItem(SHARE_LINKS_KEY, JSON.stringify(links))
  } catch {
    /* storage is blocked */
  }
}

/** True when the graph has something worth saving (not the empty start state). */
export function hasGraphContent(state: GraphState): boolean {
  return (
    state.expressions.some((item) => item.input.trim() !== '') ||
    state.sliders.length > 0 ||
    state.geometry.objects.length > 0 ||
    state.guided.scenarioId !== null
  )
}

/** Extract expressions from a task prompt (for example "y = kx + b"). */
export function extractExpressionsFromText(text: string): string[] {
  const allowed = /[0-9A-Za-zxX+\-−–*×/^²³().,√π\s]/
  const results: string[] = []
  const re = /(?<![\w])(y|f\s*\(\s*x\s*\))\s*=/g
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    const before = text.slice(0, match.index).trimEnd()
    const prev = before.slice(-1)
    if (prev && /[+\-−*/×:;=,]/.test(prev)) continue
    let expr = ''
    let i = re.lastIndex
    while (i < text.length && allowed.test(text[i])) {
      expr += text[i]
      i += 1
    }
    expr = expr.trim().replace(/[\s.,;]+$/, '')
    if (!expr) continue
    // Stop at a dot that starts a new sentence: only keep the part before " .".
    expr = expr.replace(/\s+[−+\-*/×]?\s*$/, '').trim()
    if (!expr || !/[0-9a-zA-ZxXπ]/.test(expr)) continue
    if (!results.includes(expr)) results.push(expr)
  }
  return results
}
