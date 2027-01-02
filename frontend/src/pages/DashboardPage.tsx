import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { ActivityChart } from '../charts'
import RecommendationCard from '../rec'
import SearchBox from '../SearchBox'
import { clearSessionDraft, loadSessionDraft } from '../sessionDraft'
import Tour from '../Tour'
import {
  ACTION_ICONS,
  ArrowLink,
  EmptyState,
  ErrorBox,
  Icon,
  PageHead,
  Ring,
  Skeleton,
  STATUS_COLORS,
  fmtDateTime,
  fmtPercent,
  timeAgo,
  todayLabel,
  apiErrorText,
  statusLabel,
  topicIcon,
} from '../ui'
import type { AnalyticsOverview, Recommendation, TodayPlan } from '../types'
import Heatmap from '../Heatmap'

const QUICK_ACTIONS = [
  { to: '/session', icon: 'learn', key: 'startPractice' },
  { to: '/knowledge', icon: 'knowledge', key: 'knowledge' },
  { to: '/graph', icon: 'graph', key: 'graphCalc' },
  { to: '/library', icon: 'library', key: 'library' },
] as const

export default function DashboardPage() {
  const { user } = useAuth()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null)
  const [plan, setPlan] = useState<TodayPlan | null>(null)
  const [recs, setRecs] = useState<Recommendation[]>([])
  const [error, setError] = useState('')
  const [skipped, setSkipped] = useState(false)
  const [hasDraft, setHasDraft] = useState(() => !!loadSessionDraft(user?.id))
  const [onboardingHidden, setOnboardingHidden] = useState(() => {
    try {
      return localStorage.getItem('astra_onboarding_dismissed') === '1'
    } catch {
      return false
    }
  })

  const dismissOnboarding = () => {
    setOnboardingHidden(true)
    try {
      localStorage.setItem('astra_onboarding_dismissed', '1')
    } catch {
      /* ignore */
    }
  }

  const load = useCallback(async () => {
    try {
      const [o, p, r] = await Promise.all([
        api<AnalyticsOverview>('/analytics/overview?days=84'),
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

  const startNewSession = () => {
    clearSessionDraft(user?.id)
    setHasDraft(false)
    navigate('/session')
  }

  const skip = async (rec: Recommendation) => {
    await api('/recommendations/feedback', {
      method: 'POST',
      body: { skill_id: rec.skill_id, action: rec.action, decision: 'skipped' },
    })
    setSkipped(true)
    await load()
  }

  const startRec = (rec: Recommendation) => {
    void api('/recommendations/feedback', {
      method: 'POST',
      body: { skill_id: rec.skill_id, action: rec.action, decision: 'accepted' },
    }).catch(() => {})
    navigate('/session')
  }

  if (!overview || !plan) {
    return (
      <div className="page">
        <PageHead eyebrow={todayLabel(locale)} title={t('greetingTitle', { name: user?.name || '' })} />
        {error ? <ErrorBox onRetry={() => void load()}>{error}</ErrorBox> : (
          <div className="grid gap-4">
            <Skeleton lines={4} />
            <Skeleton lines={3} />
            <Skeleton lines={5} />
          </div>
        )}
      </div>
    )
  }

  const { observed, estimated } = overview
  const coveragePct = Math.round(estimated.evidence_coverage * 100)
  const accuracyPct = observed.accuracy === null ? null : Math.round(observed.accuracy * 100)
  const firstRec = recs[0]
  const restRecs = recs.slice(1)
  const firstRecSkill = firstRec?.skill_id
  const topTopics = [...overview.topics]
    .sort((a, b) => (b.avg_mastery ?? -1) - (a.avg_mastery ?? -1))
    .slice(0, 6)

  const kpis = [
    {
      key: 'coverage',
      icon: 'knowledge',
      label: t('statCoverage'),
      value: (
        <>
          {estimated.skills_assessed}
          <span className="text-base font-semibold text-muted"> / {estimated.skills_total}</span>
        </>
      ),
      caption: `${t('anCoverage')}: ${coveragePct}%`,
    },
    {
      key: 'accuracy',
      icon: 'target',
      label: t('statAccuracy'),
      value: accuracyPct === null ? '—' : `${accuracyPct}%`,
      caption: t('anCorrectN', { n: observed.correct_total }),
    },
    {
      key: 'attempts',
      icon: 'analytics',
      label: t('statAttempts'),
      value: observed.attempts_total,
      caption: t('statAttemptsCap', { n: observed.active_days }),
    },
    {
      key: 'due',
      icon: 'refresh',
      label: t('statDue'),
      value: plan.reviews.length,
      caption: t('goalsN', { n: plan.goals.length }),
    },
  ]

  const tip = (() => {
    if (plan.reviews.length > 0) {
      return {
        icon: 'refresh',
        title: t('tipReviewT'),
        text: t('tipReviewX', { n: plan.reviews.length }),
        label: t('openPlanner'),
        onClick: () => navigate('/planner'),
      }
    }
    if (observed.attempts_total === 0) {
      return {
        icon: 'play',
        title: t('tipStartT'),
        text: t('tipStartX'),
        label: t('accept'),
        onClick: () => navigate('/session'),
      }
    }
    if (observed.accuracy !== null && observed.attempts_total >= 5 && observed.accuracy < 0.6) {
      return {
        icon: 'lightbulb',
        title: t('tipErrorsT'),
        text: t('tipErrorsX'),
        label: firstRecSkill ? t('accept') : t('learn'),
        onClick: () => navigate('/session'),
      }
    }
    if (estimated.evidence_coverage < 0.25) {
      return {
        icon: 'knowledge',
        title: t('tipExploreT'),
        text: t('tipExploreX'),
        label: t('knowledge'),
        onClick: () => navigate('/knowledge'),
      }
    }
    if (plan.goals.length === 0) {
      return {
        icon: 'target',
        title: t('tipGoalT'),
        text: t('tipGoalX'),
        label: t('openPlanner'),
        onClick: () => navigate('/planner'),
      }
    }
    return {
      icon: 'sparkles',
      title: t('tipKeepT'),
      text: t('tipKeepX'),
      label: firstRecSkill ? t('accept') : t('learn'),
      onClick: () => navigate('/session'),
    }
  })()

  return (
    <div className="page">
      <Tour />
      <PageHead eyebrow={todayLabel(locale)} title={t('greetingTitle', { name: user?.name || '' })} sub={t('greetingSub')}>
        {hasDraft && (
          <button type="button" className="btn btn-soft" onClick={startNewSession}>
            <Icon name="refresh" size={16} />
            {t('newSession')}
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => navigate('/session')}>
          <Icon name="play" size={16} />
          {hasDraft ? t('continueSession') : t('startPractice')}
        </button>
      </PageHead>

      <SearchBox />

      {error && <ErrorBox onRetry={() => void load()}>{error}</ErrorBox>}

      {observed.attempts_total === 0 && !onboardingHidden && (
        <section className="card p-5" aria-labelledby="onboarding-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="onboarding-title">
                {t('onboardTitle')}
              </h2>
              <div className="card-sub">{t('onboardSub')}</div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('/placement')}>
                <Icon name="target" size={14} />
                {t('placementCardButton')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={dismissOnboarding}>
                {t('onboardDismiss')}
              </button>
            </div>
          </div>
          <ol className="mt-4 flex list-none flex-col gap-3 p-0">
            <li className="flex flex-wrap items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-bold text-accent-text">1</span>
              <span className="min-w-0 flex-1 text-sm text-text-2">{t('onboardStep1')}</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/session')}>
                <Icon name="play" size={14} />
                {t('onboardStart')}
              </button>
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-bold text-accent-text">2</span>
              <span className="min-w-0 flex-1 text-sm text-text-2">{t('onboardStep2')}</span>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('/learn')}>
                {t('onboardLearn')}
              </button>
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-bold text-accent-text">3</span>
              <span className="min-w-0 flex-1 text-sm text-text-2">{t('onboardStep3')}</span>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('/library')}>
                <Icon name="folder" size={14} />
                {t('onboardLibrary')}
              </button>
            </li>
          </ol>
        </section>
      )}

      <nav className="flex flex-wrap gap-2 min-[901px]:hidden" aria-label={t('quickActions')}>
        {QUICK_ACTIONS.map((item) => (
          <Link key={item.to} to={item.to} className="btn btn-soft">
            <Icon name={item.icon} size={18} />
            {t(item.key)}
          </Link>
        ))}
      </nav>

      {/* first screen: next action and today's plan */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {firstRec ? (
          <section className="card flex min-w-0 flex-col gap-4 border-accent/30 bg-gradient-to-br from-accent/15 via-panel to-panel p-5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--accent)_18%,transparent),0_20px_40px_-24px_color-mix(in_srgb,var(--accent)_30%,transparent)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 basis-60">
                <div className="eyebrow">{t('focusTitle')}</div>
                <h2 className="mt-1 font-display text-[clamp(calc(var(--num-scale)*20px),2.4vw,calc(var(--num-scale)*28px))] leading-tight font-extrabold tracking-[-0.02em]">
                  {firstRec.skill_title}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-2">{firstRec.explanation.short}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="chip chip-sm">
                    <Icon name={ACTION_ICONS[firstRec.action]} size={13} />
                    {t(`action_${firstRec.action}` as never)}
                  </span>
                  <span className="badge">
                    <span className="badge-dot" style={{ background: STATUS_COLORS[firstRec.state.status] }} />
                    {statusLabel(firstRec.state.status, t as never)}
                  </span>
                  <span className="rec-meta">
                    {firstRec.topic_title} · {t('questionsN', { n: firstRec.question_count })}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1.5">
                <Ring
                  value={firstRec.state.mastery === null ? 0 : Math.round(firstRec.state.mastery * 100)}
                  size={84}
                  stroke={8}
                >
                  <div className="font-display text-base font-extrabold">{fmtPercent(firstRec.state.mastery)}</div>
                </Ring>
                <span className="text-[10px] tracking-wide text-muted uppercase">{t('estimateLabel')}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => startRec(firstRec)}>
                <Icon name="play" size={15} />
                {t('accept')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void skip(firstRec)}>
                {t('skip')}
              </button>
            </div>
          </section>
        ) : (
          <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <div className="eyebrow">{t('focusTitle')}</div>
              <div className="card-sub">{t('focusEmpty')}</div>
            </div>
            <ArrowLink to="/knowledge">{t('knowledge')}</ArrowLink>
          </section>
        )}

        <section className="card min-w-0 p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('planTitle')}</h2>
              <div className="card-sub">{t('planSub')}</div>
            </div>
            <ArrowLink to="/planner">{t('openPlanner')}</ArrowLink>
          </div>

          {plan.reviews.length > 0 && (
            <>
              <div className="rec-meta mt-3">{t('plReviews')}</div>
              <div className="rec-list mt-0">
                {plan.reviews.map((review) => (
                  <div className="flex flex-col gap-2.5" key={review.skill_id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                        <Icon name="refresh" size={20} />
                      </span>
                      <span className="font-display text-[15.5px] font-bold">{review.skill_title}</span>
                      <span className="chip chip-sm chip-amber">{t('kmDueBadge')}</span>
                    </div>
                    <div className="text-sm text-text-2">
                      {review.topic_title} · {t('kmOverdueN', { n: review.overdue_days })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(`/learn?skill=${review.skill_id}`)}>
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
              <div className="rec-meta mt-4">{t('plGoals')}</div>
              <div className="mt-2 flex flex-col gap-2">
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
            <div className="mini-empty mt-3">
              <Icon name="check" size={16} /> {t('plReviewsEmpty')}
            </div>
          )}
        </section>
      </div>

      {/* 4 short KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <section className="card flex flex-col p-4 sm:p-5" key={kpi.key}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12px] leading-snug font-medium text-muted">{kpi.label}</div>
                <div className="mt-1.5 font-display text-[calc(var(--num-scale)*28px)] leading-none font-extrabold tracking-[-0.03em]">
                  {kpi.value}
                </div>
              </div>
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <Icon name={kpi.icon} size={18} />
              </span>
            </div>
            <div className="mt-2 text-[11.5px] leading-relaxed text-muted">{kpi.caption}</div>
          </section>
        ))}
      </div>

      <section className="card flex flex-wrap items-center justify-between gap-4 p-5" aria-labelledby="streak-title">
        <div>
          <h2 className="card-title" id="streak-title">{t('dashStreak')}</h2>
          <div className="mt-1 font-display text-[calc(var(--num-scale)*32px)] leading-none font-extrabold">
            {overview.observed.active_streak ?? 0}
          </div>
          <div className="card-sub mt-1">{t('dashStreakSub')}</div>
        </div>
        <Heatmap daily={overview.activity} label={t('dashHeatmap', { n: 84 })} />
      </section>

      {/* activity calendar + topics block */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)]">
        <section className="card min-w-0 p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anActivity')}</h2>
              <div className="card-sub">{t('anActivitySub')}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="chip chip-sm">
                <span className="type-dot" style={{ background: 'var(--blue)' }} />
                {t('anLegendAttempts')}
              </span>
              <span className="chip chip-sm">
                <span className="type-dot" style={{ background: 'var(--green)' }} />
                {t('anLegendAccuracy')}
              </span>
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <ActivityChart
              daily={overview.activity.slice(-28)}
              locale={locale}
              labels={{ attempts: t('anLegendAttempts'), accuracy: t('anLegendAccuracy'), today: t('anLegendToday') }}
              ariaLabel={t('anChartLabel')}
            />
          </div>
          <div className="thinking mt-3">
            {t('anObserved')}: {t('anCorrectN', { n: observed.correct_total })} · {t('anAccuracy')}{' '}
            {fmtPercent(observed.accuracy)} · {observed.last_attempt_at ? fmtDateTime(observed.last_attempt_at, locale) : '—'}
          </div>
        </section>

        <section className="card min-w-0 p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anTopics')}</h2>
              <div className="card-sub">{t('anTopicsSub')}</div>
            </div>
            <ArrowLink to="/analytics">{t('dashTopicsAll')}</ArrowLink>
          </div>
          {topTopics.length === 0 ? (
            <div className="mini-empty mt-3">
              <Icon name="info" size={16} /> {t('dashTopicsEmpty')}
            </div>
          ) : (
            <div className="mt-3 flex flex-col divide-y divide-border">
              {topTopics.map((topic) => (
                <div className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0" key={topic.id}>
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                      <Icon name={topicIcon(topic.title)} size={14} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{topic.title}</span>
                    <span className="shrink-0 text-xs font-bold text-text">
                      {topic.avg_mastery === null ? '—' : fmtPercent(topic.avg_mastery)}
                    </span>
                  </div>
                  <div className="bar h-1">
                    <span
                      style={{
                        width: `${topic.avg_mastery === null ? 0 : Math.round(topic.avg_mastery * 100)}%`,
                        background: 'var(--accent)',
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-muted">
                    {t('anColCoverage')}: {Math.round(topic.coverage * 100)}% · {t('anColSkills')}: {topic.skills_assessed} / {topic.skills_total}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {(restRecs.length > 0 || skipped) && (
            <section className="card p-5">
              <div className="card-head">
                <div>
                  <h2 className="card-title">{t('recsTitle')}</h2>
                  <div className="card-sub">{t('recsSub')}</div>
                </div>
              </div>
              {skipped && (
                <div className="hint-box mt-3">
                  <Icon name="check" size={15} /> {t('skippedNote')}
                </div>
              )}
              <div className="rec-list">
                {restRecs.map((rec) => (
                  <RecommendationCard key={rec.skill_id} rec={rec} onSkip={skip} />
                ))}
                {restRecs.length === 0 && <EmptyState icon="check" title={t('noRecsTitle')} text={t('noRecsText')} />}
              </div>
              <div className="thinking mt-3">{t('estimatesNote')}</div>
            </section>
          )}

          <section className="card p-5">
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
              <div className="mt-3 flex flex-col divide-y divide-border">
                {overview.recent_attempts.slice(0, 5).map((a) => (
                  <div className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0" key={a.id}>
                    <span className="flex items-center gap-2 text-xs">
                      <span className="type-dot" style={{ background: a.is_correct ? 'var(--green)' : 'var(--red)' }} />
                      <span className="font-semibold">{a.is_correct ? t('anCorrect') : t('anWrong')}</span>
                      <span className="ml-auto text-muted">{timeAgo(a.created_at, t as never)}</span>
                    </span>
                    <span className="text-[13.5px] text-text">{a.prompt}</span>
                    <span className="text-xs text-muted">{a.skill_title}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section className="card flex flex-col gap-2 bg-gradient-to-br from-accent/12 via-panel to-panel p-5">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <Icon name={tip.icon} size={19} />
              </span>
              <span className="text-[11px] font-bold tracking-[0.12em] text-accent-text uppercase">{t('tipTitle')}</span>
            </div>
            <div className="font-display text-lg font-bold">{tip.title}</div>
            <p className="text-sm leading-relaxed text-text-2">{tip.text}</p>
            <div>
              <button type="button" className="btn btn-soft btn-sm" onClick={tip.onClick}>
                {tip.label}
                <Icon name="arrowRight" size={15} />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
