import { parse, derivative, simplify, type MathNode } from 'mathjs'
import type { Viewport } from './model'

export type Evaluator = (x: number, scope: Record<string, number>) => number

export interface ParsedExpression {
  ok: boolean
  /** Empty when the input is empty. */
  error: string
  normalized: string
  tex: string
  params: string[]
  evaluator: Evaluator | null
  node: MathNode | null
}

const EMPTY: ParsedExpression = {
  ok: false,
  error: '',
  normalized: '',
  tex: '',
  params: [],
  evaluator: null,
  node: null,
}

const KNOWN_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'acot', 'asec', 'acsc',
  'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
  'asinh', 'acosh', 'atanh',
  'log', 'log10', 'log2', 'lg', 'ln', 'exp', 'sqrt', 'cbrt', 'abs', 'sign',
  'floor', 'ceil', 'round', 'fix', 'min', 'max', 'mod', 'pow', 'nthroot',
  're', 'im', 'arg', 'conj', 'gamma', 'factorial', 'pi', 'e', 'tau', 'i',
  'infinity', 'nan', 'true', 'false',
])

const CONSTANTS = new Set(['pi', 'e', 'tau', 'i', 'Infinity', 'NaN', 'true', 'false'])
const ALIASES: Record<string, string> = { lg: 'log10', ln: 'log' }

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'acot', 'asec', 'acsc',
  'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
  'asinh', 'acosh', 'atanh',
  'log', 'log10', 'log2', 'lg', 'ln', 'exp', 'sqrt', 'cbrt', 'abs', 'sign',
  'floor', 'ceil', 'round', 'fix', 'min', 'max', 'mod', 'pow', 'nthRoot',
  're', 'im', 'arg', 'conj', 'gamma', 'factorial',
])

