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
  topicIcon,
  StatusBar,
  apiErrorText,
  fmtDateTime,
  fmtPercent,
  statusLabel,
  timeAgo,
} from '../ui'
import { ERROR_TYPE_CODES } from '../types'
import type { AnalyticsOverview, BlindSpotsReport, ErrorsReport, Status } from '../types'

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']
const FILTER_CODES = [...ERROR_TYPE_CODES, 'unknown']

export default function AnalyticsPage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [data, setData] = useState<AnalyticsOverview | null>(null)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState<ErrorsReport | null>(null)
  const [errorsError, setErrorsError] = useState('')
  const [errorFilter, setErrorFilter] = useState('all')
  const [blindSpots, setBlindSpots] = useState<BlindSpotsReport | null>(null)
  const [blindError, setBlindError] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    setError('')
    api<AnalyticsOverview>('/analytics/overview')
      .then(setData)
      .catch((err) => setError(apiErrorText(err, t as never)))
  }, [t, tick])

  useEffect(() => {
    setBlindError('')
    api<BlindSpotsReport>('/analytics/blind-spots')
      .then((res) => {
        setBlindSpots(res)
        setBlindError('')
      })
      .catch((err) => setBlindError(apiErrorText(err, t as never)))
  }, [t, tick])

  useEffect(() => {
    const query = errorFilter !== 'all' ? `?error_type=${encodeURIComponent(errorFilter)}` : ''
    setErrorsError('')
    api<ErrorsReport>(`/analytics/errors${query}`)
      .then((res) => {
        setErrors(res)
        setErrorsError('')
      })
      .catch((err) => setErrorsError(apiErrorText(err, t as never)))
  }, [errorFilter, t, tick])

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow={t('anEyebrow')} title={t('anTitle')} />
        {error ? <ErrorBox onRetry={() => setTick((n) => n + 1)}>{error}</ErrorBox> : <Loader />}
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
  const sq = (level: number) => (level > 0 ? `day-sq day-sq-${Math.min(4, level)}` : 'day-sq')

  return (
    <div className="page">
      <PageHead eyebrow={t('anEyebrow')} title={t('anTitle')} sub={t('anSub')} />

      {error && <ErrorBox onRetry={() => setTick((n) => n + 1)}>{error}</ErrorBox>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anObserved')}</h2>
              <div className="card-sub">{t('anObservedSub')}</div>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
              <span className="text-xs font-medium text-muted">{t('anAttempts')}</span>
              <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">{observed.attempts_total}</span>
              <span className="text-xs text-muted">{t('anCorrectN', { n: observed.correct_total })}</span>
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
              <span className="text-xs font-medium text-muted">{t('anAccuracy')}</span>
              <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">
                {observed.accuracy === null ? '—' : `${Math.round(observed.accuracy * 100)}%`}
              </span>
              <span className="text-xs text-muted">{t('statAccuracyCap')}</span>
            </div>
          </div>
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-[15.5px] font-bold">
                {t('anActiveDays')} <span className="font-sans text-[13px] font-normal text-muted">· {t('anLastDays', { n: activeHistory.length })}</span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                <span className="chip chip-sm">{t('anActiveTotal', { n: observed.active_days })}</span>
                <span className="chip chip-sm">{t('anStreakN', { n: activeStreak })}</span>
              </span>
            </div>
            <div className="mt-3 overflow-x-auto pb-1">
              <div className="grid w-max grid-flow-col grid-rows-[repeat(5,14px)] gap-[3px]" aria-label={t('anStreakTitle')}>
                {activeHistory.map((day) => {
                  const attempts = day.attempts ?? (day.active ? 1 : 0)
                  const level = Math.min(4, attempts)
                  const dateLabel = new Date(`${day.date}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
                  return <span key={day.date} className={sq(level)} title={`${dateLabel} · ${t('anDayAttempts', { n: attempts })}`} />
                })}
              </div>
            </div>
            <div className="mt-1 hidden text-[11px] text-muted max-[900px]:block">{t('anHeatScroll')}</div>
            <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <span>{t('anLegendLess')}</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span key={level} className={sq(level)} aria-hidden="true" />
              ))}
              <span>{t('anLegendMore')}</span>
            </div>
            <div className="thinking mt-3">{t('anStreakHint')}</div>
            <div className="thinking mt-3">
              {observed.last_attempt_at ? fmtDateTime(observed.last_attempt_at, locale) : t('noData')}
            </div>
          </div>
        </section>

        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anEstimated')}</h2>
              <div className="card-sub">{t('anEstimatedSub')}</div>
            </div>
          </div>
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-[15.5px] font-bold">{t('anCoverage')}</span>
              <span className="rec-meta">
                {t('anAssessed')}: {estimated.skills_assessed} {t('anOf', { n: estimated.skills_total })} · {coveragePct}%
              </span>
            </div>
            <div className="bar mt-3">
              <span style={{ width: `${coveragePct}%`, background: 'var(--accent)' }} />
            </div>
          </div>
          <div className="mt-5">
            <StatusBar
              segments={STATUS_ORDER.map((status) => ({
                key: status,
                value: estimated.status_counts[status] || 0,
                label: statusLabel(status, t as never),
                color: STATUS_COLORS[status],
              }))}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {STATUS_ORDER.map((status) => (
              <span className="chip chip-sm" key={status}>
                <span className="type-dot" style={{ background: STATUS_COLORS[status] }} />
                {statusLabel(status, t as never)} <b>{estimated.status_counts[status] || 0}</b>
              </span>
            ))}
          </div>
          <p className="thinking mt-3">{t('anSeparateNote')}</p>
          <p className="thinking mt-3">{t('anModel', { model: estimated.model_version })}</p>
        </section>
      </div>

      <section className="card p-5">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('blindTitle')}</h2>
            <div className="card-sub">{t('blindSub')}</div>
          </div>
          {blindSpots && blindSpots.total > 0 && (
            <span className="chip chip-sm">
              {t('blindTotal', {
                n: blindSpots.total,
                w: blindSpots.weak,
                u: blindSpots.unchecked,
              })}
            </span>
          )}
        </div>
        {blindError && <ErrorBox onRetry={() => setTick((n) => n + 1)}>{blindError}</ErrorBox>}
        {!blindSpots ? (
          <Loader />
        ) : blindSpots.items.length === 0 ? (
          <div className="mini-empty mt-3">
            <Icon name="check" size={16} /> {t('blindEmpty')}
          </div>
        ) : (
          <>
            <p className="thinking mt-2">{t('blindNote')}</p>
            <div className="rec-list">
              {blindSpots.items.map((item) => (
                <div className="flex flex-col gap-2.5" key={item.skill_id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[15.5px] font-bold">{item.skill_title}</span>
                    <span
                      className="chip chip-sm"
                      style={{
                        color: item.reason === 'weak' ? 'var(--red)' : undefined,
                        borderColor: item.reason === 'weak' ? 'var(--red)' : undefined,
                      }}
                    >
                      {item.reason === 'weak' ? t('blindWeak') : t('blindUnchecked')}
                      {item.reason === 'weak' && item.mastery !== null
                        ? ` · ${t('blindMastery', { n: Math.round(item.mastery * 100) })}`
                        : ''}
                    </span>
                    <span className="rec-meta">{item.topic_title}</span>
                  </div>
                  <div className="text-sm text-text-2">{item.message}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate(`/learn?skill=${item.skill_id}`)}
                    >
                      <Icon name="play" size={14} />
                      {t('blindCheck')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card p-5">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('anActivity')}</h2>
            <div className="card-sub">{t('anActivitySub')}</div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 rounded-sm bg-gradient-to-b from-blue to-blue/40" />
              {t('anLegendAttempts')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-green" />
              {t('anLegendAccuracy')}
            </span>
            <span className="chip chip-sm">{t('anLegendToday')}</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 max-[560px]:grid-cols-1">
          <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-panel-2 px-4 py-3">
            <span className="font-display text-xl leading-none font-extrabold">{actTotal}</span>
            <span className="text-xs text-muted">{t('anActAttempts')}</span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-panel-2 px-4 py-3">
            <span className="font-display text-xl leading-none font-extrabold">{actActiveDays}</span>
            <span className="text-xs text-muted">{t('anActActive')}</span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-panel-2 px-4 py-3">
            <span className="font-display text-xl leading-none font-extrabold">{actAccuracy === null ? '—' : `${actAccuracy}%`}</span>
            <span className="text-xs text-muted">{t('anActAccuracy')}</span>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <ActivityChart
            daily={activity}
            locale={locale}
            labels={{ attempts: t('anLegendAttempts'), accuracy: t('anLegendAccuracy'), today: t('anLegendToday') }}
            ariaLabel={t('anChartLabel')}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anTopics')}</h2>
              <div className="card-sub">{t('anTopicsSub')}</div>
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="data-table min-w-[520px]">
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
                      <span className="inline-flex items-center gap-2">
                        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent-text">
                          <Icon name={topicIcon(topic.title)} size={13} />
                        </span>
                        <b className="text-text">{topic.title}</b>
                      </span>
                    </td>
                    <td>
                      {topic.skills_assessed} / {topic.skills_total}
                      <div className="bar mt-2" style={{ minWidth: 70 }}>
                        <span style={{ width: `${Math.round(topic.coverage * 100)}%`, background: 'var(--blue)' }} />
                      </div>
                    </td>
                    <td>
                      {topic.avg_mastery === null ? (
                        <span className="text-muted">{t('anNoMastery')}</span>
                      ) : (
                        <>
                          <b className="text-text">{fmtPercent(topic.avg_mastery)}</b>
                          <div className="bar mt-2" style={{ minWidth: 70 }}>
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

        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('anAttention')}</h2>
              <div className="card-sub">{t('anAttentionSub')}</div>
            </div>
          </div>
          {data.needing_attention.length === 0 ? (
            <div className="mini-empty mt-3">
              <Icon name="check" size={16} /> {t('anAttentionEmpty')}
            </div>
          ) : (
            <div className="rec-list">
              {data.needing_attention.map((item) => (
                <div className="flex flex-col gap-2.5" key={item.skill_id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                      <Icon name={ACTION_ICONS[item.action]} size={18} />
                    </span>
                    <span className="font-display text-[15.5px] font-bold">{item.skill_title}</span>
                    <span className="chip chip-sm">{t(`action_${item.action}` as never)}</span>
                    <span className="rec-meta">
                      {item.topic_title} · {fmtPercent(item.mastery)}
                    </span>
                  </div>
                  <div className="text-sm text-text-2">{item.explanation_short}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(`/learn?skill=${item.skill_id}`)}>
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

      <section className="card p-5">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('anErrors')}</h2>
            <div className="card-sub">{t('anErrorsSub')}</div>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            <span>{t('anErrorsFilter')}</span>
            <select
              className="input w-auto py-1.5 text-sm"
              value={errorFilter}
              onChange={(e) => setErrorFilter(e.target.value)}
              aria-label={t('anErrorsFilter')}
            >
              <option value="all">{t('anErrorsAll')}</option>
              {FILTER_CODES.map((code) => (
                <option key={code} value={code}>
                  {t(`errorType_${code}` as never)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {errorsError && <ErrorBox onRetry={() => setTick((n) => n + 1)}>{errorsError}</ErrorBox>}
        {!errors ? (
          <Loader />
        ) : errors.total_wrong === 0 ? (
          <div className="mini-empty mt-3">
            <Icon name="check" size={16} /> {t('anErrorsEmpty')}
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-display text-[calc(var(--num-scale)*22px)] leading-none font-extrabold">
                    {errors.total_wrong}
                  </span>
                  <span className="text-xs text-muted">
                    {t('anErrorsTotal')} · {t('anErrorsUnclassified')}:{' '}
                    {errors.types.find((item) => item.code === 'unknown')?.count ?? 0}
                  </span>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {errors.types
                    .filter((item) => item.count > 0)
                    .map((item) => (
                      <div key={item.code} className="flex items-center gap-2 text-[13px]">
                        <span className="w-44 shrink-0 truncate">{t(`errorType_${item.code}` as never)}</span>
                        <div className="bar flex-1">
                          <span
                            style={{
                              width: `${Math.round((item.count / errors.total_wrong) * 100)}%`,
                              background: 'var(--red)',
                            }}
                          />
                        </div>
                        <b className="w-6 text-right">{item.count}</b>
                      </div>
                    ))}
                </div>
              </div>
              <div>
                <div className="rec-meta">{t('anErrorsWeeks')}</div>
                <div className="mt-3 overflow-x-auto">
                  <table className="data-table min-w-[420px]">
                    <thead>
                      <tr>
                        <th>{t('anErrorsWeeks')}</th>
                        <th>{t('anErrorsTotal')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {errors.weeks.map((week) => (
                        <tr key={week.week_start}>
                          <td className="whitespace-nowrap">
                            {new Date(`${week.week_start}T00:00:00`).toLocaleDateString(locale, {
                              day: 'numeric',
                              month: 'short',
                            })}
                          </td>
                          <td>
                            <b>{week.total}</b>
                            {week.total > 0 && (
                              <span className="ml-2 text-xs text-muted">
                                {Object.entries(week.counts)
                                  .map(([code, n]) => `${t(`errorType_${code}` as never)}: ${n}`)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div className="mt-5">
              <div className="rec-meta">{t('anErrorsRecent')}</div>
              {errors.recent.length === 0 ? (
                <div className="mini-empty mt-3">
                  <Icon name="info" size={16} /> {t('noData')}
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="data-table min-w-[600px]">
                    <thead>
                      <tr>
                        <th>{t('anColTime')}</th>
                        <th>{t('anColQuestion')}</th>
                        <th>{t('anColSkill')}</th>
                        <th>{t('anColErrorType')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {errors.recent.map((item) => (
                        <tr key={item.id}>
                          <td className="whitespace-nowrap" title={fmtDateTime(item.created_at, locale)}>
                            {timeAgo(item.created_at, t as never)}
                          </td>
                          <td className="max-w-80">{item.prompt}</td>
                          <td>{item.skill_title}</td>
                          <td>
                            <span className="chip chip-sm">
                              <Icon name="x" size={13} />
                              {t(`errorType_${item.error_type}` as never)}
                            </span>
                            {item.error_note && <div className="thinking mt-1">{item.error_note}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <section className="card p-5">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('anRecent')}</h2>
            <div className="card-sub">{t('anRecentSub')}</div>
          </div>
        </div>
        {data.recent_attempts.length === 0 ? (
          <div className="mini-empty mt-3">
            <Icon name="info" size={16} /> {t('recentEmpty')}
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table min-w-[560px]">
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
                    <td className="whitespace-nowrap" title={fmtDateTime(a.created_at, locale)}>
                      {timeAgo(a.created_at, t as never)}
                    </td>
                    <td className="max-w-80">{a.prompt}</td>
                    <td>{a.skill_title}</td>
                    <td>
                      <span className="chip chip-sm" style={{ color: a.is_correct ? 'var(--green)' : 'var(--red)' }}>
                        <Icon name={a.is_correct ? 'check' : 'x'} size={13} />
                        {a.is_correct ? t('anCorrect') : t('anWrong')}
                      </span>
                      {a.hints_used && <div className="thinking mt-1">{t('anHints')}</div>}
                      {a.solution_seen && <div className="thinking mt-1">{t('anSolution')}</div>}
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
