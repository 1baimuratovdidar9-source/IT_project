import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../ui'
import { useI18n } from '../i18n'
import { fmtNum } from './engine'
import type { GeoObject, GeoPoint, Viewport } from './model'

type GeoTool =
  | 'move'
  | 'point'
  | 'segment'
  | 'line'
  | 'circle'
  | 'triangle'
  | 'parallel'
  | 'perpendicular'
  | 'distance'
  | 'angle'

const TOOLS: { id: GeoTool; icon: string; key: string; labelKey: string }[] = [
  { id: 'move', icon: 'arrowRight', key: 'geoToolMove', labelKey: 'geoToolMove' },
  { id: 'point', icon: 'plus', key: 'geoToolPoint', labelKey: 'geoToolPoint' },
  { id: 'segment', icon: 'link', key: 'geoToolSegment', labelKey: 'geoToolSegment' },
  { id: 'line', icon: 'arrowRight', key: 'geoToolLine', labelKey: 'geoToolLine' },
  { id: 'circle', icon: 'target', key: 'geoToolCircle', labelKey: 'geoToolCircle' },
  { id: 'triangle', icon: 'knowledge', key: 'geoToolTriangle', labelKey: 'geoToolTriangle' },
  { id: 'parallel', icon: 'analytics', key: 'geoToolParallel', labelKey: 'geoToolParallel' },
  { id: 'perpendicular', icon: 'settings', key: 'geoToolPerpendicular', labelKey: 'geoToolPerpendicular' },
  { id: 'distance', icon: 'planner', key: 'geoToolDistance', labelKey: 'geoToolDistance' },
  { id: 'angle', icon: 'learn', key: 'geoToolAngle', labelKey: 'geoToolAngle' },
]

const TOOL_HINTS: Record<GeoTool, string> = {
  move: 'geoHintMove',
  point: 'geoHintPoint',
  segment: 'geoHintSegment',
  line: 'geoHintLine',
  circle: 'geoHintCircle',
  triangle: 'geoHintTriangle',
  parallel: 'geoHintParallel',
  perpendicular: 'geoHintPerpendicular',
  distance: 'geoHintDistance',
  angle: 'geoHintAngle',
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function niceStep(range: number, px: number, targetPx = 82): number {
  if (!(range > 0) || !(px > 0)) return 1
  const raw = range / (px / targetPx)
  const power = Math.pow(10, Math.floor(Math.log10(raw)))
  const fraction = raw / power
  let nice = 1
  if (fraction >= 5) nice = 5
  else if (fraction >= 2) nice = 2
  return nice * power
}

function tickLabel(value: number, step: number): string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3
  return String(Number(value.toFixed(digits))).replace('-', '−')
}

function makeName(existing: string[]): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  for (let round = 0; round < 10; round += 1) {
    for (let i = 0; i < letters.length; i += 1) {
      const name = round === 0 ? letters[i] : `${letters[i]}${round}`
      if (!existing.includes(name)) return name
    }
  }
  return `P${existing.length + 1}`
}

interface Props {
  viewport: Viewport
  onViewport: (viewport: Viewport) => void
  objects: GeoObject[]
  onChange: (objects: GeoObject[]) => void
  theme: string
}

