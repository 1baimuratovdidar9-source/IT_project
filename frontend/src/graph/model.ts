export type GraphMode = 'graph' | 'geometry'

export interface ExpressionItem {
  id: string
  input: string
  color: string
  visible: boolean
}

export interface SliderDef {
  name: string
  min: number
  max: number
  step: number
  value: number
  initial: number
  playing: boolean
}

export interface Viewport {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface GeoPoint {
  id: string
  kind: 'point'
  name: string
  x: number
  y: number
}

export interface GeoSegment {
  id: string
  kind: 'segment'
  a: string
  b: string
}

export interface GeoLine {
  id: string
  kind: 'line'
  a: string
  b: string
}

export interface GeoCircle {
  id: string
  kind: 'circle'
  center: string
  through: string
}

export interface GeoTriangle {
  id: string
  kind: 'triangle'
  a: string
  b: string
  c: string
}

export interface GeoParallel {
  id: string
  kind: 'parallel'
  a: string
  b: string
  through: string
}

export interface GeoPerpendicular {
  id: string
  kind: 'perpendicular'
  a: string
  b: string
  through: string
}

export interface GeoDistance {
  id: string
  kind: 'distance'
  a: string
  b: string
}

/** Angle ABC with the vertex at point b. */
export interface GeoAngle {
  id: string
  kind: 'angle'
  a: string
  b: string
  c: string
}

export type GeoObject =
  | GeoPoint
  | GeoSegment
  | GeoLine
  | GeoCircle
  | GeoTriangle
  | GeoParallel
  | GeoPerpendicular
  | GeoDistance
  | GeoAngle

export interface GeometryState {
  objects: GeoObject[]
}

export interface GuidedState {
  scenarioId: string | null
  completed: string[]
  answers: Record<string, string>
}

export interface GraphState {
  version: 1
  mode: GraphMode
  expressions: ExpressionItem[]
  sliders: SliderDef[]
  viewport: Viewport
  selectedId: string | null
  guided: GuidedState
  geometry: GeometryState
  skillId: number | null
  skillTitle: string | null
  topicTitle: string | null
  updatedAt: string
}

export interface SavedGraph {
  id: string
  name: string
  savedAt: string
  state: GraphState
}

export const EXPR_COLORS = [
  'var(--blue)',
  'var(--red)',
  'var(--green)',
  'var(--orange)',
  'var(--violet)',
  'var(--teal)',
  'var(--amber)',
  'var(--accent-text)',
]

export const DEFAULT_VIEWPORT: Viewport = { xMin: -10, xMax: 10, yMin: -6.5, yMax: 6.5 }

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createDefaultState(): GraphState {
  return {
    version: 1,
    mode: 'graph',
    expressions: [{ id: newId('expr'), input: '', color: EXPR_COLORS[0], visible: true }],
    sliders: [],
    viewport: { ...DEFAULT_VIEWPORT },
    selectedId: null,
    guided: { scenarioId: null, completed: [], answers: {} },
    geometry: { objects: [] },
    skillId: null,
    skillTitle: null,
    topicTitle: null,
    updatedAt: new Date().toISOString(),
  }
}

export function sliderScope(sliders: SliderDef[]): Record<string, number> {
  const scope: Record<string, number> = {}
  for (const slider of sliders) scope[slider.name] = slider.value
  return scope
}
