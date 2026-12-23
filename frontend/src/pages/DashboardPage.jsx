import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Sparkline } from '../charts'
import { ArrowLink, EmptyState, ErrorBox, Icon, Loader, PageHead, Ring, StatusBadge, fmtNum, plural, timeAgo, todayLabel } from '../ui'

const REC_ICONS = { review: 'refresh', weak: 'target', gap: 'link', new: 'sparkles', challenge: 'zap' }
const REC_CHIPS = { review: 'Повторение', weak: 'Слабая тема', gap: 'Основа', new: 'Новый шаг', challenge: 'Вызов' }

export default function DashboardPage() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [session, setSession] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const [d, s] = await Promise.all([api('/dashboard'), api('/session/today')])
      setData(d)
      setSession(s)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const startSession = async () => {
    if (session?.plan?.finished) {
      setBusy(true)
      try {
        const s = await api('/session/new', { method: 'POST' })
        setSession(s)
        navigate('/learn')
      } catch (e) {
        setError(e.message)
      } finally {
        setBusy(false)
      }
      return
    }
    navigate('/learn')
  }

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow={todayLabel()} title="Твой учебный обзор" />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const items = session?.plan?.items || []
  const done = session?.progress?.done || 0
  const total = session?.progress?.total || items.length
  const sessionMinutes = items.reduce((s, i) => s + (i.minutes || 2), 0)
  const activity = data.activity.map((a) => a.count)

  return (
    <div className="page">
      <PageHead eyebrow={todayLabel()} title="Твой учебный обзор" sub="Знания растут. Продолжай в том же темпе.">
        <button type="button" className="btn primary" onClick={() => navigate('/learn')}>
          <Icon name="play" size={16} />
          {done > 0 && !session?.plan?.finished ? 'Продолжить сессию' : 'Начать сессию'}
        </button>
      </PageHead>

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="dash-stats">
        <section className="card stat-card stat-score">
          <div className="stat-main">
            <div className="stat-label">
              Индекс знаний <span className="hint-dot" title="Средний уровень по темам с учётом уверенности системы">?</span>
            </div>
            <div className="stat-value">{data.score}%</div>
            <div className="stat-row">
              {data.attempts_total > 10 ? (
                <span className={`delta ${data.delta_month >= 0 ? 'up' : 'down'}`}>
                  <Icon name={data.delta_month >= 0 ? 'trendUp' : 'trendDown'} size={15} />
                  {data.delta_month >= 0 ? '+' : ''}
                  {data.delta_month}% за месяц
                </span>
              ) : (
                <span className="chip">
                  <Icon name="sparkles" size={14} /> Старт обучения
                </span>
              )}
            </div>
            <div className="stat-caption">Средний уровень по темам, взвешенный по уверенности системы.</div>
          </div>
          <Ring value={data.score} size={122} stroke={10}>
            <div className="ring-value sm">{data.score}%</div>
            <div className="ring-label">знания</div>
          </Ring>
        </section>

        <section className="card stat-card">
          <div className="stat-label">Освоено тем</div>
          <div className="stat-value">
            {data.mastered}
            <span className="stat-of"> / {data.topics_total}</span>
          </div>
          <div className="bar bar-accent">
            <span style={{ width: `${(data.mastered / Math.max(1, data.topics_total)) * 100}%` }} />
          </div>
          <div className="stat-caption">
            Начато тем: {data.topics_started}. Тема считается освоенной, когда знание подтверждено на заданиях разной сложности.
          </div>
        </section>

        <section className="card stat-card">
          <div className="stat-label">Точность решений</div>
          <div className="stat-value">{Math.round(data.accuracy * 100)}%</div>
          <div className="stat-row">
            <span className="chip">
              <Icon name="flame" size={14} /> Серия {data.streak} {plural(data.streak, 'день', 'дня', 'дней')}
            </span>
            <span className="chip">{fmtNum(data.attempts_total)} попыток</span>
          </div>
          <Sparkline data={activity} height={40} />
        </section>
      </div>

      <div className="dash-grid">
        <div className="dash-col">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Карта знаний</h2>
                <div className="card-sub">Как распределены темы по разделам математики</div>
              </div>
              <ArrowLink to="/knowledge">Открыть карту</ArrowLink>
            </div>
            <div className="cluster-list">
              {data.clusters.map((c) => (
                <Link to="/knowledge" key={c.key} className="cluster-row">
                  <div className="cluster-name">{c.label}</div>
                  <div className="bar">
                    <span style={{ width: `${Math.max(3, c.mastery * 100)}%`, background: 'var(--accent)' }} />
                  </div>
                  <div className="cluster-pct">{c.started ? `${Math.round(c.mastery * 100)}%` : '—'}</div>
                  <StatusBadge status={c.status} label={c.status_label} />
                </Link>
              ))}
            </div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Рекомендации для тебя</h2>
                <div className="card-sub">Каждый шаг основан на твоей истории ответов</div>
              </div>
            </div>
            <div className="rec-list">
              {data.recommendations.map((rec) => (
                <button
                  type="button"
                  key={rec.id}
                  className="rec-card"
                  onClick={() => navigate(`/learn?topic=${rec.topic_id}&reason=${rec.reason_code}`)}
                >
                  <span className="rec-ico">
                    <Icon name={REC_ICONS[rec.reason_code] || 'target'} size={20} />
                  </span>
                  <span className="rec-body">
                    <span className="rec-top">
                      <span className="rec-title">{rec.title}</span>
                      <span className={`why-chip code-${rec.reason_code}`}>{REC_CHIPS[rec.reason_code] || 'Шаг'}</span>
                    </span>
                    <span className="rec-reason">{rec.reason}</span>
                  </span>
                  <span className="rec-cta">
                    {rec.cta}
                    <Icon name="arrowRight" size={16} />
                  </span>
                </button>
              ))}
              {data.recommendations.length === 0 && (
                <EmptyState icon="check" title="Пока всё стабильно" text="Новых рекомендаций нет. Можно потренировать любую тему в карте знаний." />
              )}
            </div>
          </section>

          {data.blind_spots.length > 0 && (
            <section className="card pad">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Зоны слепого пятна</h2>
                  <div className="card-sub">Темы, где уверенность выше реального результата</div>
                </div>
                <span className="chip amber">
                  <Icon name="eye" size={14} /> {data.blind_spots.length}
                </span>
              </div>
              <div className="spot-list">
                {data.blind_spots.slice(0, 3).map((s) => (
                  <div className="spot-card" key={`${s.kind}-${s.topic_id}`}>
                    <span className="spot-ico">
                      <Icon name="eye" size={18} />
                    </span>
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

        <div className="dash-col dash-side">
          <section className="card pad session-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Сессия на сегодня</h2>
                <div className="card-sub">
                  {session?.plan?.finished
                    ? 'Сессия завершена — можно собрать новую'
                    : `${total} ${plural(total, 'задание', 'задания', 'заданий')} · около ${sessionMinutes} ${plural(sessionMinutes, 'минуты', 'минут', 'минут')}`}
                </div>
              </div>
            </div>

            {!session?.plan?.finished && done > 0 && (
              <div className="session-progress">
                <div className="bar">
                  <span style={{ width: `${(done / Math.max(1, total)) * 100}%`, background: 'var(--accent)' }} />
                </div>
                <span className="muted">
                  {done} из {total}
                </span>
              </div>
            )}

            <ol className="phase-list">
              {items.map((it, i) => (
                <li key={`${it.question_id}-${i}`} className={`phase-row${it.done ? ' done' : ''}`}>
                  <span className="phase-marker">{it.done ? <Icon name="check" size={13} strokeWidth={2.6} /> : i + 1}</span>
                  <span className="phase-info">
                    <span className="phase-name">{it.phase_label}</span>
                    <span className="phase-topic">{it.topic_title}</span>
                  </span>
                  <span className="phase-min">{it.minutes} мин</span>
                </li>
              ))}
            </ol>

            {total === 0 && <div className="muted">Задания скоро появятся.</div>}

            <button type="button" className="btn primary full" onClick={startSession} disabled={busy}>
              <Icon name={session?.plan?.finished ? 'refresh' : 'play'} size={16} />
              {session?.plan?.finished ? (busy ? 'Собираем…' : 'Составить новую сессию') : done > 0 ? 'Продолжить сессию' : 'Начать сессию'}
            </button>
            <div className="session-note">
              <Icon name="info" size={14} /> Сессия собрана из повторения, слабых тем, нового шага и проверки.
            </div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Последние ошибки</h2>
                <div className="card-sub">Не просто факт, а тип причины</div>
              </div>
              <ArrowLink to="/mistakes">История</ArrowLink>
            </div>
            {data.recent_errors.length === 0 ? (
              <div className="mini-empty">
                <Icon name="check" size={16} /> Ошибок пока нет — отличный старт.
              </div>
            ) : (
              <div className="err-mini-list">
                {data.recent_errors.slice(0, 3).map((e) => (
                  <Link to="/mistakes" key={e.id} className="err-mini">
                    <span className="err-mini-top">
                      <span className="type-dot" data-type={e.error_type} />
                      <span className="err-mini-type">{e.error_label}</span>
                      <span className="err-mini-time">{timeAgo(e.created_at)}</span>
                    </span>
                    <span className="err-mini-prompt">{e.prompt}</span>
                    <span className="err-mini-topic">{e.topic_title}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card pad activity-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Активность</h2>
                <div className="card-sub">Решённых заданий за 14 дней</div>
              </div>
              <span className="chip">{fmtNum(activity.reduce((s, v) => s + v, 0))}</span>
            </div>
            <div className="activity-bars" aria-hidden="true">
              {data.activity.map((a, i) => {
                const max = Math.max(1, ...activity)
                return (
                  <span
                    key={a.date}
                    className={`activity-bar${i === data.activity.length - 1 ? ' today' : ''}`}
                    style={{ height: `${Math.max(6, (a.count / max) * 100)}%` }}
                    title={`${a.date}: ${a.count}`}
                  />
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
