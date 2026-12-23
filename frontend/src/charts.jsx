export function Sparkline({ data, height = 44, color = 'var(--accent)' }) {
  const values = data && data.length ? data : [0, 0]
  const max = Math.max(1, ...values)
  const W = 200
  const H = 44
  const pad = 4
  const step = (W - pad * 2) / Math.max(1, values.length - 1)
  const pts = values.map((v, i) => [pad + i * step, H - pad - (v / max) * (H - pad * 2)])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${W - pad} ${H} L${pad} ${H} Z`
  const id = `sp-${values.length}-${Math.round(max * 100)}`
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function ComboChart({ daily }) {
  const W = 660
  const H = 250
  const L = 34
  const R = 40
  const T = 18
  const B = 34
  const innerW = W - L - R
  const innerH = H - T - B
  const n = daily.length || 1
  const maxAtt = Math.max(4, ...daily.map((d) => d.attempts))
  const step = innerW / n
  const barW = Math.min(20, step * 0.44)
  const x = (i) => L + step * i + step / 2
  const yAtt = (v) => T + innerH - (v / maxAtt) * innerH
  const yAcc = (v) => T + innerH - v * innerH
  const pts = daily.map((d, i) => (d.accuracy == null ? null : [x(i), yAcc(d.accuracy)])).filter(Boolean)
  const linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const ticks = [0, 0.5, 1]
  const midTick = Math.round(maxAtt / 2)

  return (
    <svg className="combo" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Активность и точность по дням">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={T + innerH * (1 - t)} y2={T + innerH * (1 - t)} stroke="var(--grid-line)" strokeWidth="1" />
          <text x={L - 8} y={T + innerH * (1 - t) + 4} textAnchor="end" className="chart-tick">{Math.round(maxAtt * t)}</text>
          <text x={W - R + 8} y={T + innerH * (1 - t) + 4} textAnchor="start" className="chart-tick">{Math.round(100 * t)}%</text>
        </g>
      ))}
      <text x={L - 8} y={T - 6} textAnchor="end" className="chart-tick">поп.</text>
      <text x={W - R + 8} y={T - 6} textAnchor="start" className="chart-tick">точн.</text>
      {daily.map((d, i) => {
        const h = innerH - (yAtt(d.attempts) - T)
        return d.attempts > 0 ? (
          <rect key={d.date} x={x(i) - barW / 2} y={yAtt(d.attempts)} width={barW} height={Math.max(2, h)} rx="4" fill="var(--blue)" opacity="0.32" />
        ) : null
      })}
      {pts.length > 1 && <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3.6" fill="var(--panel)" stroke="var(--accent)" strokeWidth="2.2" />
      ))}
      {daily.map((d, i) =>
        i % 2 === 0 ? (
          <text key={d.date} x={x(i)} y={H - 10} textAnchor="middle" className="chart-tick">{d.label}</text>
        ) : null,
      )}
      <text x={L} y={T + 12} className="chart-tick" opacity="0.001">{midTick}</text>
    </svg>
  )
}

export function Donut({ items, size = 176, thickness = 24, children }) {
  const total = items.reduce((s, it) => s + it.count, 0)
  const r = (size - thickness) / 2
  const C = 2 * Math.PI * r
  let offset = 0
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={thickness} />
        {total > 0 &&
          items.map((it, i) => {
            const len = (it.count / total) * C
            const seg = Math.max(0, len - 3)
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={it.color}
                strokeWidth={thickness}
                strokeDasharray={`${seg} ${C - seg}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            )
            offset += len
            return el
          })}
      </svg>
      <div className="donut-center">{children}</div>
    </div>
  )
}
