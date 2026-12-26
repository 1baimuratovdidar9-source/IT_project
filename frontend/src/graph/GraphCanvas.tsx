import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../ui'
import { useI18n } from '../i18n'
import { fmtNum, type ParsedExpression } from './engine'
import type { Viewport } from './model'

export interface PlotExpression {
  id: string
  input: string
  color: string
  visible: boolean
  parsed: ParsedExpression
}

interface Props {
  viewport: Viewport
  onViewport: (viewport: Viewport) => void
  expressions: PlotExpression[]
  scope: Record<string, number>
  picked: { exprId: string; x: number; y: number } | null
  onPick: (point: { exprId: string; x: number; y: number } | null) => void
  selectedId: string | null
  theme: string
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function resolveColor(color: string): string {
  const match = color.match(/^var\((--[^)]+)\)$/)
  return match ? cssVar(match[1]) : color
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
  const abs = Math.abs(value)
  if (abs >= 1e6 || (abs > 0 && abs < 1e-4)) return value.toExponential(1)
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3
  return String(Number(value.toFixed(digits))).replace('-', '−')
}

export default function GraphCanvas({ viewport, onViewport, expressions, scope, picked, onPick, selectedId, theme }: Props) {
  const { t } = useI18n()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean; viewport: Viewport } | null>(null)
  const [dragging, setDragging] = useState(false)

  // The live viewport moves inside the canvas during a gesture. The page receives it
  // when the gesture ends, so dragging and zooming do not re-render the whole page.
  const [live, setLive] = useState<Viewport>(viewport)
  const liveRef = useRef(live)
  const commitTimer = useRef<number | null>(null)

  const applyLive = useCallback((next: Viewport) => {
    liveRef.current = next
    setLive(next)
  }, [])

  useEffect(() => {
    if (dragRef.current) return
    liveRef.current = viewport
    setLive(viewport)
  }, [viewport])

  useEffect(
    () => () => {
      if (commitTimer.current) window.clearTimeout(commitTimer.current)
    },
    [],
  )

  const commitNow = useCallback(() => {
    if (commitTimer.current) {
      window.clearTimeout(commitTimer.current)
      commitTimer.current = null
    }
    onViewport(liveRef.current)
  }, [onViewport])

  const scheduleCommit = useCallback(() => {
    if (commitTimer.current) window.clearTimeout(commitTimer.current)
    commitTimer.current = window.setTimeout(() => {
      commitTimer.current = null
      onViewport(liveRef.current)
    }, 160)
  }, [onViewport])

  const visible = useMemo(
    () => expressions.filter((item) => item.parsed.ok && item.parsed.evaluator),
    [expressions],
  )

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

  const toPxX = useCallback(
    (x: number) => ((x - live.xMin) / (live.xMax - live.xMin)) * size.w,
    [live, size.w],
  )
  const toPxY = useCallback(
    (y: number) => ((live.yMax - y) / (live.yMax - live.yMin)) * size.h,
    [live, size.h],
  )

  /* ------------------------------------------------------------------ draw */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0 || size.h === 0) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const pixelWidth = Math.round(size.w * dpr)
    const pixelHeight = Math.round(size.h * dpr)
    // Resizing the canvas clears it. Do it only when the size really changes.
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)

    const { xMin, xMax, yMin, yMax } = live
    const xRange = xMax - xMin
    const yRange = yMax - yMin
    if (!(xRange > 0) || !(yRange > 0)) return
    const mapX = (x: number) => ((x - xMin) / xRange) * size.w
    const mapY = (y: number) => ((yMax - y) / yRange) * size.h

    const gridColor = cssVar('--grid-line')
    const axisColor = cssVar('--border-strong')
    const mutedColor = cssVar('--muted')
    const panelColor = cssVar('--panel')

    const xStep = niceStep(xRange, size.w)
    const yStep = niceStep(yRange, size.h)
    const xMinor = xStep / 5
    const yMinor = yStep / 5

    // minor grid
    ctx.lineWidth = 1
    ctx.strokeStyle = gridColor
    ctx.globalAlpha = 1
    const xStartMinor = Math.ceil(xMin / xMinor) * xMinor
    for (let x = xStartMinor; x <= xMax + xMinor * 0.001; x += xMinor) {
      const px = Math.round(mapX(x)) + 0.5
      ctx.beginPath()
      ctx.moveTo(px, 0)
      ctx.lineTo(px, size.h)
      ctx.stroke()
    }
    const yStartMinor = Math.ceil(yMin / yMinor) * yMinor
    for (let y = yStartMinor; y <= yMax + yMinor * 0.001; y += yMinor) {
      const py = Math.round(mapY(y)) + 0.5
      ctx.beginPath()
      ctx.moveTo(0, py)
      ctx.lineTo(size.w, py)
      ctx.stroke()
    }

    // axes
    ctx.strokeStyle = axisColor
    ctx.lineWidth = 1.4
    const axisY = mapY(0)
    const axisX = mapX(0)
    ctx.beginPath()
    ctx.moveTo(0, Math.round(axisY) + 0.5)
    ctx.lineTo(size.w, Math.round(axisY) + 0.5)
    ctx.moveTo(Math.round(axisX) + 0.5, 0)
    ctx.lineTo(Math.round(axisX) + 0.5, size.h)
    ctx.stroke()

    // tick labels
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
    // origin marker
    if (axisX > 10 && axisX < size.w - 10 && axisY > 10 && axisY < size.h - 10) {
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      ctx.fillText('0', axisX - 5, axisY + 4)
    }

    // curves
    for (const item of visible) {
      const evaluator = item.parsed.evaluator
      if (!evaluator) continue
      const color = resolveColor(item.color)
      const isSelected = selectedId === item.id
      ctx.strokeStyle = color
      ctx.lineWidth = isSelected ? 3.2 : 2.5
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      let penDown = false
      let prevY: number | null = null
      const stepPx = 1.5
      for (let px = -stepPx; px <= size.w + stepPx; px += stepPx) {
        const x = xMin + (px / size.w) * xRange
        const y = evaluator(x, scope)
        if (!Number.isFinite(y)) {
          penDown = false
          prevY = null
          continue
        }
        if (prevY !== null && Math.abs(y - prevY) > yRange * 1.6 && Math.sign(y) !== Math.sign(prevY)) {
          penDown = false
        }
        const py = mapY(y)
        if (!penDown) {
          ctx.moveTo(px, py)
          penDown = true
        } else {
          ctx.lineTo(px, py)
        }
        prevY = y
      }
      ctx.stroke()
    }

    // picked point marker
    if (picked) {
      const px = mapX(picked.x)
      const py = mapY(picked.y)
      const item = visible.find((expr) => expr.id === picked.exprId)
      ctx.beginPath()
      ctx.arc(px, py, 6.5, 0, Math.PI * 2)
      ctx.fillStyle = panelColor
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = item ? resolveColor(item.color) : axisColor
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(px, py, 2.2, 0, Math.PI * 2)
      ctx.fillStyle = item ? resolveColor(item.color) : axisColor
      ctx.fill()
    }
  }, [live, visible, scope, size, theme, selectedId, picked])

  /* --------------------------------------------------------------- pointer */
  const localPoint = (event: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const current = liveRef.current
    if (!rect) return { px: 0, py: 0, x: 0, y: 0 }
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const x = current.xMin + (px / rect.width) * (current.xMax - current.xMin)
    const y = current.yMax - (py / rect.height) * (current.yMax - current.yMin)
    return { px, py, x, y }
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (commitTimer.current) {
      window.clearTimeout(commitTimer.current)
      commitTimer.current = null
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      viewport: { ...liveRef.current },
    }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const drag = dragRef.current
    if (drag && drag.pointerId === event.pointerId) {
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
        applyLive({
          xMin: drag.viewport.xMin - shiftX,
          xMax: drag.viewport.xMax - shiftX,
          yMin: drag.viewport.yMin + shiftY,
          yMax: drag.viewport.yMax + shiftY,
        })
      }
      return
    }
    const { x, y } = localPoint(event)
    setHover({ x, y })
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!drag || drag.pointerId !== event.pointerId) return
    if (drag.moved) {
      commitNow()
      return
    }
    const current = liveRef.current
    const { px, py, x, y } = localPoint(event)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const xRange = current.xMax - current.xMin
    const yRange = current.yMax - current.yMin
    let best: { exprId: string; x: number; y: number; dist: number } | null = null
    for (const item of visible) {
      const evaluator = item.parsed.evaluator
      if (!evaluator) continue
      for (let ox = -26; ox <= 26; ox += 1) {
        const sx = px + ox
        const mx = current.xMin + (sx / rect.width) * xRange
        const my = evaluator(mx, scope)
        if (!Number.isFinite(my)) continue
        const sy = ((current.yMax - my) / yRange) * rect.height
        const dist = Math.hypot(ox, sy - py)
        if (dist < 14 && (!best || dist < best.dist)) {
          best = { exprId: item.id, x: mx, y: my, dist }
        }
      }
    }
    onPick(best ? { exprId: best.exprId, x: best.x, y: best.y } : null)
  }

  const handlePointerLeave = () => {
    if (!dragRef.current) setHover(null)
  }

  /* ------------------------------------------------------------- wheel zoom */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top
      const factor = event.deltaY < 0 ? 1 / 1.12 : 1.12
      const { xMin, xMax, yMin, yMax } = liveRef.current
      const mx = xMin + (px / rect.width) * (xMax - xMin)
      const my = yMax - (py / rect.height) * (yMax - yMin)
      applyLive({
        xMin: mx - (mx - xMin) * factor,
        xMax: mx + (xMax - mx) * factor,
        yMin: my - (my - yMin) * factor,
        yMax: my + (yMax - my) * factor,
      })
      scheduleCommit()
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [applyLive, scheduleCommit])

  const zoomBy = (factor: number) => {
    const current = liveRef.current
    const cx = (current.xMin + current.xMax) / 2
    const cy = (current.yMin + current.yMax) / 2
    const next = {
      xMin: cx - (cx - current.xMin) * factor,
      xMax: cx + (current.xMax - cx) * factor,
      yMin: cy - (cy - current.yMin) * factor,
      yMax: cy + (current.yMax - cy) * factor,
    }
    applyLive(next)
    commitNow()
  }

  const resetView = () => {
    const aspect = size.w > 0 && size.h > 0 ? size.h / size.w : 0.65
    const halfX = 10
    const halfY = Math.min(12, Math.max(3, halfX * aspect))
    const next = { xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY }
    applyLive(next)
    commitNow()
  }

  const pickedItem = picked ? visible.find((item) => item.id === picked.exprId) : null
  const pickedPos = picked && size.w > 0 ? { left: toPxX(picked.x), top: toPxY(picked.y) } : null

  return (
    <div ref={wrapRef} className="relative h-full w-full select-none">
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${dragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
        style={{ width: size.w || undefined, height: size.h || undefined }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null
          setDragging(false)
          commitNow()
        }}
        onPointerLeave={handlePointerLeave}
        role="img"
        aria-label={t('graphCanvasAria')}
      />

      {hover && !dragging && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-border bg-panel/92 px-2.5 py-1 font-mono text-[11px] text-text-2 shadow-card backdrop-blur">
          x = {fmtNum(hover.x, 2)} · y = {fmtNum(hover.y, 2)}
        </div>
      )}

      {picked && pickedPos && pickedItem && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] shadow-card"
          style={{
            left: Math.min(Math.max(pickedPos.left, 80), Math.max(80, size.w - 80)),
            top: Math.max(8, pickedPos.top - 46),
          }}
        >
          <div className="flex items-center gap-1.5 font-semibold text-text">
            <span className="size-2 rounded-full" style={{ background: pickedItem.color }} />
            {pickedItem.input}
          </div>
          <div className="mt-0.5 font-mono text-text-2">
            ({fmtNum(picked.x, 3)}; {fmtNum(picked.y, 3)})
          </div>
        </div>
      )}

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
  )
}