function replaceSqrt(input: string): string {
  let out = input
  out = out.replace(/√\s*\(/g, 'sqrt(')
  out = out.replace(/√\s*(\d+(?:[.,]\d+)?)/g, 'sqrt($1)')
  out = out.replace(/√\s*([a-zA-Z])/g, 'sqrt($1)')
  out = out.replace(/√/g, 'sqrt')
  return out
}

function replaceIdentifiers(input: string): string {
  return input.replace(/[A-Za-z]+/g, (token) => {
    const lower = token.toLowerCase()
    if (KNOWN_NAMES.has(lower)) {
      // Keep the original case for single-letter variables (A, B, ...).
      if (token.length === 1 && lower !== 'x' && lower !== 'e' && lower !== 'i' && lower !== 'x') return token
      return ALIASES[lower] ?? lower
    }
    if (token.length === 1) return token
    // Parameter product without a sign: "kx" -> "k*x", "ab" -> "a*b".
    return token.split('').join('*')
  })
}

function normalizeRaw(raw: string): string {
  let s = raw.trim()
  s = s.replace(/[−–—]/g, '-')
  s = s.replace(/[×·∙⋅]/g, '*')
  s = s.replace(/÷/g, '/')
  s = replaceSqrt(s)
  s = s.replace(/π/g, 'pi')
  s = s.replace(/²/g, '^2').replace(/³/g, '^3')
  s = s.replace(/(\d),(\d)/g, '$1.$2')
  s = s.replace(/[≤≥<>]=?/g, () => '')
  return s
}

function friendlyError(message: string): string {
  const unknownFn = message.match(/Undefined function (\w+)/i)
  if (unknownFn) return `Неизвестная функция: ${unknownFn[1]}`
  const unknownSym = message.match(/Undefined symbol (\w+)/i)
  if (unknownSym) return `Неизвестный символ: ${unknownSym[1]}`
  if (/Unexpected|Parenthesis|Syntax|Value expected|Unexpected end|Unexpected part|Expected/i.test(message)) {
    return 'Проверьте запись выражения'
  }
  return 'Ошибка в выражении'
}

function extractParams(node: MathNode): string[] {
  const params = new Set<string>()
  node.traverse((child: MathNode, _path: string, parent: MathNode | null) => {
    if (child.type !== 'SymbolNode') return
    const parentNode = parent as MathNode | null
    if (parentNode && parentNode.type === 'FunctionNode' && (parentNode as unknown as { fn?: MathNode }).fn === child) return
    const name = (child as unknown as { name: string }).name
    if (name === 'x' || CONSTANTS.has(name)) return
    params.add(name)
  })
  return [...params].sort((a, b) => a.localeCompare(b))
}

function findUnknownFunction(node: MathNode): string | null {
  let unknown: string | null = null
  node.traverse((child: MathNode, _path: string, parent: MathNode | null) => {
    if (unknown || child.type !== 'SymbolNode') return
    const parentNode = parent as MathNode | null
    if (!parentNode || parentNode.type !== 'FunctionNode') return
    if ((parentNode as unknown as { fn?: MathNode }).fn !== child) return
    const name = (child as unknown as { name: string }).name
    if (!FUNCTIONS.has(name)) unknown = name
  })
  return unknown
}

export function parseExpression(rawInput: string): ParsedExpression {
  const raw = rawInput.trim()
  if (!raw) return EMPTY

  let body = raw
  let label = 'y'
  if (body.includes('=')) {
    const parts = body.split('=')
    if (parts.length !== 2) {
      return { ...EMPTY, error: 'Проверьте запись выражения' }
    }
    const left = normalizeRaw(parts[0]).replace(/\s+/g, '')
    if (/^y$/i.test(left)) {
      label = 'y'
    } else if (/^[a-zA-Z]\(x\)$/.test(left)) {
      label = left.toLowerCase() === 'y(x)' ? 'y' : left
    } else {
      return { ...EMPTY, error: 'Поддерживаются записи y = f(x) и f(x) = ...' }
    }
    body = parts[1]
  }

  const prepared = replaceIdentifiers(normalizeRaw(body)).trim()
  if (!prepared) return { ...EMPTY, error: 'Проверьте запись выражения' }

  let node: MathNode
  try {
    node = parse(prepared)
  } catch (err) {
    return { ...EMPTY, error: friendlyError(err instanceof Error ? err.message : '') }
  }

  const unknownFn = findUnknownFunction(node)
  if (unknownFn) {
    return { ...EMPTY, error: `Неизвестная функция: ${unknownFn}` }
  }

  let code: ReturnType<MathNode['compile']>
  try {
    code = node.compile()
  } catch (err) {
    return { ...EMPTY, error: friendlyError(err instanceof Error ? err.message : '') }
  }

  const params = extractParams(node)

  const evaluator: Evaluator = (x, scope) => {
    try {
      const value: unknown = code.evaluate({ ...scope, x })
      if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
      if (typeof value === 'boolean' || value === null || value === undefined) return NaN
      if (typeof value === 'object') {
        const complex = value as { re?: number; im?: number }
        if (typeof complex.re === 'number' && typeof complex.im === 'number') {
          return Math.abs(complex.im) < 1e-12 && Number.isFinite(complex.re) ? complex.re : NaN
        }
      }
      const asNumber = Number(value)
      return Number.isFinite(asNumber) ? asNumber : NaN
    } catch {
      return NaN
    }
  }

  // Evaluate at a few points once to catch runtime errors such as unknown symbols.
  // Parameters get a sample value 1 so that valid formulas with parameters pass.
  const validationScope: Record<string, number> = {}
  for (const name of params) validationScope[name] = 1
  let runtimeError = ''
  for (const testX of [0, 1, -1, 2]) {
    try {
      code.evaluate({ ...validationScope, x: testX })
    } catch (err) {
      runtimeError = err instanceof Error ? err.message : ''
      break
    }
  }
  if (runtimeError) {
    return { ...EMPTY, error: friendlyError(runtimeError) }
  }

  let tex = '' // eslint-disable-line no-useless-assignment
  try {
    tex = `${label} = ${node.toTex({ parenthesis: 'auto', implicit: 'hide' })}`
  } catch {
    tex = `${label} = ${prepared}`
  }

  return { ok: true, error: '', normalized: prepared, tex, params, evaluator, node }
}

/* --------------------------------------------------------------- analysis */

export interface ExtremaPoint {
  x: number
  y: number
  kind: 'min' | 'max'
}

export interface IntersectionInfo {
  withId: string
  withInput: string
  color: string
  points: { x: number; y: number }[]
}

export interface AnalysisResult {
  roots: number[]
  extrema: ExtremaPoint[]
  vertex: { x: number; y: number } | null
  derivativeTex: string | null
  intersections: IntersectionInfo[]
  domain: { a: number; b: number }[]
  range: { min: number; max: number } | null
  integral: { from: number; to: number; value: number } | null
}

export interface AnalysisInput {
  id: string
  input: string
  color: string
  evaluator: Evaluator
  node: MathNode | null
}

export function fmtNum(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(digits))
  if (Object.is(rounded, -0) || Math.abs(rounded) < 1e-12) return '0'
  return String(rounded).replace('-', '−')
}

