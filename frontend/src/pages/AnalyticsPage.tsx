import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { ActivityChart } from '../charts'
import { useI18n } from '../i18n'
import {
  ACTION_ICONS,
  ErrorBox,
  Icon,
  Loader,
  PageHead,
  STATUS_COLORS,
  StatusBar,
  apiErrorText,
  fmtDateTime,
  fmtPercent,
  statusLabel,
  timeAgo,
} from '../ui'
import type { AnalyticsOverview, Status } from '../types'

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

export default function AnalyticsPage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [data, setData] = useState<AnalyticsOverview | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<AnalyticsOverview>('/analytics/overview')
      .then(setData)
      .catch((err) => setError(apiErrorText(err, t as never)))
  }, [t])

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow={t('anEyebrow')} title={t('anTitle')} />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const { observed, estimated } = data
  const coveragePct = Math.round(estimated.evidence_coverage * 100)
  const activeHistory = observed.active_history ?? []
  const activeStreak = observed.active_streak ?? 0
  const activity = data.activity ?? []
  const actTotal = activity.reduce((sum, day) => sum + day.attempts, 0)
  const actCorrect = activity.reduce((sum, day) => sum + day.correct, 0)
  const actActiveDays = activity.filter((day) => day.attempts > 0).length
  const actAccuracy = actTotal ? Math.round((actCorrect / actTotal) * 100) : null

  return (
    <div className="page">
      <PageHead eyebrow={t('anEyebrow')} title={t('anTitle')} sub={t('anSub')} />

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="two-col">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anObserved')}</h2>
              <div className="card-sub">{t('anObservedSub')}</div>
            </div>
          </div>
          <div className="stat-grid mt-12">
            <div className="fact">
              <span className="fact-label">{t('anAttempts')}</span>
              <span className="fact-value">{observed.attempts_total}</span>
              <span className="fact-sub">{t('anCorrectN', { n: observed.correct_total })}</span>
            </div>
            <div className="fact">
              <span className="fact-label">{t('anAccuracy')}</span>
              <span className="fact-value">{observed.accuracy === null ? '—' : `${Math.round(observed.accuracy * 100)}%`}</span>
              <span className="fact-sub">{t('statAccuracyCap')}</span>
            </div>
          </div>
          <div className="day-strip-wrap mt-16">
            <div className="rec-row-head">
              <span className="rec-title">
                {t('anActiveDays')}{' '}
                <span className="muted">· {t('anLastDays', { n: activeHistory.length })}</span>
              </span>
              <span className="chip-list">
                <span className="chip sm">{t('anActiveTotal', { n: observed.active_days })}</span>
                <span className="chip sm">{t('anStreakN', { n: activeStreak })}</span>
              </span>
            </div>
            <div className="day-strip mt-12" aria-label={t('anStreakTitle')}>
              {activeHistory.map((day) => {
                const attempts = day.attempts ?? (day.active ? 1 : 0)
                const level = Math.min(4, attempts)
                const dateLabel = new Date(`${day.date}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
                return (
                  <span
                    key={day.date}
                    className={`day-sq lvl-${level}`}
                    title={`${dateLabel} · ${t('anDayAttempts', { n: attempts })}`}
                  />
                )
              })}
            </div>
            <div className="day-legend mt-12">
              <span className="muted">{t('anLegendLess')}</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span key={level} className={`day-sq lvl-${level}`} aria-hidden="true" />
              ))}
              <span className="muted">{t('anLegendMore')}</span>
            </div>
            <div className="thinking mt-12">{t('anStreakHint')}</div>
            <div className="thinking mt-12">
              {observed.last_attempt_at ? fmtDateTime(observed.last_attempt_at, locale) : t('noData')}
            </div>
          </div>
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anEstimated')}</h2>
              <div className="card-sub">{t('anEstimatedSub')}</div>
            </div>
          </div>
          <div className="mt-12">
            <div className="rec-row-head">
              <span className="rec-title">{t('anCoverage')}</span>
              <span className="rec-meta">
                {t('anAssessed')}: {estimated.skills_assessed} {t('anOf', { n: estimated.skills_total })} · {coveragePct}%
              </span>
            </div>
            <div className="bar mt-12">
              <span style={{ width: `${coveragePct}%`, background: 'var(--accent)' }} />
            </div>
          </div>
          <div className="mt-16">
            <StatusBar
              segments={STATUS_ORDER.map((status) => ({
                key: status,
                value: estimated.status_counts[status] || 0,
                label: statusLabel(status, t as never),
                color: STATUS_COLORS[status],
              }))}
            />
          </div>
          <div className="chip-list mt-12">
            {STATUS_ORDER.map((status) => (
              <span className="chip km-chip" key={status}>
                <span className="type-dot" style={{ background: STATUS_COLORS[status] }} />
                {statusLabel(status, t as never)} <b>{estimated.status_counts[status] || 0}</b>
              </span>
            ))}
          </div>
          <p className="thinking mt-12">{t('anSeparateNote')}</p>
          <p className="thinking mt-12">{t('anModel', { model: estimated.model_version })}</p>
        </section>
      </div>

      <section className="card pad mt-16">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('anActivity')}</h2>
            <div className="card-sub">{t('anActivitySub')}</div>
          </div>
          <div className="chart-legend">
            <span className="chart-legend-item">
              <span className="chart-legend-swatch bar" />
              {t('anLegendAttempts')}
            </span>
            <span className="chart-legend-item">
              <span className="chart-legend-swatch line" />
              {t('anLegendAccuracy')}
            </span>
            <span className="chip sm">{t('anLegendToday')}</span>
          </div>
        </div>
        <div className="act-stats mt-12">
          <div className="act-stat">
            <span className="act-stat-value">{actTotal}</span>
            <span className="act-stat-label">{t('anActAttempts')}</span>
          </div>
          <div className="act-stat">
            <span className="act-stat-value">{actActiveDays}</span>
            <span className="act-stat-label">{t('anActActive')}</span>
          </div>
          <div className="act-stat">
            <span className="act-stat-value">{actAccuracy === null ? '—' : `${actAccuracy}%`}</span>
            <span className="act-stat-label">{t('anActAccuracy')}</span>
          </div>
        </div>
        <div className="table-wrap mt-12">
          <ActivityChart
            daily={activity}
            locale={locale}
            labels={{ attempts: t('anLegendAttempts'), accuracy: t('anLegendAccuracy'), today: t('anLegendToday') }}
          />
        </div>
      </section>

      <div className="two-col mt-16">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anTopics')}</h2>
              <div className="card-sub">{t('anTopicsSub')}</div>
            </div>
          </div>
          <div className="table-wrap mt-12">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('anColTopic')}</th>
                  <th>{t('anColCoverage')}</th>
                  <th>{t('anColMastery')}</th>
                </tr>
              </thead>
              <tbody>
                {data.topics.map((topic) => (
                  <tr key={topic.id}>
                    <td>
                      <b>{topic.title}</b>
                    </td>
                    <td>
                      {topic.skills_assessed} / {topic.skills_total}
                      <div className="bar mt-12" style={{ minWidth: 70 }}>
                        <span style={{ width: `${Math.round(topic.coverage * 100)}%`, background: 'var(--blue)' }} />
                      </div>
                    </td>
                    <td>
                      {topic.avg_mastery === null ? (
                        <span className="muted">{t('anNoMastery')}</span>
                      ) : (
                        <>
                          <b>{fmtPercent(topic.avg_mastery)}</b>
                          <div className="bar mt-12" style={{ minWidth: 70 }}>
                            <span style={{ width: `${Math.round(topic.avg_mastery * 100)}%`, background: 'var(--accent)' }} />
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anAttention')}</h2>
              <div className="card-sub">{t('anAttentionSub')}</div>
            </div>
          </div>
          {data.needing_attention.length === 0 ? (
            <div className="mini-empty mt-12">
              <Icon name="check" size={16} /> {t('anAttentionEmpty')}
            </div>
          ) : (
            <div className="stack mt-12">
              {data.needing_attention.map((item) => (
                <div className="rec-row" key={item.skill_id}>
                  <div className="rec-row-head">
                    <span className="rec-ico">
                      <Icon name={ACTION_ICONS[item.action]} size={18} />
                    </span>
                    <span className="rec-title">{item.skill_title}</span>
                    <span className="chip sm">{t(`action_${item.action}` as never)}</span>
                    <span className="rec-meta">
                      {item.topic_title} · {fmtPercent(item.mastery)}
                    </span>
                  </div>
                  <div className="rec-reason">{item.explanation_short}</div>
                  <div className="rec-actions">
                    <button type="button" className="btn primary sm" onClick={() => navigate(`/learn?skill=${item.skill_id}`)}>
                      <Icon name="play" size={14} />
                      {t('accept')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card pad mt-16">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('anRecent')}</h2>
            <div className="card-sub">{t('anRecentSub')}</div>
          </div>
        </div>
        {data.recent_attempts.length === 0 ? (
          <div className="mini-empty mt-12">
            <Icon name="info" size={16} /> {t('recentEmpty')}
          </div>
        ) : (
          <div className="table-wrap mt-12">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('anColTime')}</th>
                  <th>{t('anColQuestion')}</th>
                  <th>{t('anColSkill')}</th>
                  <th>{t('anColResult')}</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_attempts.map((a) => (
                  <tr key={a.id}>
                    <td className="cell-time" title={fmtDateTime(a.created_at, locale)}>
                      {timeAgo(a.created_at, t as never)}
                    </td>
                    <td className="cell-prompt">{a.prompt}</td>
                    <td>{a.skill_title}</td>
                    <td>
                      <span className="chip sm" style={{ color: a.is_correct ? 'var(--green)' : 'var(--red)' }}>
                        <Icon name={a.is_correct ? 'check' : 'x'} size={13} />
                        {a.is_correct ? t('anCorrect') : t('anWrong')}
                      </span>
                      {a.hints_used && <div className="thinking">{t('anHints')}</div>}
                      {a.solution_seen && <div className="thinking">{t('anSolution')}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
