import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import RecommendationCard from '../rec'
import { ArrowLink, EmptyState, ErrorBox, Icon, Loader, PageHead, Ring, fmtDateTime, fmtPercent, timeAgo, todayLabel, apiErrorText } from '../ui'
import type { AnalyticsOverview, Recommendation, TodayPlan } from '../types'

export default function DashboardPage() {
  const { user } = useAuth()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null)
  const [plan, setPlan] = useState<TodayPlan | null>(null)
  const [recs, setRecs] = useState<Recommendation[]>([])
  const [error, setError] = useState('')
  const [skipped, setSkipped] = useState(false)

  const load = useCallback(async () => {
    try {
      const [o, p, r] = await Promise.all([
        api<AnalyticsOverview>('/analytics/overview'),
        api<TodayPlan>('/planner/today'),
        api<{ recommendations: Recommendation[] }>('/recommendations?limit=3'),
      ])
      setOverview(o)
      setPlan(p)
      setRecs(r.recommendations)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const skip = async (rec: Recommendation) => {
    await api('/recommendations/feedback', {
      method: 'POST',
      body: { skill_id: rec.skill_id, action: rec.action, decision: 'skipped' },
    })
    setSkipped(true)
    await load()
  }

  if (!overview || !plan) {
    return (
      <div className="page">
        <PageHead eyebrow={todayLabel(locale)} title={t('greetingTitle', { name: user?.name || '' })} />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const { observed, estimated } = overview
  const coveragePct = Math.round(estimated.evidence_coverage * 100)
  const accuracyPct = observed.accuracy === null ? null : Math.round(observed.accuracy * 100)
  const activity = overview.activity.map((a) => a.attempts)
  const firstRecSkill = recs[0]?.skill_id

  return (
    <div className="page">
      <PageHead eyebrow={todayLabel(locale)} title={t('greetingTitle', { name: user?.name || '' })} sub={t('greetingSub')}>
        <button
          type="button"
          className="btn primary"
          onClick={() => navigate(firstRecSkill ? `/learn?skill=${firstRecSkill}` : '/learn')}
        >
          <Icon name="play" size={16} />
          {t('startPractice')}
        </button>
      </PageHead>

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="stat-grid">
        <section className="card stat-card stat-score">
          <div className="stat-main">
            <div className="stat-label">{t('statCoverage')}</div>
            <div className="stat-value">
              {estimated.skills_assessed}
              <span className="stat-of"> / {estimated.skills_total}</span>
            </div>
            <div className="stat-caption">{t('statCoverageCap')}</div>
          </div>
          <Ring value={coveragePct} size={110} stroke={10}>
            <div className="ring-value sm">{coveragePct}%</div>
            <div className="ring-label">{t('anCoverage')}</div>
          </Ring>
        </section>

        <section className="card stat-card">
          <div className="stat-label">{t('statAccuracy')}</div>
          <div className="stat-value">{accuracyPct === null ? '—' : `${accuracyPct}%`}</div>
          <div className="stat-row">
            <span className="chip">{t('anCorrectN', { n: observed.correct_total })}</span>
          </div>
          <div className="stat-caption">{t('statAccuracyCap')}</div>
        </section>

        <section className="card stat-card">
          <div className="stat-label">{t('statAttempts')}</div>
          <div className="stat-value">{observed.attempts_total}</div>
          <div className="stat-caption">{t('statAttemptsCap', { n: observed.active_days })}</div>
        </section>

        <section className="card stat-card">
          <div className="stat-label">{t('statDue')}</div>
          <div className="stat-value">{plan.reviews.length}</div>
          <div className="stat-row">
            <span className="chip">{t('goalsN', { n: plan.goals.length })}</span>
          </div>
          <div className="stat-caption">{t('statDueCap')}</div>
        </section>
      </div>

      <div className="two-col mt-16">
        <div className="stack">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('recsTitle')}</h2>
                <div className="card-sub">{t('recsSub')}</div>
              </div>
            </div>
            {skipped && (
              <div className="hint-box mt-12">
                <Icon name="check" size={15} /> {t('skippedNote')}
              </div>
            )}
            <div className="rec-list">
              {recs.map((rec) => (
                <RecommendationCard key={rec.skill_id} rec={rec} onSkip={skip} />
              ))}
              {recs.length === 0 && <EmptyState icon="check" title={t('noRecsTitle')} text={t('noRecsText')} />}
            </div>
            <div className="thinking mt-12">{t('estimatesNote')}</div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('recentTitle')}</h2>
                <div className="card-sub">{t('recentSub')}</div>
              </div>
              <ArrowLink to="/analytics">{t('analytics')}</ArrowLink>
            </div>
            {overview.recent_attempts.length === 0 ? (
              <div className="mini-empty">
                <Icon name="info" size={16} /> {t('recentEmpty')}
              </div>
            ) : (
              <div className="err-mini-list">
                {overview.recent_attempts.slice(0, 5).map((a) => (
                  <div className="err-mini" key={a.id}>
                    <span className="err-mini-top">
                      <span className="type-dot" style={{ background: a.is_correct ? 'var(--green)' : 'var(--red)' }} />
                      <span className="err-mini-type">{a.is_correct ? t('anCorrect') : t('anWrong')}</span>
                      <span className="err-mini-time">{timeAgo(a.created_at, t as never)}</span>
                    </span>
                    <span className="err-mini-prompt">{a.prompt}</span>
                    <span className="err-mini-topic">{a.skill_title}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('planTitle')}</h2>
                <div className="card-sub">{t('planSub')}</div>
              </div>
              <ArrowLink to="/planner">{t('openPlanner')}</ArrowLink>
            </div>

            {plan.reviews.length > 0 && (
              <>
                <div className="rec-meta mt-12">{t('plReviews')}</div>
                <div className="rec-list mt-12">
                  {plan.reviews.map((review) => (
                    <div className="rec-row" key={review.skill_id}>
                      <div className="rec-row-head">
                        <span className="rec-ico">
                          <Icon name="refresh" size={20} />
                        </span>
                        <span className="rec-title">{review.skill_title}</span>
                        <span className="chip sm amber">{t('kmDueBadge')}</span>
                      </div>
                      <div className="rec-reason">
                        {review.topic_title} · {t('kmOverdueN', { n: review.overdue_days })}
                      </div>
                      <div className="rec-actions">
                        <button type="button" className="btn primary sm" onClick={() => navigate(`/learn?skill=${review.skill_id}`)}>
                          <Icon name="play" size={15} />
                          {t('plReviewBtn')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {plan.goals.length > 0 && (
              <>
                <div className="rec-meta mt-16">{t('plGoals')}</div>
                <div className="stack mt-12">
                  {plan.goals.map((goal) => (
                    <div className="why-factor" key={goal.id}>
                      <span>{goal.title}</span>
                      <b>{goal.subject_title || '—'}</b>
                    </div>
                  ))}
                </div>
              </>
            )}

            {plan.reviews.length === 0 && plan.goals.length === 0 && (
              <div className="mini-empty mt-12">
                <Icon name="check" size={16} /> {t('plReviewsEmpty')}
              </div>
            )}
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('anActivity')}</h2>
                <div className="card-sub">{t('statAttemptsCap', { n: observed.active_days })}</div>
              </div>
              <span className="chip">{t('attemptsN', { n: observed.attempts_total })}</span>
            </div>
            <div className="activity-bars mt-12" aria-hidden="true">
              {activity.map((count, i) => {
                const max = Math.max(1, ...activity)
                return (
                  <span
                    key={overview.activity[i].date}
                    className={`activity-bar${i === activity.length - 1 ? ' today' : ''}`}
                    style={{ height: `${Math.max(6, (count / max) * 100)}%` }}
                    title={overview.activity[i].date}
                  />
                )
              })}
            </div>
            <div className="thinking mt-12">
              {t('anObserved')}: {t('anCorrectN', { n: observed.correct_total })} · {t('anAccuracy')}{' '}
              {fmtPercent(observed.accuracy)} · {observed.last_attempt_at ? fmtDateTime(observed.last_attempt_at, locale) : '—'}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
