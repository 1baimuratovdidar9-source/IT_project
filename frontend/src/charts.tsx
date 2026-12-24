export function Sparkline({ data, height = 44, color = 'var(--accent)' }: { data: number[]; height?: number; color?: string }) {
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

export function ActivityChart({ daily, locale }: { daily: { date: string; attempts: number; correct: number }[]; locale: string }) {
  const W = 660
  const H = 250
  const L = 34
  const R = 42
  const T = 18
  const B = 34
  const innerW = W - L - R
  const innerH = H - T - B
  const n = daily.length || 1
  const maxAtt = Math.max(4, ...daily.map((d) => d.attempts))
  const step = innerW / n
  const barW = Math.min(20, step * 0.44)
  const x = (i: number) => L + step * i + step / 2
  const yAtt = (v: number) => T + innerH - (v / maxAtt) * innerH
  const yAcc = (v: number) => T + innerH - v * innerH
  const accuracyOf = (d: { attempts: number; correct: number }) => (d.attempts > 0 ? d.correct / d.attempts : null)
  const pts = daily
    .map((d, i) => {
      const a = accuracyOf(d)
      return a == null ? null : ([x(i), yAcc(a)] as [number, number])
    })
    .filter((p): p is [number, number] => p !== null)
  const linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const ticks = [0, 0.5, 1]
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })

  return (
    <svg className="combo" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Activity and accuracy by day">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={T + innerH * (1 - tick)} y2={T + innerH * (1 - tick)} stroke="var(--grid-line)" strokeWidth="1" />
          <text x={L - 8} y={T + innerH * (1 - tick) + 4} textAnchor="end" className="chart-tick">
            {Math.round(maxAtt * tick)}
          </text>
          <text x={W - R + 8} y={T + innerH * (1 - tick) + 4} textAnchor="start" className="chart-tick">
            {Math.round(100 * tick)}%
          </text>
        </g>
      ))}
      {daily.map((d, i) =>
        d.attempts > 0 ? (
          <rect
            key={d.date}
            x={x(i) - barW / 2}
            y={yAtt(d.attempts)}
            width={barW}
            height={Math.max(2, innerH - (yAtt(d.attempts) - T))}
            rx="4"
            fill="var(--blue)"
            opacity="0.32"
          />
        ) : null,
      )}
      {pts.length > 1 && <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3.6" fill="var(--panel)" stroke="var(--accent)" strokeWidth="2.2" />
      ))}
      {daily.map((d, i) =>
        i % 2 === 0 ? (
          <text key={d.date} x={x(i)} y={H - 10} textAnchor="middle" className="chart-tick">
            {dayLabel(d.date)}
          </text>
        ) : null,
      )}
    </svg>
  )
}
