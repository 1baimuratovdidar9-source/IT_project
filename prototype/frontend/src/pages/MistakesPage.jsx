import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { EmptyState, ErrorBox, Icon, Loader, PageHead, plural, timeAgo } from '../ui'

export default function MistakesPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(8)
  const [openId, setOpenId] = useState(null)

  useEffect(() => {
    api('/errors')
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  const recent = useMemo(() => {
    if (!data) return []
    return filter === 'all' ? data.recent : data.recent.filter((r) => r.error_type === filter)
  }, [data, filter])

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow="Error Intelligence" title="История ошибок" />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const maxWeek = Math.max(1, ...data.weekly.map((w) => w.count))
  const topType = data.by_type[0]

  return (
    <div className="page">
      <PageHead
        eyebrow="Error Intelligence"
        title="История ошибок"
        sub="Ошибки — это данные. Axiom определяет тип причины и следит, как меняется их структура со временем."
      />

      <div className="ms-stats">
        <section className="card stat-card">
          <div className="stat-label">Всего ошибок</div>
          <div className="stat-value">{data.total}</div>
          <div className="stat-caption">За всё время обучения</div>
        </section>
        <section className="card stat-card">
          <div className="stat-label">За последние 14 дней</div>
          <div className="stat-value">{data.recent_total}</div>
          <div className="stat-row">
            {data.delta <= 0 ? (
              <span className="delta up">
                <Icon name="trendDown" size={15} /> {Math.abs(data.delta)} к прошлым 14 дням
              </span>
            ) : (
              <span className="delta down">
                <Icon name="trendUp" size={15} /> +{data.delta} к прошлым 14 дням
              </span>
            )}
          </div>
        </section>
        <section className="card stat-card">
          <div className="stat-label">Главная причина</div>
          <div className="stat-value small">{topType ? topType.label : '—'}</div>
          {topType && (
            <div className="stat-caption">
              {topType.count} {plural(topType.count, 'случай', 'случая', 'случаев')} · {Math.round(topType.share * 100)}% всех ошибок
            </div>
          )}
        </section>
        <section className="card stat-card">
          <div className="stat-label">Темы с улучшением</div>
          <div className="stat-value">{data.improving.length}</div>
          <div className="stat-caption">Ошибок стало меньше, чем две недели назад</div>
        </section>
      </div>

      <div className="ms-grid">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Типы ошибок</h2>
              <div className="card-sub">Не «неверно», а почему именно</div>
            </div>
          </div>
          {data.by_type.length === 0 ? (
            <EmptyState icon="check" title="Ошибок нет" text="Когда появятся ошибки, система разберёт их причины." />
          ) : (
            <div className="type-bars">
              {data.by_type.map((t) => (
                <div className="type-row" key={t.code}>
                  <div className="type-row-top">
                    <span className="type-row-name">
                      <span className="type-dot" data-type={t.code} />
                      {t.label}
                    </span>
                    <span className="type-row-count">
                      {t.count} · {Math.round(t.share * 100)}%
                    </span>
                  </div>
                  <div className="bar">
                    <span style={{ width: `${Math.max(3, t.share * 100)}%`, background: t.color }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Динамика за 6 недель</h2>
              <div className="card-sub">Количество ошибок по неделям</div>
            </div>
          </div>
          <div className="week-bars">
            {data.weekly.map((w) => (
              <div className="week-col" key={w.start}>
                <div className="week-value">{w.count}</div>
                <div className="week-track">
                  <span style={{ height: `${Math.max(4, (w.count / maxWeek) * 100)}%` }} />
                </div>
                <div className="week-label">{w.label}</div>
              </div>
            ))}
          </div>
          {(data.improving.length > 0 || data.worsening.length > 0) && (
            <div className="trend-notes">
              {data.improving.slice(0, 2).map((t) => (
                <span className="chip green" key={`i-${t.topic_id}`}>
                  <Icon name="trendDown" size={14} /> {t.short}: {t.prev} → {t.recent}
                </span>
              ))}
              {data.worsening.slice(0, 2).map((t) => (
                <span className="chip red" key={`w-${t.topic_id}`}>
                  <Icon name="trendUp" size={14} /> {t.short}: {t.prev} → {t.recent}
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card pad">
        <div className="card-head">
          <div>
            <h2 className="card-title">Ошибки по темам</h2>
            <div className="card-sub">Сравнение: последние 14 дней и предыдущие 14 дней</div>
          </div>
        </div>
        {data.by_topic.length === 0 ? (
          <div className="mini-empty"><Icon name="check" size={16} /> Пока ни одной ошибки.</div>
        ) : (
          <div className="trend-table">
            {data.by_topic.map((t) => (
              <div className="trend-row" key={t.topic_id}>
                <div className="trend-topic">
                  <div className="trend-title">{t.title}</div>
                  <div className="trend-top">
                    <span className="type-dot" data-type={t.top_type} /> {t.top_type_label}
                  </div>
                </div>
                <div className="trend-count">
                  <b>{t.count}</b> <span className="muted">{plural(t.count, 'ошибка', 'ошибки', 'ошибок')}</span>
                </div>
                <div className="trend-compare muted">
                  {t.recent} за 14 дн. · {t.prev} ранее
                </div>
                <div className={`trend-arrow ${t.direction}`}>
                  <Icon name={t.direction === 'down' ? 'trendDown' : t.direction === 'up' ? 'trendUp' : 'minus'} size={15} />
                  {t.direction === 'down' ? '−' : t.direction === 'up' ? '+' : ''}
                  {t.direction === 'flat' ? 'без изменений' : Math.abs(t.trend)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card pad">
        <div className="card-head">
          <div>
            <h2 className="card-title">Последние ошибки</h2>
            <div className="card-sub">Разбери каждую: что произошло и как правильно</div>
          </div>
        </div>
        <div className="filter-chips">
          <button type="button" className={`chip-btn${filter === 'all' ? ' active' : ''}`} onClick={() => { setFilter('all'); setLimit(8) }}>
            Все · {data.total}
          </button>
          {data.by_type.map((t) => (
            <button type="button" key={t.code} className={`chip-btn${filter === t.code ? ' active' : ''}`} onClick={() => { setFilter(t.code); setLimit(8) }}>
              <span className="type-dot" data-type={t.code} /> {t.short} · {t.count}
            </button>
          ))}
        </div>

        {recent.length === 0 ? (
          <div className="mini-empty"><Icon name="check" size={16} /> В этой категории ошибок нет.</div>
        ) : (
          <div className="mistake-list">
            {recent.slice(0, limit).map((r) => (
              <article className="mistake-card" key={r.id}>
                <div className="mistake-head">
                  <span className="type-badge" style={{ color: r.error_color, borderColor: 'transparent', background: 'color-mix(in srgb, ' + r.error_color + ' 14%, transparent)' }}>
                    <span className="type-dot" style={{ background: r.error_color }} />
                    {r.error_label}
                  </span>
                  <span className="chip sm">{r.topic_title}</span>
                  <span className="mistake-time">{timeAgo(r.created_at)}</span>
                </div>
                <div className="mistake-prompt">{r.prompt}</div>
                <div className="answer-compare">
                  <span className="answer-bad">
                    <Icon name="x" size={14} /> Твой ответ: <b>{r.answer_given}</b>
                  </span>
                  <span className="answer-good">
                    <Icon name="check" size={14} /> Верно: <b>{r.correct_answer}</b>
                  </span>
                </div>
                {r.user_explanation && (
                  <blockquote className="user-note">«{r.user_explanation}»</blockquote>
                )}
                <div className="mistake-foot">
                  <span className="muted">
                    {Math.round(r.time_spent)} с{r.hints_used > 0 ? ` · подсказок: ${r.hints_used}` : ' · без подсказок'}
                  </span>
                  <button type="button" className="text-link as-button" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                    {openId === r.id ? 'Скрыть решение' : 'Показать решение'}
                    <Icon name="chevronRight" size={14} className={openId === r.id ? 'rot90' : ''} />
                  </button>
                </div>
                {openId === r.id && <div className="explain solution">{r.explanation}</div>}
              </article>
            ))}
          </div>
        )}
        {recent.length > limit && (
          <button type="button" className="btn soft full" onClick={() => setLimit(limit + 8)}>
            Показать ещё
            <Icon name="chevronRight" size={16} className="rot90" />
          </button>
        )}
      </section>
    </div>
  )
}
