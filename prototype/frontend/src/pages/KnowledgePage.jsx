import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { ErrorBox, Icon, Loader, PageHead, StatusBadge, fmtDate, timeAgo } from '../ui'

const STATUS_ORDER = ['mastered', 'developing', 'unstable', 'gap', 'unknown']
const STATUS_LABELS = { mastered: 'Освоено', developing: 'Развивается', unstable: 'Нестабильно', gap: 'Пробел', unknown: 'Не проверено' }
const STATUS_COLORS = { mastered: 'var(--green)', developing: 'var(--blue)', unstable: 'var(--amber)', gap: 'var(--red)', unknown: 'var(--muted)' }

function reviewLabel(iso, due) {
  if (due) return 'пора повторить'
  if (!iso) return '—'
  const diff = new Date(iso).getTime() - Date.now()
  if (diff <= 0) return 'пора повторить'
  const h = Math.round(diff / 3600000)
  if (h < 24) return `через ${Math.max(1, h)} ч`
  return `через ${Math.ceil(h / 24)} дн.`
}

export default function KnowledgePage() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/knowledge')
      .then((d) => {
        setData(d)
        const first = d.nodes.find((n) => n.status === 'gap') || d.nodes.find((n) => n.due) || d.nodes.find((n) => n.started) || d.nodes[0]
        if (first) setSelectedId(first.id)
      })
      .catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let alive = true
    setDetailLoading(true)
    api(`/topics/${selectedId}`)
      .then((d) => {
        if (alive) setDetail(d)
      })
      .catch((e) => setError(e.message))
      .finally(() => {
        if (alive) setDetailLoading(false)
      })
    return () => {
      alive = false
    }
  }, [selectedId])

  const layout = useMemo(() => {
    if (!data) return { pos: {}, W: 1260, H: 460 }
    const W = 1260
    const H = 460
    const cx0 = 86
    const dx = 204
    const cy = 228
    const dy = 80
    const byLayer = {}
    data.nodes.forEach((n) => {
      if (!byLayer[n.layer]) byLayer[n.layer] = []
      byLayer[n.layer].push(n)
    })
    Object.values(byLayer).forEach((list) => list.sort((a, b) => a.id - b.id))
    const pos = {}
    data.nodes.forEach((n) => {
      const list = byLayer[n.layer]
      const i = list.indexOf(n)
      pos[n.id] = { x: cx0 + n.layer * dx, y: cy + (i - (list.length - 1) / 2) * dy }
    })
    return { pos, W, H }
  }, [data])

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow="Модель знаний" title="Карта знаний" />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const { pos, W, H } = layout
  const practiceCode = detail
    ? detail.due
      ? 'review'
      : detail.status === 'mastered'
        ? 'challenge'
        : detail.status === 'developing'
          ? 'transfer'
          : 'weak'
    : 'weak'

  return (
    <div className="page">
      <PageHead
        eyebrow="Модель знаний"
        title="Карта знаний"
        sub="Каждая тема — узел графа. Цвет показывает, насколько система уверена в твоих знаниях, а линии — какие темы опираются на предыдущие."
      />

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="km-summary">
        {STATUS_ORDER.map((s) => (
          <span className="chip km-chip" key={s}>
            <span className="type-dot" style={{ background: STATUS_COLORS[s] }} />
            {STATUS_LABELS[s]} <b>{data.summary[s]}</b>
          </span>
        ))}
        <span className="chip km-chip ghost">Всего тем: {data.summary.total}</span>
      </div>

      <section className="card km-card">
        <div className="km-scroll">
          <svg viewBox={`0 0 ${W} ${H}`} className="km-svg" role="img" aria-label="Граф зависимостей тем">
            {data.edges.map((e) => {
              const a = pos[e.from]
              const b = pos[e.to]
              if (!a || !b) return null
              const active = selectedId === e.from || selectedId === e.to
              const d = `M ${a.x + 31} ${a.y - 8} C ${a.x + 82} ${a.y - 8}, ${b.x - 82} ${b.y - 8}, ${b.x - 31} ${b.y - 8}`
              return (
                <path
                  key={`${e.from}-${e.to}`}
                  d={d}
                  fill="none"
                  stroke={active ? 'var(--accent)' : 'var(--border-strong)'}
                  strokeWidth={active ? 2 : 1.3}
                  opacity={active ? 0.95 : 0.8}
                />
              )
            })}
            {data.nodes.map((n) => {
              const p = pos[n.id]
              const active = selectedId === n.id
              const color = n.color
              return (
                <g
                  key={n.id}
                  className="km-node"
                  onClick={() => setSelectedId(n.id)}
                  role="button"
                  tabIndex="0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedId(n.id)
                  }}
                >
                  <title>{`${n.title}: ${n.status_label}${n.started ? `, ${Math.round(n.mastery * 100)}%` : ''}`}</title>
                  {active && <circle cx={p.x} cy={p.y - 8} r="35" fill="none" stroke="var(--accent)" strokeWidth="1.4" opacity="0.55" />}
                  <circle
                    cx={p.x}
                    cy={p.y - 8}
                    r="25"
                    fill={color}
                    fillOpacity={n.started ? 0.16 : 0.07}
                    stroke={color}
                    strokeWidth={active ? 3 : 2.2}
                    strokeDasharray={n.started ? undefined : '4 4'}
                  />
                  <text x={p.x} y={p.y - 4} textAnchor="middle" className="km-node-value">
                    {n.started ? `${Math.round(n.mastery * 100)}%` : '—'}
                  </text>
                  <text x={p.x} y={p.y + 36} textAnchor="middle" className={`km-node-label${active ? ' active' : ''}`}>
                    {n.short}
                  </text>
                  {n.blind_spot && (
                    <g>
                      <circle cx={p.x + 21} cy={p.y - 28} r="8.5" fill="var(--amber)" />
                      <text x={p.x + 21} y={p.y - 24.5} textAnchor="middle" className="km-node-flag">!</text>
                    </g>
                  )}
                  {n.due && <circle cx={p.x - 21} cy={p.y - 29} r="4.5" fill="var(--accent)" stroke="var(--panel)" strokeWidth="1.5" />}
                </g>
              )
            })}
          </svg>
        </div>
        <div className="km-legend">
          <span><i style={{ background: 'var(--accent)' }} /> есть задание на сегодня</span>
          <span><i className="flag">!</i> слепое пятно</span>
          <span><i className="dashed" /> тема не проверялась</span>
          <span className="km-legend-hint">Нажми на узел, чтобы увидеть детали</span>
        </div>
      </section>

      <aside className="card km-panel">
        {detailLoading || !detail ? (
          <Loader label="Изучаем тему…" />
        ) : (
          <div className="km-panel-grid">
            <div className="km-panel-col">
              <div className="km-panel-head">
                <div>
                  <div className="eyebrow">{detail.cluster_label}</div>
                  <h2 className="km-panel-title">{detail.title}</h2>
                </div>
                <StatusBadge status={detail.status} label={detail.status_label} color={detail.color} />
              </div>
              <p className="km-panel-desc">{detail.description}</p>

              <div className="km-metrics">
                <div className="km-metric">
                  <div className="km-metric-label">Уровень</div>
                  <div className="km-metric-value">{detail.started ? `${Math.round(detail.mastery * 100)}%` : '—'}</div>
                </div>
                <div className="km-metric">
                  <div className="km-metric-label">Уверенность</div>
                  <div className="km-metric-value">{Math.round(detail.confidence * 100)}%</div>
                </div>
                <div className="km-metric">
                  <div className="km-metric-label">Попыток</div>
                  <div className="km-metric-value">{detail.attempts}</div>
                </div>
                <div className="km-metric">
                  <div className="km-metric-label">Повторение</div>
                  <div className="km-metric-value small">{reviewLabel(detail.next_review, detail.due)}</div>
                </div>
              </div>

              <div className="bar km-bar">
                <span style={{ width: `${Math.max(3, detail.mastery * 100)}%`, background: detail.color }} />
              </div>

              {detail.self_rating_label && (
                <div className="km-self">
                  <span className="muted">Самооценка:</span> {detail.self_rating_label}
                </div>
              )}

              {detail.blind_spot && (
                <div className="spot-card compact">
                  <span className="spot-ico"><Icon name="eye" size={17} /></span>
                  <div className="spot-body">
                    <div className="spot-title">Слепое пятно</div>
                    <div className="spot-text">{detail.blind_spot.message}</div>
                  </div>
                </div>
              )}

              <div className="km-actions">
                <button type="button" className="btn primary" onClick={() => navigate(`/learn?topic=${detail.id}&reason=${practiceCode}`)}>
                  <Icon name="play" size={16} />
                  {detail.due ? 'Повторить тему' : detail.started ? 'Практиковать тему' : 'Начать тему'}
                </button>
                {detail.started && detail.status !== 'gap' && (
                  <button type="button" className="btn soft" onClick={() => navigate(`/learn?topic=${detail.id}&reason=transfer`)}>
                    <Icon name="zap" size={16} />
                    Нестандартные задачи
                  </button>
                )}
              </div>
            </div>

            <div className="km-panel-col">
              <div className="km-block first">
                <div className="km-block-title">Почему такая оценка</div>
                <ul className="km-reasons">
                  {detail.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {detail.prereqs.length > 0 && (
                <div className="km-block">
                  <div className="km-block-title">Опирается на темы</div>
                  <div className="chip-list">
                    {detail.prereqs.map((p) => (
                      <button type="button" key={p.id} className="link-chip" onClick={() => setSelectedId(p.id)}>
                        <span className="type-dot" style={{ background: p.color }} />
                        {p.short}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {detail.dependents.length > 0 && (
                <div className="km-block">
                  <div className="km-block-title">Открывает темы</div>
                  <div className="chip-list">
                    {detail.dependents.map((p) => (
                      <button type="button" key={p.id} className="link-chip" onClick={() => setSelectedId(p.id)}>
                        <span className="type-dot" style={{ background: p.color }} />
                        {p.short}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="km-panel-col">
              {detail.errors.length > 0 && (
                <div className="km-block first">
                  <div className="km-block-title">Ошибки в этой теме</div>
                  <div className="chip-list">
                    {detail.errors.map((er) => (
                      <span key={er.code} className="chip sm">
                        <span className="type-dot" data-type={er.code} /> {er.label} · {er.count}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {detail.recent_attempts.length > 0 && (
                <div className="km-block">
                  <div className="km-block-title">Последние попытки</div>
                  <div className="timeline">
                    {detail.recent_attempts.slice(0, 5).map((a) => (
                      <div key={a.id} className="timeline-row">
                        <span className={`timeline-dot ${a.is_correct ? 'ok' : 'bad'}`}>
                          <Icon name={a.is_correct ? 'check' : 'x'} size={11} strokeWidth={2.8} />
                        </span>
                        <span className="timeline-prompt">{a.prompt}</span>
                        <span className="timeline-time">{timeAgo(a.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail.last_reviewed && <div className="km-last">Последняя попытка: {fmtDate(detail.last_reviewed)}</div>}
            </div>
          </div>
        )}
      </aside>

      {data.blind_spots.length > 0 && (
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Слепые зоны</h2>
              <div className="card-sub">Система сравнила стандартные и нестандартные задания, а также твою самооценку с результатами</div>
            </div>
            <span className="chip amber"><Icon name="eye" size={14} /> {data.blind_spots.length}</span>
          </div>
          <div className="spot-grid">
            {data.blind_spots.map((s) => (
              <div className="spot-card" key={`${s.kind}-${s.topic_id}`}>
                <span className="spot-ico"><Icon name="eye" size={18} /></span>
                <div className="spot-body">
                  <div className="spot-title">{s.title}</div>
                  <div className="spot-text">{s.message}</div>
                </div>
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={() => navigate(`/learn?topic=${s.topic_id}&reason=${s.kind === 'transfer' ? 'transfer' : 'weak'}`)}
                >
                  Проверить
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
