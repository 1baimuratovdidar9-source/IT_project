import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import RecommendationCard from '../rec'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText, fmtDate, useToast } from '../ui'
import type { Goal, Recommendation, TodayPlan, TreeResponse } from '../types'

export default function PlannerPage() {
  const { t, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const [plan, setPlan] = useState<TodayPlan | null>(null)
  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [error, setError] = useState('')
  const [skippedNote, setSkippedNote] = useState(false)

  const [goalTitle, setGoalTitle] = useState('')
  const [goalSubject, setGoalSubject] = useState('')
  const [goalDate, setGoalDate] = useState('')
  const [goalBusy, setGoalBusy] = useState(false)
  const [goalError, setGoalError] = useState('')

  const load = useCallback(async () => {
    try {
      const [planRes, treeRes] = await Promise.all([
        api<TodayPlan>('/planner/today'),
        api<TreeResponse>('/knowledge/tree'),
      ])
      setPlan(planRes)
      setTree(treeRes)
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
    setSkippedNote(true)
    await load()
  }

  const accept = (rec: Recommendation) => {
    void api('/recommendations/feedback', {
      method: 'POST',
      body: { skill_id: rec.skill_id, action: rec.action, decision: 'accepted' },
    }).catch(() => {})
  }

  const addGoal = async (e: FormEvent) => {
    e.preventDefault()
    setGoalError('')
    if (!goalTitle.trim()) {
      setGoalError(t('err_validation'))
      return
    }
    setGoalBusy(true)
    try {
      await api('/goals', {
        method: 'POST',
        body: {
          title: goalTitle.trim(),
          subject_id: goalSubject ? Number(goalSubject) : null,
          target_date: goalDate || null,
        },
      })
      setGoalTitle('')
      setGoalSubject('')
      setGoalDate('')
      toast(t('toastSaved'))
      await load()
    } catch (err) {
      setGoalError(apiErrorText(err, t as never))
    } finally {
      setGoalBusy(false)
    }
  }

  const archiveGoal = async (goal: Goal) => {
    try {
      await api(`/goals/${goal.id}`, { method: 'PATCH', body: { status: 'archived' } })
      toast(t('toastSaved'))
      await load()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const deleteGoal = async (goal: Goal) => {
    try {
      await api(`/goals/${goal.id}`, { method: 'DELETE' })
      toast(t('toastDeleted'))
      await load()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  if (!plan || !tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('plEyebrow')} title={t('plTitle')} />
        {error ? <ErrorBox onRetry={() => void load()}>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('plEyebrow')} title={t('plTitle')} sub={t('plSub')} />

      {error && <ErrorBox onRetry={() => void load()}>{error}</ErrorBox>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card flex flex-col gap-2 p-5 max-[640px]:flex-row max-[640px]:items-center max-[640px]:gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-amber/12 text-amber">
            <Icon name="planReview" size={18} />
          </span>
          <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold max-[640px]:ml-auto">{plan.reviews.length}</span>
          <span className="text-[12.5px] text-muted">{t('plReviews')}</span>
        </div>
        <div className="card flex flex-col gap-2 p-5 max-[640px]:flex-row max-[640px]:items-center max-[640px]:gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <Icon name="planRecs" size={18} />
          </span>
          <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold max-[640px]:ml-auto">{plan.recommendations.length}</span>
          <span className="text-[12.5px] text-muted">{t('plRecs')}</span>
        </div>
        <div className="card flex flex-col gap-2 p-5 max-[640px]:flex-row max-[640px]:items-center max-[640px]:gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-green/12 text-green">
            <Icon name="planGoal" size={18} />
          </span>
          <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold max-[640px]:ml-auto">{plan.goals.length}</span>
          <span className="text-[12.5px] text-muted">{t('plGoals')}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="card p-5">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('plReviews')}</h2>
                <div className="card-sub">{t('plReviewsSub')}</div>
              </div>
            </div>
            {plan.reviews.length === 0 ? (
              <div className="mini-empty">
                <Icon name="check" size={16} /> {t('plReviewsEmpty')}
              </div>
            ) : (
              <div className="rec-list">
                {plan.reviews.map((review) => (
                  <div className="flex flex-col gap-2.5" key={review.skill_id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                        <Icon name="planReview" size={20} />
                      </span>
                      <span className="font-display text-[15.5px] font-bold">{review.skill_title}</span>
                      <span className="chip chip-sm chip-amber">{t('kmDueBadge')}</span>
                      <span className="rec-meta">
                        {review.topic_title} · {t('kmOverdueN', { n: review.overdue_days })} · {t('kmReviewAt', { date: fmtDate(review.due_at, locale) })}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(`/learn?skill=${review.skill_id}`)}>
                        <Icon name="play" size={15} />
                        {t('plReviewBtn')}
                      </button>
                      <span className="rec-meta self-center">{t('questionsN', { n: review.question_count })}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="thinking mt-3">{t('plReviewNote')}</div>
          </section>

          <section className="card p-5">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('plRecs')}</h2>
                <div className="card-sub">{t('plRecsSub')}</div>
              </div>
            </div>
            {skippedNote && (
              <div className="hint-box mt-3">
                <Icon name="check" size={15} /> {t('skippedNote')}
              </div>
            )}
            <div className="rec-list">
              {plan.recommendations.map((rec) => (
                <RecommendationCard key={rec.skill_id} rec={rec} onSkip={skip} onAccept={accept} />
              ))}
              {plan.recommendations.length === 0 && (
                <div className="mini-empty">
                  <Icon name="check" size={16} /> {t('noRecsText')}
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section className="card p-5">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('plGoals')}</h2>
                <div className="card-sub">{t('plGoalsSub')}</div>
              </div>
            </div>

            {plan.goals.length === 0 ? (
              <div className="mini-empty mt-3">
                <Icon name="target" size={16} /> {t('plGoalsEmpty')}
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                {plan.goals.map((goal) => (
                  <div className="flex flex-col gap-3 rounded-xl border border-border bg-panel-2 p-4 min-[600px]:flex-row min-[600px]:items-start min-[600px]:justify-between" key={goal.id}>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{goal.title}</div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="chip chip-sm">
                          <Icon name="planKnowledge" size={13} />
                          {goal.subject_title || t('plGoalNoSubject')}
                        </span>
                        {goal.target_date && (
                          <span className="chip chip-sm">
                            <Icon name="planTime" size={13} />
                            {fmtDate(goal.target_date, locale)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => void archiveGoal(goal)}>
                        {t('plArchive')}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void deleteGoal(goal)}
                        title={t('plDeleteGoal')}
                        aria-label={t('plDeleteGoal')}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form className="form mt-5" onSubmit={addGoal}>
              <div className="rec-meta">{t('plAddGoal')}</div>
              <label className="field">
                <span>{t('plGoalTitle')}</span>
                <input
                  className="input"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder={t('plGoalTitlePlaceholder')}
                  maxLength={200}
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>{t('plGoalSubject')}</span>
                  <select className="input" value={goalSubject} onChange={(e) => setGoalSubject(e.target.value)}>
                    <option value="">{t('plGoalNoSubject')}</option>
                    {tree.subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('plGoalDate')}</span>
                  <input className="input" type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} />
                </label>
              </div>
              {goalError && <ErrorBox>{goalError}</ErrorBox>}
              <div>
                <button type="submit" className="btn btn-primary" disabled={goalBusy}>
                  <Icon name="plus" size={16} />
                  {t('plGoalSave')}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}