function makeCompiled(node: MathNode): Evaluator | null {
  try {
    const code = node.compile()
    return (x, scope) => {
      try {
        const value: unknown = code.evaluate({ ...scope, x })
        return typeof value === 'number' && Number.isFinite(value) ? value : NaN
      } catch {
        return NaN
      }
    }
  } catch {
    return null
  }
}

function sampleValues(fn: (x: number) => number, a: number, b: number, steps: number): Float64Array {
  const out = new Float64Array(steps + 1)
  for (let i = 0; i <= steps; i += 1) {
    const x = a + ((b - a) * i) / steps
    let y = fn(x)
    if (!Number.isFinite(y)) y = NaN
    out[i] = y
  }
  return out
}

function findRoots(fn: (x: number) => number, a: number, b: number, steps = 1600): number[] {
  const values = sampleValues(fn, a, b, steps)
  const roots: number[] = []
  const dx = (b - a) / steps
  const push = (x: number) => {
    if (!Number.isFinite(x)) return
    if (roots.some((r) => Math.abs(r - x) < 1e-4 * (1 + Math.abs(x)))) return
    roots.push(x)
  }
  for (let i = 0; i <= steps; i += 1) {
    const y = values[i]
    if (!Number.isFinite(y)) continue
    if (Math.abs(y) < 1e-10) push(a + dx * i)
  }
  for (let i = 0; i < steps; i += 1) {
    const y1 = values[i]
    const y2 = values[i + 1]
    if (!Number.isFinite(y1) || !Number.isFinite(y2)) continue
    if (y1 === 0 || y2 === 0) continue
    if (Math.sign(y1) === Math.sign(y2)) continue
    let lo = a + dx * i
    let hi = lo + dx
    let flo = y1
    for (let iter = 0; iter < 60; iter += 1) {
      const mid = (lo + hi) / 2
      const fm = fn(mid)
      if (!Number.isFinite(fm)) break
      if (Math.sign(fm) === Math.sign(flo)) {
        lo = mid
        flo = fm
      } else {
        hi = mid
      }
    }
    push((lo + hi) / 2)
  }
  return roots.sort((p, q) => p - q)
}

function safeDerivative(node: MathNode | null, order = 1): MathNode | null {
  if (!node) return null
  try {
    let result: MathNode = node
    for (let i = 0; i < order; i += 1) result = derivative(result, 'x')
    return result
  } catch {
    return null
  }
}

