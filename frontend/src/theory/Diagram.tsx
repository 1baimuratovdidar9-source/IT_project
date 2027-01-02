export interface TheoryDiagram {
  type: string
  params: Record<string, unknown>
}

const ACCENT = 'var(--accent)'
const INK = 'var(--text)'
const MUTED = 'var(--muted)'
const GRID = 'var(--border)'

export function Diagram({ diagram }: { diagram: TheoryDiagram }) {
  const p = diagram.params || {}
  const num = (key: string, fallback: number) => {
    const value = Number(p[key])
    return Number.isFinite(value) ? value : fallback
  }
  const labelText = typeof p.label === 'string' ? p.label : ''

  if (diagram.type === 'number_line') {
    const min = num('min', 0)
    const max = num('max', 10)
    const step = num('step', 1)
    const points = Array.isArray(p.points) ? (p.points as { value: number; label?: string }[]) : []
    const x = (v: number) => 30 + ((v - min) / (max - min || 1)) * 300
    const ticks: number[] = []
    if ((max - min) / step <= 20) {
      for (let v = min; v <= max; v += step) ticks.push(v)
    }
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 150" role="img" aria-label={labelText || diagram.type}>
        <line x1="20" y1="100" x2="345" y2="100" stroke={MUTED} strokeWidth="2" />
        <path d="M345 100 l-10 -5 v10 z" fill={MUTED} />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={x(v)} y1="94" x2={x(v)} y2="106" stroke={MUTED} strokeWidth="2" />
            <text x={x(v)} y="126" textAnchor="middle" fontSize="12" fill={MUTED}>{v}</text>
          </g>
        ))}
        {points.map((pt, i) => (
          <g key={i}>
            <circle cx={x(pt.value)} cy="100" r="5" fill={ACCENT} />
            <text x={x(pt.value)} y="80" textAnchor="middle" fontSize="13" fill={INK}>{pt.label ?? pt.value}</text>
          </g>
        ))}
      </svg>
    )
  }

  if (diagram.type === 'fraction_bar') {
    const parts = Math.max(1, num('parts', 4))
    const filled = Math.max(0, Math.min(parts, num('filled', 1)))
    const w = 300 / parts
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 140" role="img" aria-label={labelText || diagram.type}>
        {Array.from({ length: parts }, (_, i) => (
          <rect
            key={i}
            x={30 + i * w}
            y="40"
            width={w}
            height="50"
            fill={i < filled ? ACCENT : 'none'}
            fillOpacity={i < filled ? 0.85 : 1}
            stroke={INK}
            strokeWidth="1.2"
          />
        ))}
        <text x="180" y="120" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'rectangle') {
    const width = num('width', 4)
    const height = num('height', 3)
    const scale = Math.min(260 / width, 100 / height)
    const w = width * scale
    const h = height * scale
    const x0 = (360 - w) / 2
    const y0 = 30 + (100 - h) / 2
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 160" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={w} height={h} fill={ACCENT} fillOpacity="0.15" stroke={ACCENT} strokeWidth="2" />
        <text x={180} y="150" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'right_triangle') {
    const a = num('a', 3)
    const b = num('b', 4)
    const scale = Math.min(230 / a, 100 / b)
    const aw = a * scale
    const bh = b * scale
    const x0 = 60
    const y0 = 125
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 160" role="img" aria-label={labelText || diagram.type}>
        <polygon
          points={`${x0},${y0} ${x0 + aw},${y0} ${x0},${y0 - bh}`}
          fill={ACCENT}
          fillOpacity="0.15"
          stroke={ACCENT}
          strokeWidth="2"
        />
        <rect x={x0} y={y0 - 12} width="12" height="12" fill="none" stroke={MUTED} strokeWidth="1.5" />
        <text x={x0 + aw / 2} y={y0 + 20} textAnchor="middle" fontSize="13" fill={INK}>{a}</text>
        <text x={x0 - 12} y={y0 - bh / 2} textAnchor="middle" fontSize="13" fill={INK}>{b}</text>
        <text x="180" y="152" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'cuboid') {
    const a = num('a', 3)
    const b = num('b', 4)
    const c = num('c', 5)
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <polygon points="80,70 220,70 250,40 110,40" fill={ACCENT} fillOpacity="0.12" stroke={ACCENT} strokeWidth="2" />
        <rect x="80" y="70" width="140" height="80" fill={ACCENT} fillOpacity="0.2" stroke={ACCENT} strokeWidth="2" />
        <polygon points="220,70 250,40 250,120 220,150" fill={ACCENT} fillOpacity="0.1" stroke={ACCENT} strokeWidth="2" />
        <line x1="110" y1="40" x2="110" y2="120" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="110" y1="120" x2="250" y2="120" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="110" y1="120" x2="80" y2="150" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <text x="150" y="168" textAnchor="middle" fontSize="14" fill={INK}>{labelText || `${a} · ${b} · ${c}`}</text>
      </svg>
    )
  }

  if (diagram.type === 'bar_chart') {
    const bars = Array.isArray(p.bars) ? (p.bars as { label: string; value: number }[]) : []
    const maxValue = Math.max(1, ...bars.map((bar) => bar.value))
    const slot = 300 / Math.max(1, bars.length)
    const barW = Math.min(50, slot * 0.6)
    const unit = typeof p.unit === 'string' ? p.unit : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 190" role="img" aria-label={unit || diagram.type}>
        <line x1="25" y1="150" x2="340" y2="150" stroke={MUTED} strokeWidth="2" />
        {bars.map((bar, i) => {
          const h = (bar.value / maxValue) * 110
          const x = 30 + i * slot + (slot - barW) / 2
          return (
            <g key={i}>
              <rect x={x} y={150 - h} width={barW} height={h} fill={ACCENT} fillOpacity="0.8" rx="3" />
              <text x={x + barW / 2} y={144 - h} textAnchor="middle" fontSize="13" fill={INK}>{bar.value}</text>
              <text x={x + barW / 2} y={170} textAnchor="middle" fontSize="13" fill={MUTED}>{bar.label}</text>
            </g>
          )
        })}
        {unit && <text x="340" y="24" textAnchor="end" fontSize="12" fill={MUTED}>{unit}</text>}
      </svg>
    )
  }

  if (diagram.type === 'balance') {
    const left = typeof p.left === 'string' ? p.left : ''
    const right = typeof p.right === 'string' ? p.right : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <line x1="180" y1="42" x2="180" y2="140" stroke={MUTED} strokeWidth="3" />
        <path d="M144 156 L180 132 L216 156 Z" fill={ACCENT} fillOpacity="0.22" stroke={ACCENT} strokeWidth="2" />
        <line x1="50" y1="42" x2="310" y2="42" stroke={ACCENT} strokeWidth="4" strokeLinecap="round" />
        <circle cx="180" cy="42" r="5.5" fill={ACCENT} />
        <line x1="66" y1="42" x2="66" y2="72" stroke={MUTED} strokeWidth="1.5" />
        <path d="M36 72 H96 L88 94 H44 Z" fill={ACCENT} fillOpacity="0.16" stroke={ACCENT} strokeWidth="2" />
        <text x="66" y="116" textAnchor="middle" fontSize="14" fill={INK}>{left}</text>
        <line x1="294" y1="42" x2="294" y2="72" stroke={MUTED} strokeWidth="1.5" />
        <path d="M264 72 H324 L316 94 H272 Z" fill={ACCENT} fillOpacity="0.16" stroke={ACCENT} strokeWidth="2" />
        <text x="294" y="116" textAnchor="middle" fontSize="14" fill={INK}>{right}</text>
        {labelText && <text x="180" y="174" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'square_area') {
    const al = typeof p.a === 'string' ? p.a : 'a'
    const bl = typeof p.b === 'string' ? p.b : 'b'
    const unit = 32
    const av = 3
    const bv = 2
    const side = (av + bv) * unit
    const x0 = (360 - side) / 2
    const y0 = 22
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 210" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={av * unit} height={av * unit} fill={ACCENT} fillOpacity="0.75" />
        <rect x={x0 + av * unit} y={y0} width={bv * unit} height={av * unit} fill={ACCENT} fillOpacity="0.32" />
        <rect x={x0} y={y0 + av * unit} width={av * unit} height={bv * unit} fill={ACCENT} fillOpacity="0.32" />
        <rect x={x0 + av * unit} y={y0 + av * unit} width={bv * unit} height={bv * unit} fill={ACCENT} fillOpacity="0.14" />
        <rect x={x0} y={y0} width={side} height={side} fill="none" stroke={INK} strokeWidth="1.6" />
        <text x={x0 + (av * unit) / 2} y={y0 + (av * unit) / 2 + 5} textAnchor="middle" fontSize="17" fontWeight="600" fill="#fff">{al}²</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + (av * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{al}{bl}</text>
        <text x={x0 + (av * unit) / 2} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{al}{bl}</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{bl}²</text>
        <text x={x0 + (av * unit) / 2} y={y0 + side + 18} textAnchor="middle" fontSize="13" fill={MUTED}>{al}</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + side + 18} textAnchor="middle" fontSize="13" fill={MUTED}>{bl}</text>
        <text x={x0 - 12} y={y0 + (av * unit) / 2 + 5} textAnchor="end" fontSize="13" fill={MUTED}>{al}</text>
        <text x={x0 - 12} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="end" fontSize="13" fill={MUTED}>{bl}</text>
        {labelText && <text x="180" y="204" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'area_model') {
    const al = typeof p.a === 'string' ? p.a : 'a'
    const bl = typeof p.b === 'string' ? p.b : 'b'
    const cl = typeof p.c === 'string' ? p.c : 'c'
    const h = 84
    const wb = 100
    const wc = 140
    const x0 = (360 - (wb + wc)) / 2
    const y0 = 40
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={wb} height={h} fill={ACCENT} fillOpacity="0.62" />
        <rect x={x0 + wb} y={y0} width={wc} height={h} fill={ACCENT} fillOpacity="0.24" />
        <rect x={x0} y={y0} width={wb + wc} height={h} fill="none" stroke={INK} strokeWidth="1.6" />
        <line x1={x0 + wb} y1={y0} x2={x0 + wb} y2={y0 + h} stroke={INK} strokeWidth="1.2" />
        <text x={x0 + wb / 2} y={y0 + h / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="600" fill="#fff">{al}{bl}</text>
        <text x={x0 + wb + wc / 2} y={y0 + h / 2 + 5} textAnchor="middle" fontSize="16" fill={INK}>{al}{cl}</text>
        <text x={x0 + wb / 2} y={y0 - 10} textAnchor="middle" fontSize="14" fill={MUTED}>{bl}</text>
        <text x={x0 + wb + wc / 2} y={y0 - 10} textAnchor="middle" fontSize="14" fill={MUTED}>{cl}</text>
        <text x={x0 - 12} y={y0 + h / 2 + 5} textAnchor="end" fontSize="15" fill={ACCENT}>{al}</text>
        {labelText && <text x="180" y="164" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'route') {
    const left = typeof p.left === 'string' ? p.left : ''
    const right = typeof p.right === 'string' ? p.right : ''
    const distance = typeof p.distance === 'string' ? p.distance : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 170" role="img" aria-label={labelText || diagram.type}>
        <line x1="40" y1="86" x2="320" y2="86" stroke={MUTED} strokeWidth="2.5" strokeDasharray="2 6" strokeLinecap="round" />
        <circle cx="40" cy="86" r="7" fill={ACCENT} />
        <circle cx="320" cy="86" r="7" fill={ACCENT} />
        <path d="M100 78 L128 86 L100 94 Z" fill={ACCENT} />
        <path d="M260 78 L232 86 L260 94 Z" fill={ACCENT} />
        <text x="40" y="64" textAnchor="middle" fontSize="13" fill={INK}>{left}</text>
        <text x="320" y="64" textAnchor="middle" fontSize="13" fill={INK}>{right}</text>
        <line x1="40" y1="124" x2="320" y2="124" stroke={INK} strokeWidth="1.4" />
        <line x1="40" y1="116" x2="40" y2="132" stroke={INK} strokeWidth="1.4" />
        <line x1="320" y1="116" x2="320" y2="132" stroke={INK} strokeWidth="1.4" />
        <text x="180" y="118" textAnchor="middle" fontSize="14" fill={INK}>{distance}</text>
        {labelText && <text x="180" y="156" textAnchor="middle" fontSize="12" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'coordinate_plane') {
    const size = Math.max(1, num('size', 5))
    const points = Array.isArray(p.points) ? (p.points as { x: number; y: number; label?: string }[]) : []
    const scale = 130 / size
    const cx = 170
    const cy = 160
    const mapX = (v: number) => cx + v * scale
    const mapY = (v: number) => cy - v * scale
    const grid: number[] = []
    for (let v = -size; v <= size; v += 1) grid.push(v)
    return (
      <svg className="block h-auto w-full" viewBox="0 0 340 320" role="img" aria-label={diagram.type}>
        {grid.map((v) => (
          <g key={v}>
            <line x1={mapX(v)} y1={mapY(-size)} x2={mapX(v)} y2={mapY(size)} stroke={GRID} strokeWidth="1" />
            <line x1={mapX(-size)} y1={mapY(v)} x2={mapX(size)} y2={mapY(v)} stroke={GRID} strokeWidth="1" />
          </g>
        ))}
        <line x1={mapX(-size)} y1={cy} x2={mapX(size)} y2={cy} stroke={MUTED} strokeWidth="2" />
        <line x1={cx} y1={mapY(-size)} x2={cx} y2={mapY(size)} stroke={MUTED} strokeWidth="2" />
        <text x={mapX(size) - 4} y={cy + 18} textAnchor="end" fontSize="12" fill={MUTED}>x</text>
        <text x={cx + 10} y={mapY(size) + 12} fontSize="12" fill={MUTED}>y</text>
        {(Array.isArray(p.lines) ? (p.lines as { k: number; b: number; label?: string }[]) : []).map((line, idx) => {
          const k = Number(line.k)
          const b = Number(line.b)
          const ends: [number, number][] = []
          const consider = (x: number, y: number) => {
            if (Math.abs(y) <= size + 1e-6 && x >= -size - 1e-6 && x <= size + 1e-6) ends.push([x, y])
          }
          consider(-size, k * -size + b)
          consider(size, k * size + b)
          if (k !== 0) {
            for (const y of [-size, size]) consider((y - b) / k, y)
          }
          const unique = ends.filter((pt, i) => ends.findIndex((q) => Math.abs(q[0] - pt[0]) < 1e-6 && Math.abs(q[1] - pt[1]) < 1e-6) === i)
          if (unique.length < 2) return null
          const [p1, p2] = unique
          const color = idx % 2 === 0 ? ACCENT : 'var(--blue)'
          return (
            <g key={`line-${idx}`}>
              <line x1={mapX(p1[0])} y1={mapY(p1[1])} x2={mapX(p2[0])} y2={mapY(p2[1])} stroke={color} strokeWidth="2.2" strokeLinecap="round" />
              {line.label && (
                <text x={mapX(p2[0]) - 6} y={mapY(p2[1]) - 6} textAnchor="end" fontSize="11" fill={color}>{line.label}</text>
              )}
            </g>
          )
        })}
        {grid
          .filter((v) => v !== 0 && v % Math.max(1, Math.round(size / 5)) === 0)
          .map((v) => (
            <g key={`t${v}`}>
              <text x={mapX(v)} y={cy + 15} textAnchor="middle" fontSize="10" fill={MUTED}>{v}</text>
              <text x={cx - 8} y={mapY(v) + 4} textAnchor="end" fontSize="10" fill={MUTED}>{v}</text>
            </g>
          ))}
        {points.map((pt, i) => (
          <g key={i}>
            <circle cx={mapX(pt.x)} cy={mapY(pt.y)} r="5" fill={ACCENT} />
            <text
              x={mapX(pt.x) + (pt.x < 0 ? -8 : 8)}
              y={mapY(pt.y) + (pt.y < 0 ? 16 : -8)}
              textAnchor={pt.x < 0 ? 'end' : 'start'}
              fontSize="12"
              fill={INK}
            >
              {pt.label ?? `(${pt.x}; ${pt.y})`}
            </text>
          </g>
        ))}
      </svg>
    )
  }

  if (diagram.type === 'function_graph') {
    const xmin = num('xmin', -4)
    const xmax = num('xmax', 4)
    const ymin = num('ymin', -4)
    const ymax = num('ymax', 4)
    const left = 28
    const right = 332
    const top = 16
    const bottom = 196
    const mapX = (v: number) => left + ((v - xmin) / (xmax - xmin || 1)) * (right - left)
    const mapY = (v: number) => bottom - ((v - ymin) / (ymax - ymin || 1)) * (bottom - top)
    const fns = Array.isArray(p.fns)
      ? (p.fns as { fn: string; [key: string]: unknown; label?: string }[])
      : []
    const evalFn = (spec: { fn: string; [key: string]: unknown }, x: number): number | null => {
      const k = Number(spec.k ?? 1)
      const a = Number(spec.a ?? 1)
      const b = Number(spec.b ?? 0)
      const c = Number(spec.c ?? 0)
      const base = Number(spec.base ?? 2)
      switch (spec.fn) {
        case 'linear':
          return k * x + b
        case 'quadratic':
          return a * x * x + b * x + c
        case 'cubic':
          return a * x * x * x + b
        case 'inverse':
          return Math.abs(x) < 1e-6 ? null : k / x
        case 'exp':
          return Math.pow(base, x)
        case 'log':
          return x > 0 ? Math.log(x) / Math.log(base) : null
        case 'sqrt':
          return x >= 0 ? Math.sqrt(x) * k : null
        case 'sin':
          return a * Math.sin(x)
        case 'cos':
          return a * Math.cos(x)
        case 'abs':
          return Math.abs(x) * k + b
        case 'const':
          return c
        default:
          return null
      }
    }
    const gridValues = (from: number, to: number) => {
      const list: number[] = []
      if (to - from > 16) return list
      for (let v = Math.ceil(from); v <= to; v += 1) list.push(v)
      return list
    }
    const points = Array.isArray(p.points) ? (p.points as { x: number; y: number; label?: string }[]) : []
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 234" role="img" aria-label={labelText || diagram.type}>
        <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" stroke={GRID} strokeWidth="1" rx="4" />
        {gridValues(xmin, xmax).map((v) => (
          <line key={`gx${v}`} x1={mapX(v)} y1={top} x2={mapX(v)} y2={bottom} stroke={GRID} strokeWidth="1" />
        ))}
        {gridValues(ymin, ymax).map((v) => (
          <line key={`gy${v}`} x1={left} y1={mapY(v)} x2={right} y2={mapY(v)} stroke={GRID} strokeWidth="1" />
        ))}
        {xmin <= 0 && xmax >= 0 && (
          <line x1={mapX(0)} y1={top} x2={mapX(0)} y2={bottom} stroke={MUTED} strokeWidth="2" />
        )}
        {ymin <= 0 && ymax >= 0 && (
          <line x1={left} y1={mapY(0)} x2={right} y2={mapY(0)} stroke={MUTED} strokeWidth="2" />
        )}
        {xmin < 0 && xmax > 0 && (
          <text x={right} y={mapY(0) + 14} textAnchor="end" fontSize="11" fill={MUTED}>x</text>
        )}
        {ymin < 0 && ymax > 0 && (
          <text x={mapX(0) + 8} y={top + 10} fontSize="11" fill={MUTED}>y</text>
        )}
        {fns.map((spec, idx) => {
          const color = idx % 2 === 0 ? ACCENT : 'var(--blue)'
          const samples = 220
          const segments: [number, number][][] = []
          let current: [number, number][] = []
          let lastInRange: [number, number] | null = null
          for (let i = 0; i <= samples; i += 1) {
            const x = xmin + ((xmax - xmin) * i) / samples
            const y = evalFn(spec, x)
            if (y === null || !Number.isFinite(y)) {
              if (current.length > 1) segments.push(current)
              current = []
              continue
            }
            if (y < ymin || y > ymax) {
              if (current.length > 1) segments.push(current)
              current = []
              continue
            }
            current.push([x, y])
            lastInRange = [x, y]
          }
          if (current.length > 1) segments.push(current)
          return (
            <g key={`fn${idx}`}>
              {segments.map((seg, si) => (
                <polyline
                  key={si}
                  points={seg.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {spec.label && lastInRange && (
                <text
                  x={Math.min(mapX(lastInRange[0]) + 4, right - 4)}
                  y={Math.max(mapY(lastInRange[1]) - 6, top + 12)}
                  textAnchor="end"
                  fontSize="11"
                  fill={color}
                >
                  {spec.label}
                </text>
              )}
            </g>
          )
        })}
        {points.map((pt, i) => (
          <g key={`pt${i}`}>
            <circle cx={mapX(pt.x)} cy={mapY(pt.y)} r="4.5" fill={INK} />
            {pt.label && (
              <text x={mapX(pt.x) + (pt.x > (xmin + xmax) / 2 ? -8 : 8)} y={mapY(pt.y) - 8} textAnchor={pt.x > (xmin + xmax) / 2 ? 'end' : 'start'} fontSize="11" fill={INK}>
                {pt.label}
              </text>
            )}
          </g>
        ))}
        {labelText && <SvgCaption text={labelText} y={228} />}
      </svg>
    )
  }

  if (diagram.type === 'unit_circle') {
    const angle = num('angle', 30)
    const rad = (angle * Math.PI) / 180
    const cx = 180
    const cy = 128
    const r = 86
    const px = cx + Math.cos(rad) * r
    const py = cy - Math.sin(rad) * r
    const arcR = 26
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 270" role="img" aria-label={labelText || diagram.type}>
        <line x1={cx - r - 20} y1={cy} x2={cx + r + 20} y2={cy} stroke={MUTED} strokeWidth="1.6" />
        <line x1={cx} y1={cy - r - 18} x2={cx} y2={cy + r + 18} stroke={MUTED} strokeWidth="1.6" />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={ACCENT} strokeWidth="2" />
        <line x1={cx} y1={cy} x2={px} y2={py} stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" />
        <line x1={px} y1={py} x2={px} y2={cy} stroke="var(--blue)" strokeWidth="1.6" strokeDasharray="4 4" />
        <line x1={cx} y1={cy} x2={px} y2={cy} stroke="var(--blue)" strokeWidth="1.6" strokeDasharray="4 4" />
        <path d={`M ${cx + arcR} ${cy} A ${arcR} ${arcR} 0 0 0 ${cx + Math.cos(rad) * arcR} ${cy - Math.sin(rad) * arcR}`} fill="none" stroke={INK} strokeWidth="1.6" />
        <circle cx={px} cy={py} r="5" fill={ACCENT} />
        <text x={cx + arcR + 8} y={cy - 8} fontSize="12" fill={INK}>{angle}°</text>
        <text x={(cx + px) / 2} y={py - 8} textAnchor="middle" fontSize="12" fill={INK}>sin α</text>
        <text x={(cx + px) / 2} y={cy + 18} textAnchor="middle" fontSize="12" fill="var(--blue)">cos α</text>
        <text x={cx + 10} y={cy - r - 6} fontSize="11" fill={MUTED}>1</text>
        <text x={cx + r + 6} y={cy - 8} fontSize="11" fill={MUTED}>1</text>
        {labelText && <SvgCaption text={labelText} y={260} />}
      </svg>
    )
  }

  if (diagram.type === 'tangent_line') {
    const a = num('a', 1)
    const x0 = num('x0', 1)
    const xmin = -3
    const xmax = 3
    const ymin = num('ymin', -1)
    const ymax = num('ymax', 9)
    const left = 34
    const right = 340
    const top = 16
    const bottom = 196
    const mapX = (v: number) => left + ((v - xmin) / (xmax - xmin)) * (right - left)
    const mapY = (v: number) => bottom - ((v - ymin) / (ymax - ymin || 1)) * (bottom - top)
    const y0 = a * x0 * x0
    const slope = 2 * a * x0
    const curve: [number, number][] = []
    for (let i = 0; i <= 120; i += 1) {
      const x = xmin + ((xmax - xmin) * i) / 120
      const y = a * x * x
      if (y >= ymin && y <= ymax) curve.push([x, y])
    }
    const tangentEnds: [number, number][] = []
    for (const x of [xmin, xmax]) {
      const y = slope * (x - x0) + y0
      if (y >= ymin && y <= ymax) tangentEnds.push([x, y])
    }
    if (slope !== 0) {
      for (const y of [ymin, ymax]) {
        const x = x0 + (y - y0) / slope
        if (x > xmin && x < xmax) tangentEnds.push([x, y])
      }
    }
    const uniqueEnds = tangentEnds.filter(
      (pt, i) => tangentEnds.findIndex((q) => Math.abs(q[0] - pt[0]) < 1e-6 && Math.abs(q[1] - pt[1]) < 1e-6) === i,
    )
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 234" role="img" aria-label={labelText || diagram.type}>
        <line x1={left} y1={mapY(0)} x2={right} y2={mapY(0)} stroke={MUTED} strokeWidth="2" />
        <line x1={mapX(0)} y1={top} x2={mapX(0)} y2={bottom} stroke={MUTED} strokeWidth="2" />
        <polyline
          points={curve.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(' ')}
          fill="none"
          stroke={ACCENT}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {uniqueEnds.length >= 2 && (
          <line
            x1={mapX(uniqueEnds[0][0])}
            y1={mapY(uniqueEnds[0][1])}
            x2={mapX(uniqueEnds[1][0])}
            y2={mapY(uniqueEnds[1][1])}
            stroke="var(--blue)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        )}
        <circle cx={mapX(x0)} cy={mapY(y0)} r="5" fill={INK} />
        <text x={mapX(x0) + 8} y={mapY(y0) - 8} fontSize="12" fill={INK}>
          {`x₀ = ${x0}`}
        </text>
        <text x={right} y={top + 12} textAnchor="end" fontSize="11.5" fill="var(--blue)">
          {`k = ${slope}`}
        </text>
        {labelText && <SvgCaption text={labelText} y={228} />}
      </svg>
    )
  }

  if (diagram.type === 'area_under_curve') {
    const a = num('a', 0)
    const b = num('b', 2)
    const xmin = num('xmin', -0.5)
    const xmax = num('xmax', 3)
    const ymin = num('ymin', -0.5)
    const ymax = num('ymax', 9)
    const left = 34
    const right = 340
    const top = 16
    const bottom = 196
    const mapX = (v: number) => left + ((v - xmin) / (xmax - xmin || 1)) * (right - left)
    const mapY = (v: number) => bottom - ((v - ymin) / (ymax - ymin || 1)) * (bottom - top)
    const curve: [number, number][] = []
    for (let i = 0; i <= 120; i += 1) {
      const x = xmin + ((xmax - xmin) * i) / 120
      const y = x * x
      if (y >= ymin && y <= ymax) curve.push([x, y])
    }
    const shade: [number, number][] = []
    const steps = 60
    for (let i = 0; i <= steps; i += 1) {
      const x = a + ((b - a) * i) / steps
      shade.push([x, x * x])
    }
    const shadePath = [
      `${mapX(a)},${mapY(0)}`,
      ...shade.map(([x, y]) => `${mapX(x)},${mapY(y)}`),
      `${mapX(b)},${mapY(0)}`,
    ].join(' ')
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 234" role="img" aria-label={labelText || diagram.type}>
        <line x1={left} y1={mapY(0)} x2={right} y2={mapY(0)} stroke={MUTED} strokeWidth="2" />
        <line x1={mapX(0)} y1={top} x2={mapX(0)} y2={bottom} stroke={MUTED} strokeWidth="2" />
        <polygon points={shadePath} fill={ACCENT} fillOpacity="0.25" />
        <polyline
          points={curve.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(' ')}
          fill="none"
          stroke={ACCENT}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line x1={mapX(a)} y1={mapY(0)} x2={mapX(a)} y2={mapY(a * a)} stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1={mapX(b)} y1={mapY(0)} x2={mapX(b)} y2={mapY(b * b)} stroke="var(--blue)" strokeWidth="1.5" strokeDasharray="4 4" />
        <text x={mapX(a)} y={mapY(0) + 16} textAnchor="middle" fontSize="12" fill="var(--blue)">{`a = ${a}`}</text>
        <text x={mapX(b)} y={mapY(0) + 16} textAnchor="middle" fontSize="12" fill="var(--blue)">{`b = ${b}`}</text>
        <text x={right} y={top + 12} textAnchor="end" fontSize="11.5" fill={INK}>y = x²</text>
        {labelText && <SvgCaption text={labelText} y={228} />}
      </svg>
    )
  }

  if (diagram.type === 'tree_diagram') {
    const root = typeof p.root === 'string' ? p.root : ''
    const branches = Array.isArray(p.branches)
      ? (p.branches as { label: string; probability?: string; children?: { label: string; probability?: string }[] }[])
      : []
    const n = Math.max(1, branches.length)
    const rowH = 180 / Math.max(1, n)
    const midY = (i: number) => 28 + rowH * (i + 0.5)
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 230" role="img" aria-label={labelText || diagram.type}>
        <circle cx="48" cy="110" r="7" fill={ACCENT} />
        <text x="48" y="132" textAnchor="middle" fontSize="12" fill={INK}>{root}</text>
        {branches.map((branch, i) => {
          const my = midY(i)
          return (
            <g key={`br${i}`}>
              <line x1="55" y1="110" x2="154" y2={my} stroke={MUTED} strokeWidth="1.4" />
              <circle cx="160" cy={my} r="6" fill={ACCENT} fillOpacity="0.8" />
              <text x="142" y={my - 8} textAnchor="middle" fontSize="11" fill={MUTED}>{branch.probability || ''}</text>
              <text x="160" y={my + 20} textAnchor="middle" fontSize="12" fill={INK}>{branch.label}</text>
            </g>
          )
        })}
        {branches.map((branch, i) => {
          const my = midY(i)
          const kids = branch.children || []
          const m = kids.length
          return kids.map((kid, j) => {
            const spread = Math.min(34, 120 / Math.max(1, m))
            const cy = Math.max(16, Math.min(196, my + (j - (m - 1) / 2) * spread))
            return (
              <g key={`kid${i}-${j}`}>
                <line x1="166" y1={my} x2="284" y2={cy} stroke={MUTED} strokeWidth="1.4" />
                <circle cx="292" cy={cy} r="5.5" fill="var(--blue)" />
                <text x="262" y={cy - 8} textAnchor="middle" fontSize="11" fill={MUTED}>{kid.probability || ''}</text>
                <text x="296" y={cy + 4} fontSize="11" fill={INK}>{kid.label}</text>
              </g>
            )
          })
        })}
        {labelText && <SvgCaption text={labelText} y={222} />}
      </svg>
    )
  }

  return null
}

function SvgCaption({ text, y }: { text: string; y: number }) {
  const words = text.split(' ')
  const lines: string[] = ['']
  for (const word of words) {
    const last = lines[lines.length - 1]
    if (last && (last + ' ' + word).length > 46) lines.push(word)
    else lines[lines.length - 1] = last ? `${last} ${word}` : word
  }
  const shown = lines.slice(0, 2)
  if (lines.length > 2) shown[1] = shown[1].slice(0, 43).trimEnd() + '…'
  return (
    <>
      {shown.map((line, i) => (
        <text key={i} x="180" y={y - (shown.length - 1 - i) * 14} textAnchor="middle" fontSize="12" fill={MUTED}>
          {line}
        </text>
      ))}
    </>
  )
}
