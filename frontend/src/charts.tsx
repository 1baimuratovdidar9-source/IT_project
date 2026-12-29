import { useI18n } from './i18n'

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

type Point = [number, number]

/** Smooth cubic curve through the points (Catmull-Rom style, low tension). */
function smoothPath(points: Point[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`
  const t = 0.18
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    const c1x = p1[0] + (p2[0] - p0[0]) * t
    const c1y = p1[1] + (p2[1] - p0[1]) * t
    const c2x = p2[0] - (p3[0] - p1[0]) * t
    const c2y = p2[1] - (p3[1] - p1[1]) * t
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d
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
  const H = 300
  const L = 44
  const R = 52
  const T = 26
  const B = 44
  const innerW = W - L - R
  const innerH = H - T - B
  const baseY = T + innerH
  const n = Math.max(1, daily.length)
  const rawMax = Math.max(1, ...daily.map((d) => d.attempts))
  const maxAtt = rawMax <= 4 ? 4 : Math.ceil(rawMax / 2) * 2
  const x = (i: number) => (n === 1 ? L + innerW / 2 : L + (innerW * i) / (n - 1))
  const yAtt = (v: number) => T + innerH - (v / maxAtt) * innerH
  const yAcc = (v: number) => T + innerH - v * innerH
  const accuracyOf = (d: { attempts: number; correct: number }) => (d.attempts > 0 ? d.correct / d.attempts : null)
  const attPts: Point[] = daily.map((d, i) => [x(i), yAtt(d.attempts)])
  const accPts: Point[] = daily
    .map((d, i) => {
      const a = accuracyOf(d)
      return a == null ? null : ([x(i), yAcc(a)] as Point)
    })
    .filter((p): p is Point => p !== null)
  const attLine = smoothPath(attPts)
  const attArea = attPts.length > 0 ? `${attLine} L${attPts[attPts.length - 1][0].toFixed(1)} ${baseY} L${attPts[0][0].toFixed(1)} ${baseY} Z` : ''
  const accLine = smoothPath(accPts)
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const fullLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const todayIdx = daily.length - 1

  return (
    <svg className="block h-auto w-full max-[640px]:min-w-[560px]" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Activity and accuracy by day">
      <defs>
        <linearGradient id="act-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.24" />
          <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
        </linearGradient>
        <filter id="act-dot-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="var(--accent)" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* horizontal grid */}
      {ticks.map((tick) => (
        <line
          key={tick}
          x1={L}
          x2={W - R}
          y1={T + innerH * (1 - tick)}
          y2={T + innerH * (1 - tick)}
          stroke="var(--grid-line)"
          strokeWidth="1"
          opacity={tick === 0 ? 0.95 : 0.55}
        />
      ))}

      {/* y-axis labels: attempts (left) */}
      {ticks.map((tick) => {
        const v = Math.round(maxAtt * tick)
        return (
          <text key={`att-${tick}`} x={L - 10} y={T + innerH * (1 - tick) + 4} textAnchor="end" className="fill-muted text-[10.5px]">
            {v}
          </text>
        )
      })}
      {/* y-axis labels: accuracy (right) */}
      {[0, 0.5, 1].map((tick) => (
        <text key={`acc-${tick}`} x={W - R + 10} y={T + innerH * (1 - tick) + 4} textAnchor="start" className="fill-muted text-[10.5px]">
          {Math.round(100 * tick)}%
        </text>
      ))}

      {/* today marker */}
      {daily.length > 1 && (
        <g>
          <line x1={x(todayIdx)} x2={x(todayIdx)} y1={T} y2={baseY} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 5" opacity="0.5" />
        </g>
      )}

      {/* area under attempts line */}
      {attArea && <path d={attArea} fill="url(#act-area)" />}

      {/* attempts line */}
      {attPts.length > 1 && (
        <path d={attLine} fill="none" stroke="var(--blue)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      )}

      {/* accuracy line */}
      {accPts.length > 1 && (
        <path d={accLine} fill="none" stroke="var(--green)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      )}

      {/* accuracy dots */}
      {daily.map((d, i) => {
        const a = accuracyOf(d)
        if (a == null) return null
        return <circle key={`accdot-${d.date}`} cx={x(i)} cy={yAcc(a)} r="3" fill="var(--panel)" stroke="var(--green)" strokeWidth="2" />
      })}

      {/* attempts dots */}
      {daily.map((d, i) => {
        const isToday = i === todayIdx && daily.length > 1
        return (
          <circle
            key={`attdot-${d.date}`}
            cx={x(i)}
            cy={yAtt(d.attempts)}
            r={isToday ? 5.5 : 3.6}
            fill={isToday ? 'var(--accent)' : 'var(--panel)'}
            stroke={isToday ? 'var(--panel)' : 'var(--blue)'}
            strokeWidth="2.2"
            filter={isToday ? 'url(#act-dot-glow)' : undefined}
          />
        )
      })}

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
      <text x={L - 10} y={T - 10} textAnchor="end" className="fill-muted text-[9.5px] font-semibold">
        {labels?.attempts ?? ''}
      </text>
      <text x={W - R + 10} y={T - 10} textAnchor="start" className="fill-muted text-[9.5px] font-semibold">
        {labels?.accuracy ?? ''}
      </text>

      {/* hover columns (on top, transparent) */}
      {daily.map((d, i) => {
        const acc = accuracyOf(d)
        const tip = `${fullLabel(d.date)} · ${labels?.attempts ?? 'attempts'}: ${d.attempts}${acc != null ? ` · ${labels?.accuracy ?? 'accuracy'}: ${Math.round(acc * 100)}%` : ''}${i === todayIdx ? ` · ${labels?.today ?? 'today'}` : ''}`
        const step = n > 1 ? innerW / (n - 1) : innerW
        return (
          <rect key={`hit-${d.date}`} x={x(i) - step / 2} y={T} width={Math.max(4, step)} height={innerH} fill="transparent">
            <title>{tip}</title>
          </rect>
        )
      })}
    </svg>
  )
}

/** 28-day calendar heatmap: one square per day, the number shows solved tasks. */
export function ActivityCalendar({
  daily,
}: {
  daily: { date: string; attempts: number; correct: number }[]
}) {
  const { t, locale } = useI18n()
  const days = daily.slice(-28)
  if (days.length === 0) return null

  const parse = (iso: string) => new Date(`${iso}T00:00:00`)
  const fmtShort = (iso: string) => parse(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const fmtFull = (iso: string) => parse(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }))
  const lead = (parse(days[0].date).getDay() + 6) % 7
  const cells: ({ date: string; attempts: number } | null)[] = [...Array(lead).fill(null), ...days]
  while (cells.length % 7 !== 0) cells.push(null)
  const todayIso = days[days.length - 1].date
  const total = days.reduce((sum, day) => sum + day.attempts, 0)
  const level = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4)
  const shade = [0, 24, 44, 66, 100]
  const boxStyle = (lv: number) =>
    lv === 0
      ? { background: 'var(--panel-2)', borderColor: 'var(--border)' }
      : {
          background: `color-mix(in srgb, var(--accent) ${shade[lv]}%, var(--panel-2))`,
          borderColor: `color-mix(in srgb, var(--accent) 45%, var(--border))`,
        }

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted">
        <span>
          {fmtShort(days[0].date)} – {fmtShort(todayIso)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {t('anLegendLess')}
          <span className="inline-flex gap-0.5" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((lv) => (
              <span key={lv} className="size-2.5 rounded-[3px] border" style={boxStyle(lv)} />
            ))}
          </span>
          {t('anLegendMore')}
        </span>
      </div>
      <div
        className="grid grid-cols-7 gap-1.5"
        role="img"
        aria-label={`${t('anActivity')}: ${total} ${t('anLegendAttempts').toLowerCase()}`}
      >
        {weekdays.map((name) => (
          <span key={name} className="pb-0.5 text-center text-[10.5px] font-semibold text-muted">
            {name}
          </span>
        ))}
        {cells.map((day, index) => {
          if (!day) return <span key={`empty-${index}`} aria-hidden="true" />
          const lv = level(day.attempts)
          const isToday = day.date === todayIso
          const tip = `${fmtFull(day.date)} · ${
            day.attempts > 0 ? t('anDayAttempts', { n: day.attempts }) : t('actNoTasks')
          }${isToday ? ` · ${t('anLegendToday')}` : ''}`
          return (
            <span
              key={day.date}
              title={tip}
              className={`flex aspect-square items-center justify-center rounded-lg border text-[12px] font-bold transition hover:brightness-110 ${
                isToday ? 'ring-2 ring-accent-text ring-offset-2 ring-offset-panel' : ''
              }`}
              style={{
                ...boxStyle(lv),
                color: lv >= 3 ? 'var(--accent-ink)' : day.attempts > 0 ? 'var(--text)' : 'var(--muted)',
              }}
            >
              {day.attempts > 0 ? day.attempts : ''}
            </span>
          )
        })}
      </div>
    </div>
  )
}