export function analyzeExpression(
  target: AnalysisInput,
  others: AnalysisInput[],
  viewport: Viewport,
  scope: Record<string, number>,
): AnalysisResult {
  const f = (x: number) => target.evaluator(x, scope)
  const { xMin, xMax } = viewport

  const roots = findRoots(f, xMin, xMax)

  const dNode = safeDerivative(target.node, 1)
  const dEval = dNode ? makeCompiled(dNode) : null
  const df = dEval ? (x: number) => dEval(x, scope) : null

  const extrema: ExtremaPoint[] = []
  if (df) {
    const eps = Math.max(1e-4, (xMax - xMin) / 4000)
    for (const x of findRoots(df, xMin, xMax)) {
      if (x <= xMin + eps || x >= xMax - eps) continue
      const left = df(x - eps)
      const right = df(x + eps)
      if (!Number.isFinite(left) || !Number.isFinite(right)) continue
      if (left > 0 && right < 0) {
        const y = f(x)
        if (Number.isFinite(y)) extrema.push({ x, y, kind: 'max' })
      } else if (left < 0 && right > 0) {
        const y = f(x)
        if (Number.isFinite(y)) extrema.push({ x, y, kind: 'min' })
      }
    }
  }

  let vertex: { x: number; y: number } | null = null
  const d2Node = safeDerivative(target.node, 2)
  const d2Eval = d2Node ? makeCompiled(d2Node) : null
  if (df && d2Eval) {
    const c = d2Eval(0, scope)
    const c1 = d2Eval(-1, scope)
    const c2 = d2Eval(1, scope)
    const constant = Number.isFinite(c) && Number.isFinite(c1) && Number.isFinite(c2)
      && Math.abs(c - c1) < 1e-7 * Math.max(1, Math.abs(c))
      && Math.abs(c - c2) < 1e-7 * Math.max(1, Math.abs(c))
    if (constant && Math.abs(c) > 1e-12) {
      const x0 = -df(0) / c
      const y0 = f(x0)
      if (Number.isFinite(x0) && Number.isFinite(y0) && x0 > xMin && x0 < xMax) {
        vertex = { x: x0, y: y0 }
      }
    }
  }

  let derivativeTex: string | null = null
  if (dNode) {
    try {
      let simplified: MathNode = dNode
      try {
        simplified = simplify(dNode)
      } catch {
        simplified = dNode
      }
      derivativeTex = simplified.toTex({ parenthesis: 'auto' })
    } catch {
      derivativeTex = null
    }
  }

  const intersections: IntersectionInfo[] = []
  for (const other of others) {
    const g = (x: number) => other.evaluator(x, scope)
    const list = findRoots((x) => f(x) - g(x), xMin, xMax)
      .slice(0, 8)
      .map((x) => ({ x, y: f(x) }))
      .filter((point) => Number.isFinite(point.y))
    if (list.length > 0) {
      intersections.push({ withId: other.id, withInput: other.input, color: other.color, points: list })
    }
  }

  // Domain and range are numeric estimates on the visible window only.
  const domainSteps = 800
  const domainValues = sampleValues(f, xMin, xMax, domainSteps)
  const domain: { a: number; b: number }[] = []
  let start: number | null = null
  for (let i = 0; i <= domainSteps; i += 1) {
    const finite = Number.isFinite(domainValues[i])
    const x = xMin + ((xMax - xMin) * i) / domainSteps
    if (finite && start === null) start = x
    if (!finite && start !== null) {
      const prevX = xMin + ((xMax - xMin) * (i - 1)) / domainSteps
      domain.push({ a: start, b: prevX })
      start = null
    }
  }
  if (start !== null) domain.push({ a: start, b: xMax })

  let min = Infinity
  let max = -Infinity
  for (const y of domainValues) {
    if (!Number.isFinite(y)) continue
    if (y < min) min = y
    if (y > max) max = y
  }
  const range = Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null

  let integral: { from: number; to: number; value: number } | null = null
  {
    const n = 1000
    const values = sampleValues(f, xMin, xMax, n)
    let finite = true
    for (const y of values) if (!Number.isFinite(y)) finite = false
    if (finite) {
      let sum = values[0] + values[n]
      for (let i = 1; i < n; i += 1) sum += values[i] * (i % 2 === 1 ? 4 : 2)
      const value = (sum * (xMax - xMin)) / (3 * n)
      if (Number.isFinite(value)) integral = { from: xMin, to: xMax, value }
    }
  }

  return { roots, extrema, vertex, derivativeTex, intersections, domain, range, integral }
}
