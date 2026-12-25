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
    <svg className="block w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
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

export function ActivityChart({
  daily,
  locale,
  labels,
}: {
  daily: { date: string; attempts: number; correct: number }[]
  locale: string
  labels?: { attempts: string; accuracy: string; today: string }
}) {
  const W = 760
  const H = 280
  const L = 44
  const R = 52
  const T = 20
  const B = 46
  const innerW = W - L - R
  const innerH = H - T - B
  const n = Math.max(1, daily.length)
  const rawMax = Math.max(1, ...daily.map((d) => d.attempts))
  const maxAtt = rawMax <= 4 ? 4 : Math.ceil(rawMax / 2) * 2
  const step = innerW / n
  const barW = Math.max(5, Math.min(16, step * 0.58))
  const x = (i: number) => L + step * i + step / 2
  const yAtt = (v: number) => T + innerH - (v / maxAtt) * innerH
  const yAcc = (v: number) => T + innerH - v * innerH
  const baseY = T + innerH
  const accuracyOf = (d: { attempts: number; correct: number }) => (d.attempts > 0 ? d.correct / d.attempts : null)
  const pts = daily
    .map((d, i) => {
      const a = accuracyOf(d)
      return a == null ? null : ([x(i), yAcc(a), i] as [number, number, number])
    })
    .filter((p): p is [number, number, number] => p !== null)
  const linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const areaPath =
    pts.length > 1
      ? `${linePath} L${pts[pts.length - 1][0].toFixed(1)} ${baseY} L${pts[0][0].toFixed(1)} ${baseY} Z`
      : ''
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const attTicks = [0, Math.round(maxAtt / 2), maxAtt]
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const fullLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const todayIdx = daily.length - 1

  return (
    <svg className="block h-auto w-full max-[640px]:min-w-[560px]" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Activity and accuracy by day">
      <defs>
        <linearGradient id="act-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--blue)" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id="act-bar-today" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id="act-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--green)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="var(--green)" stopOpacity="0" />
        </linearGradient>
        <filter id="act-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="var(--blue)" floodOpacity="0.25" />
        </filter>
      </defs>

      {/* grid lines */}
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={L}
            x2={W - R}
            y1={T + innerH * (1 - tick)}
            y2={T + innerH * (1 - tick)}
            stroke="var(--grid-line)"
            strokeWidth="1"
            strokeDasharray={tick === 0 ? undefined : '4 6'}
            opacity={tick === 0 ? 0.9 : 0.6}
          />
        </g>
      ))}

      {/* y-axis labels (attempts, left) */}
      {attTicks.map((v) => (
        <text key={`att-${v}`} x={L - 8} y={T + innerH - (v / maxAtt) * innerH + 4} textAnchor="end" className="fill-muted text-[10.5px]">
          {v}
        </text>
      ))}
      {/* y-axis labels (accuracy, right) */}
      {[0, 0.5, 1].map((tick) => (
        <text key={`acc-${tick}`} x={W - R + 8} y={T + innerH * (1 - tick) + 4} textAnchor="start" className="fill-muted text-[10.5px]">
          {Math.round(100 * tick)}%
        </text>
      ))}

      {/* today column highlight */}
      {daily.map((d, i) =>
        i === todayIdx && n > 1 ? (
          <rect
            key={`today-${d.date}`}
            x={L + step * i + 2}
            y={T - 6}
            width={Math.max(1, step - 4)}
            height={innerH + 8}
            rx="8"
            fill="var(--accent)"
            opacity="0.08"
          />
        ) : null,
      )}

      {/* area under accuracy line */}
      {areaPath && <path d={areaPath} fill="url(#act-area)" />}

      {/* bars */}
      {daily.map((d, i) => {
        const acc = accuracyOf(d)
        const tip = `${fullLabel(d.date)} · ${labels?.attempts ?? 'attempts'}: ${d.attempts}${acc != null ? ` · ${labels?.accuracy ?? 'accuracy'}: ${Math.round(acc * 100)}%` : ''}`
        return (
          <g key={d.date}>
            <title>{tip}</title>
            <rect x={L + step * i} y={T} width={step} height={innerH} fill="transparent" />
            {d.attempts > 0 ? (
              <rect
                x={x(i) - barW / 2}
                y={yAtt(d.attempts)}
                width={barW}
                height={Math.max(3, baseY - yAtt(d.attempts))}
                rx={Math.min(6, barW / 2)}
                fill={i === todayIdx && n > 1 ? 'url(#act-bar-today)' : 'url(#act-bar)'}
                filter={i === todayIdx && n > 1 ? 'url(#act-shadow)' : undefined}
              />
            ) : (
              <rect
                x={x(i) - barW / 2}
                y={baseY - 2}
                width={barW}
                height={2}
                rx={1}
                fill="var(--border-strong)"
                opacity="0.5"
              />
            )}
          </g>
        )
      })}

      {/* accuracy line */}
      {pts.length > 1 && (
        <path d={linePath} fill="none" stroke="var(--green)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {pts.map((p) => (
        <circle
          key={p[2]}
          cx={p[0]}
          cy={p[1]}
          r={p[2] === todayIdx && n > 1 ? 5 : 3.8}
          fill="var(--panel)"
          stroke="var(--green)"
          strokeWidth="2.4"
        />
      ))}

      {/* x-axis labels */}
      {daily.map((d, i) =>
        i % 4 === 0 || i === todayIdx || i === daily.length - 1 ? (
          <text
            key={`lbl-${d.date}`}
            x={x(i)}
            y={H - 14}
            textAnchor={i === todayIdx && n > 1 ? 'end' : 'middle'}
            className={i === todayIdx && n > 1 ? 'fill-accent-text text-[10.5px] font-bold' : 'fill-muted text-[10.5px]'}
          >
            {dayLabel(d.date)}
          </text>
        ) : null,
      )}

      {/* axis titles */}
      <text x={L - 8} y={T - 6} textAnchor="end" className="fill-muted text-[9.5px] font-semibold">
        {labels?.attempts ?? ''}
      </text>
      <text x={W - R + 8} y={T - 6} textAnchor="start" className="fill-muted text-[9.5px] font-semibold">
        {labels?.accuracy ?? ''}
      </text>
    </svg>
  )
}