export default function GeometryCanvas({ viewport, onViewport, objects, onChange, theme }: Props) {
  const { t } = useI18n()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [tool, setTool] = useState<GeoTool>('move')
  const [pending, setPending] = useState<string[]>([])
  const [selectedPoint, setSelectedPoint] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<
    | { type: 'point'; pointerId: number; pointId: string; moved: boolean }
    | { type: 'pan'; pointerId: number; startX: number; startY: number; moved: boolean; viewport: Viewport }
    | null
  >(null)
  const counter = useRef(1)

  const points = useMemo(() => {
    const map = new Map<string, GeoPoint>()
    for (const obj of objects) if (obj.kind === 'point') map.set(obj.id, obj)
    return map
  }, [objects])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const update = () => {
      const rect = wrap.getBoundingClientRect()
      setSize({ w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    setPending([])
    setSelectedPoint(null)
  }, [tool])

  /* ------------------------------------------------------------------ draw */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0 || size.h === 0) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)

    const { xMin, xMax, yMin, yMax } = viewport
    const xRange = xMax - xMin
    const yRange = yMax - yMin
    if (!(xRange > 0) || !(yRange > 0)) return
    const mapX = (x: number) => ((x - xMin) / xRange) * size.w
    const mapY = (y: number) => ((yMax - y) / yRange) * size.h
    const pxToX = (px: number) => xMin + (px / size.w) * xRange
    const pxToY = (py: number) => yMax - (py / size.h) * yRange

    const gridColor = cssVar('--grid-line')
    const axisColor = cssVar('--border-strong')
    const mutedColor = cssVar('--muted')
    const panelColor = cssVar('--panel')
    const textColor = cssVar('--text')
    const accentColor = cssVar('--accent-text')
    const blue = cssVar('--blue')
    const violet = cssVar('--violet')
    const orange = cssVar('--orange')
    const teal = cssVar('--teal')
    const amber = cssVar('--amber')

    // grid
    const xStep = niceStep(xRange, size.w)
    const yStep = niceStep(yRange, size.h)
    ctx.lineWidth = 1
    ctx.strokeStyle = gridColor
    const xMinor = xStep / 5
    const yMinor = yStep / 5
    for (let x = Math.ceil(xMin / xMinor) * xMinor; x <= xMax + xMinor * 0.001; x += xMinor) {
      const px = Math.round(mapX(x)) + 0.5
      ctx.beginPath()
      ctx.moveTo(px, 0)
      ctx.lineTo(px, size.h)
      ctx.stroke()
    }
    for (let y = Math.ceil(yMin / yMinor) * yMinor; y <= yMax + yMinor * 0.001; y += yMinor) {
      const py = Math.round(mapY(y)) + 0.5
      ctx.beginPath()
      ctx.moveTo(0, py)
      ctx.lineTo(size.w, py)
      ctx.stroke()
    }

    // axes
    ctx.strokeStyle = axisColor
    ctx.lineWidth = 1.4
    const axisX = mapX(0)
    const axisY = mapY(0)
    ctx.beginPath()
    ctx.moveTo(0, Math.round(axisY) + 0.5)
    ctx.lineTo(size.w, Math.round(axisY) + 0.5)
    ctx.moveTo(Math.round(axisX) + 0.5, 0)
    ctx.lineTo(Math.round(axisX) + 0.5, size.h)
    ctx.stroke()
    ctx.font = '11px Inter, system-ui, sans-serif'
    ctx.fillStyle = mutedColor
    ctx.textBaseline = 'top'
    ctx.textAlign = 'center'
    const labelY = Math.min(size.h - 16, Math.max(2, axisY + 5))
    for (let x = Math.ceil(xMin / xStep) * xStep; x <= xMax + xStep * 0.001; x += xStep) {
      if (Math.abs(x) < xStep * 0.001) continue
      const px = mapX(x)
      if (px < 18 || px > size.w - 18) continue
      ctx.fillText(tickLabel(x, xStep), px, labelY)
    }
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const labelX = Math.min(size.w - 4, Math.max(20, axisX - 6))
    for (let y = Math.ceil(yMin / yStep) * yStep; y <= yMax + yStep * 0.001; y += yStep) {
      if (Math.abs(y) < yStep * 0.001) continue
      const py = mapY(y)
      if (py < 10 || py > size.h - 20) continue
      ctx.fillText(tickLabel(y, yStep), labelX, py)
    }

    const P = (id: string) => points.get(id)

    const drawInfiniteLine = (p: { x: number; y: number }, dir: { x: number; y: number }, color: string, width = 2) => {
      const len = Math.hypot(dir.x, dir.y)
      if (len < 1e-9) return
      const ux = dir.x / len
      const uy = dir.y / len
      const far = (xRange + yRange) * 2
      const x1 = p.x - ux * far
      const y1 = p.y - uy * far
      const x2 = p.x + ux * far
      const y2 = p.y + uy * far
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, size.w, size.h)
      ctx.clip()
      ctx.beginPath()
      ctx.moveTo(mapX(x1), mapY(y1))
      ctx.lineTo(mapX(x2), mapY(y2))
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
      ctx.restore()
    }

    const drawLabel = (x: number, y: number, text: string, color: string, background = true) => {
      ctx.font = '600 12px Inter, system-ui, sans-serif'
      const width = ctx.measureText(text).width
      const px = mapX(x)
      const py = mapY(y)
      if (background) {
        ctx.fillStyle = panelColor
        ctx.globalAlpha = 0.85
        ctx.fillRect(px - width / 2 - 4, py - 9, width + 8, 18)
        ctx.globalAlpha = 1
      }
      ctx.fillStyle = color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, px, py)
    }

    // dependent objects first, points on top
    for (const obj of objects) {
      ctx.save()
      if (obj.kind === 'segment' || obj.kind === 'line') {
        const a = P(obj.a)
        const b = P(obj.b)
        if (!a || !b) continue
        if (obj.kind === 'line') {
          drawInfiniteLine(a, { x: b.x - a.x, y: b.y - a.y }, blue)
        } else {
          ctx.beginPath()
          ctx.moveTo(mapX(a.x), mapY(a.y))
          ctx.lineTo(mapX(b.x), mapY(b.y))
          ctx.strokeStyle = blue
          ctx.lineWidth = 2.2
          ctx.lineCap = 'round'
          ctx.stroke()
        }
      } else if (obj.kind === 'triangle') {
        const a = P(obj.a)
        const b = P(obj.b)
        const c = P(obj.c)
        if (!a || !b || !c) continue
        ctx.beginPath()
        ctx.moveTo(mapX(a.x), mapY(a.y))
        ctx.lineTo(mapX(b.x), mapY(b.y))
        ctx.lineTo(mapX(c.x), mapY(c.y))
        ctx.closePath()
        ctx.fillStyle = orange
        ctx.globalAlpha = 0.12
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.strokeStyle = orange
        ctx.lineWidth = 2.2
        ctx.lineJoin = 'round'
        ctx.stroke()
      } else if (obj.kind === 'circle') {
        const center = P(obj.center)
        const through = P(obj.through)
        if (!center || !through) continue
        const r = Math.hypot(through.x - center.x, through.y - center.y)
        ctx.beginPath()
        ctx.arc(mapX(center.x), mapY(center.y), (r / xRange) * size.w, 0, Math.PI * 2)
        ctx.strokeStyle = violet
        ctx.lineWidth = 2.2
        ctx.stroke()
      } else if (obj.kind === 'parallel' || obj.kind === 'perpendicular') {
        const a = P(obj.a)
        const b = P(obj.b)
        const through = P(obj.through)
        if (!a || !b || !through) continue
        let dir = { x: b.x - a.x, y: b.y - a.y }
        if (obj.kind === 'perpendicular') dir = { x: -dir.y, y: dir.x }
        // draw the base reference line (dashed) only for the first pair
        drawInfiniteLine(through, dir, teal)
      } else if (obj.kind === 'distance') {
        const a = P(obj.a)
        const b = P(obj.b)
        if (!a || !b) continue
        ctx.beginPath()
        ctx.moveTo(mapX(a.x), mapY(a.y))
        ctx.lineTo(mapX(b.x), mapY(b.y))
        ctx.setLineDash([5, 4])
        ctx.strokeStyle = amber
        ctx.lineWidth = 1.6
        ctx.stroke()
        ctx.setLineDash([])
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        drawLabel((a.x + b.x) / 2, (a.y + b.y) / 2, `${a.name}${b.name} = ${fmtNum(len, 2)}`, amber)
      } else if (obj.kind === 'angle') {
        const a = P(obj.a)
        const b = P(obj.b)
        const c = P(obj.c)
        if (!a || !b || !c) continue
        const bx = mapX(b.x)
        const by = mapY(b.y)
        const angA = Math.atan2(mapY(a.y) - by, mapX(a.x) - bx)
        const angC = Math.atan2(mapY(c.y) - by, mapX(c.x) - bx)
        let start = angA
        let end = angC
        let diff = end - start
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(bx, by)
        ctx.lineTo(mapX(a.x), mapY(a.y))
        ctx.moveTo(bx, by)
        ctx.lineTo(mapX(c.x), mapY(c.y))
        ctx.strokeStyle = amber
        ctx.lineWidth = 1.8
        ctx.stroke()
        const radius = 28
        ctx.beginPath()
        ctx.arc(bx, by, radius, start, start + diff, diff < 0)
        ctx.strokeStyle = amber
        ctx.lineWidth = 2
        ctx.stroke()
        let deg = (Math.abs(diff) * 180) / Math.PI
        if (deg > 180) deg = 360 - deg
        const mid = start + diff / 2
        drawLabel(pxToX(bx + Math.cos(mid) * (radius + 22)), pxToY(by + Math.sin(mid) * (radius + 22)), `${fmtNum(deg, 1)}°`, amber)
      }
      ctx.restore()
    }

    // points
    for (const point of points.values()) {
      const px = mapX(point.x)
      const py = mapY(point.y)
      const isSelected = selectedPoint === point.id
      const isPending = pending.includes(point.id)
      if (isSelected || isPending) {
        ctx.beginPath()
        ctx.arc(px, py, 10, 0, Math.PI * 2)
        ctx.fillStyle = accentColor
        ctx.globalAlpha = 0.18
        ctx.fill()
        ctx.globalAlpha = 1
      }
      ctx.beginPath()
      ctx.arc(px, py, 5.5, 0, Math.PI * 2)
      ctx.fillStyle = isSelected ? accentColor : panelColor
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = accentColor
      ctx.stroke()
      ctx.font = '600 12px Inter, system-ui, sans-serif'
      ctx.fillStyle = textColor
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(point.name, px + 8, py - 6)
    }
  }, [objects, points, viewport, size, theme, selectedPoint, pending])

  const localPoint = (event: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1)
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const x = viewport.xMin + (px / rect.width) * (viewport.xMax - viewport.xMin)
    const y = viewport.yMax - (py / rect.height) * (viewport.yMax - viewport.yMin)
    return { px, py, x, y, rect }
  }

  const hitPoint = (px: number, py: number, rect: DOMRect): GeoPoint | null => {
    let best: GeoPoint | null = null
    let bestDist = 14
    for (const point of points.values()) {
      const sx = ((point.x - viewport.xMin) / (viewport.xMax - viewport.xMin)) * rect.width
      const sy = ((viewport.yMax - point.y) / (viewport.yMax - viewport.yMin)) * rect.height
      const dist = Math.hypot(sx - px, sy - py)
      if (dist < bestDist) {
        bestDist = dist
        best = point
      }
    }
    return best
  }

  const addPoint = (x: number, y: number): GeoPoint => {
    const name = makeName([...points.values()].map((p) => p.name))
    const point: GeoPoint = { id: `geo-${counter.current++}-${Date.now().toString(36)}`, kind: 'point', name, x, y }
    return point
  }

  const handleCanvasClick = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'move') return
    const { px, py, x, y, rect } = localPoint(event)
    const hit = hitPoint(px, py, rect)
    const nextObjects = [...objects]

    const ensurePoint = (): string | null => {
      if (hit) return hit.id
      if (tool === 'point') {
        const p = addPoint(x, y)
        nextObjects.push(p)
        return p.id
      }
      const p = addPoint(x, y)
      nextObjects.push(p)
      return p.id
    }

    if (tool === 'point') {
      const p = addPoint(x, y)
      onChange([...objects, p])
      return
    }

    const need: Record<Exclude<GeoTool, 'move' | 'point'>, number> = {
      segment: 2,
      line: 2,
      circle: 2,
      triangle: 3,
      parallel: 3,
      perpendicular: 3,
      distance: 2,
      angle: 3,
    }
    const id = ensurePoint()
    if (!id) return
    const nextPending = [...pending, id]
    if (nextPending.length < need[tool]) {
      onChange(nextObjects)
      setPending(nextPending)
      return
    }
    const [a, b, c] = nextPending
    const id2 = `geo-${counter.current++}-${Date.now().toString(36)}`
    if (tool === 'segment') nextObjects.push({ id: id2, kind: 'segment', a, b })
    else if (tool === 'line') nextObjects.push({ id: id2, kind: 'line', a, b })
    else if (tool === 'circle') nextObjects.push({ id: id2, kind: 'circle', center: a, through: b })
    else if (tool === 'triangle') nextObjects.push({ id: id2, kind: 'triangle', a, b, c })
    else if (tool === 'parallel') nextObjects.push({ id: id2, kind: 'parallel', a, b, through: c })
    else if (tool === 'perpendicular') nextObjects.push({ id: id2, kind: 'perpendicular', a, b, through: c })
    else if (tool === 'distance') nextObjects.push({ id: id2, kind: 'distance', a, b })
    else if (tool === 'angle') nextObjects.push({ id: id2, kind: 'angle', a, b, c })
    onChange(nextObjects)
    setPending([])
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const { px, py, rect } = localPoint(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'move') {
      const hit = hitPoint(px, py, rect)
      if (hit) {
        setSelectedPoint(hit.id)
        dragRef.current = { type: 'point', pointerId: event.pointerId, pointId: hit.id, moved: false }
        return
      }
      setSelectedPoint(null)
      dragRef.current = {
        type: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        viewport: { ...viewport },
      }
    }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const { x, y, rect } = localPoint(event)
    if (drag.type === 'point') {
      drag.moved = true
      setDragging(true)
      onChange(
        objects.map((obj) =>
          obj.kind === 'point' && obj.id === drag.pointId
            ? { ...obj, x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) }
            : obj,
        ),
      )
      return
    }
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) > 3) {
      drag.moved = true
      setDragging(true)
    }
    if (drag.moved) {
      const xRange = drag.viewport.xMax - drag.viewport.xMin
      const yRange = drag.viewport.yMax - drag.viewport.yMin
      const shiftX = (dx / rect.width) * xRange
      const shiftY = (dy / rect.height) * yRange
      onViewport({
        xMin: drag.viewport.xMin - shiftX,
        xMax: drag.viewport.xMax - shiftX,
        yMin: drag.viewport.yMin + shiftY,
        yMax: drag.viewport.yMax + shiftY,
      })
    }
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!drag) {
      if (tool !== 'move') handleCanvasClick(event)
      return
    }
    if (drag.pointerId !== event.pointerId) return
    if (drag.type === 'pan' && !drag.moved) {
      handleCanvasClick(event)
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top
      const factor = event.deltaY < 0 ? 1 / 1.12 : 1.12
      const { xMin, xMax, yMin, yMax } = viewport
      const mx = xMin + (px / rect.width) * (xMax - xMin)
      const my = yMax - (py / rect.height) * (yMax - yMin)
      onViewport({
        xMin: mx - (mx - xMin) * factor,
        xMax: mx + (xMax - mx) * factor,
        yMin: my - (my - yMin) * factor,
        yMax: my + (yMax - my) * factor,
      })
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [viewport, onViewport])

  const zoomBy = (factor: number) => {
    const cx = (viewport.xMin + viewport.xMax) / 2
    const cy = (viewport.yMin + viewport.yMax) / 2
    onViewport({
      xMin: cx - (cx - viewport.xMin) * factor,
      xMax: cx + (viewport.xMax - cx) * factor,
      yMin: cy - (cy - viewport.yMin) * factor,
      yMax: cy + (viewport.yMax - cy) * factor,
    })
  }

  const resetView = () => {
    const aspect = size.w > 0 && size.h > 0 ? size.h / size.w : 0.65
    const halfX = 10
    const halfY = Math.min(12, Math.max(3, halfX * aspect))
    onViewport({ xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY })
  }

  const removeSelected = () => {
    if (!selectedPoint) return
    const next = objects.filter((obj) => {
      if (obj.id === selectedPoint) return false
      if (obj.kind === 'point') return true
      if ('a' in obj && obj.a === selectedPoint) return false
      if ('b' in obj && obj.b === selectedPoint) return false
      if ('c' in obj && obj.c === selectedPoint) return false
      if ('center' in obj && obj.center === selectedPoint) return false
      if ('through' in obj && obj.through === selectedPoint) return false
      return true
    })
    onChange(next)
    setSelectedPoint(null)
  }

  const clearAll = () => {
    onChange([])
    setPending([])
    setSelectedPoint(null)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedPoint) {
      event.preventDefault()
      removeSelected()
    }
    if (event.key === 'Escape') setPending([])
  }

  const pendingNames = pending.map((id) => points.get(id)?.name ?? '?')

  return (
    <div className="flex h-full min-h-0 flex-col" tabIndex={0} onKeyDown={handleKeyDown}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
              tool === item.id
                ? 'border-accent-text bg-accent-soft text-accent-text'
                : 'border-border bg-panel-2 text-text-2 hover:border-border-strong hover:text-text'
            }`}
            onClick={() => setTool(item.id)}
            aria-pressed={tool === item.id}
            title={t(item.labelKey as never)}
          >
            <Icon name={item.icon} size={14} />
            <span>{t(item.labelKey as never)}</span>
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          {selectedPoint && tool === 'move' && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={removeSelected}>
              <Icon name="trash" size={14} />
              {t('geoDeletePoint')}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll} disabled={objects.length === 0}>
            {t('geoClear')}
          </button>
        </span>
      </div>

      <div ref={wrapRef} className="relative min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-none ${dragging ? 'cursor-grabbing' : tool === 'move' ? 'cursor-default' : 'cursor-crosshair'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragRef.current = null
            setDragging(false)
          }}
          role="img"
          aria-label={t('geoCanvasAria')}
        />

        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[70%] rounded-lg border border-border bg-panel/92 px-2.5 py-1.5 text-[11.5px] leading-snug text-text-2 shadow-card backdrop-blur">
          {t(TOOL_HINTS[tool] as never)}
          {pendingNames.length > 0 && (
            <span className="ml-1 font-semibold text-text">({pendingNames.join(' → ')})</span>
          )}
        </div>

        <div className="absolute top-3 right-3 flex flex-col gap-1.5">
          <button type="button" className="icon-btn border border-border bg-panel shadow-card" onClick={() => zoomBy(1 / 1.25)} aria-label={t('graphZoomIn')} title={t('graphZoomIn')}>
            <Icon name="plus" size={16} />
          </button>
          <button type="button" className="icon-btn border border-border bg-panel shadow-card" onClick={() => zoomBy(1.25)} aria-label={t('graphZoomOut')} title={t('graphZoomOut')}>
            <span className="text-lg leading-none font-bold">−</span>
          </button>
          <button type="button" className="icon-btn border border-border bg-panel shadow-card" onClick={resetView} aria-label={t('graphResetView')} title={t('graphResetView')}>
            <Icon name="refresh" size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
