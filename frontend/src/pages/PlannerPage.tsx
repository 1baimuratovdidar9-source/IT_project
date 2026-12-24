import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import RecommendationCard from '../rec'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText, fmtDate } from '../ui'
import type { Goal, Recommendation, TodayPlan, TreeResponse } from '../types'

export default function PlannerPage() {
  const { t, locale } = useI18n()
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
      await load()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const deleteGoal = async (goal: Goal) => {
    try {
      await api(`/goals/${goal.id}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  if (!plan || !tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('plEyebrow')} title={t('plTitle')} />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('plEyebrow')} title={t('plTitle')} sub={t('plSub')} />

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="planner-summary">
        <div className="card pad planner-stat">
          <span className="planner-stat-ico amber">
            <Icon name="refresh" size={18} />
          </span>
          <span className="planner-stat-val">{plan.reviews.length}</span>
          <span className="planner-stat-lbl">{t('plReviews')}</span>
        </div>
        <div className="card pad planner-stat">
          <span className="planner-stat-ico accent">
            <Icon name="sparkles" size={18} />
          </span>
          <span className="planner-stat-val">{plan.recommendations.length}</span>
          <span className="planner-stat-lbl">{t('plRecs')}</span>
        </div>
        <div className="card pad planner-stat">
          <span className="planner-stat-ico green">
            <Icon name="target" size={18} />
          </span>
          <span className="planner-stat-val">{plan.goals.length}</span>
          <span className="planner-stat-lbl">{t('plGoals')}</span>
        </div>
      </div>

      <div className="two-col">
        <div className="stack">
          <section className="card pad">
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
              <div className="rec-list mt-12">
                {plan.reviews.map((review) => (
                  <div className="rec-row" key={review.skill_id}>
                    <div className="rec-row-head">
                      <span className="rec-ico">
                        <Icon name="refresh" size={20} />
                      </span>
                      <span className="rec-title">{review.skill_title}</span>
                      <span className="chip sm amber">{t('kmDueBadge')}</span>
                      <span className="rec-meta">
                        {review.topic_title} · {t('kmOverdueN', { n: review.overdue_days })} · {t('kmReviewAt', { date: fmtDate(review.due_at, locale) })}
                      </span>
                    </div>
                    <div className="rec-actions">
                      <button type="button" className="btn primary sm" onClick={() => navigate(`/learn?skill=${review.skill_id}`)}>
                        <Icon name="play" size={15} />
                        {t('plReviewBtn')}
                      </button>
                      <span className="rec-meta" style={{ alignSelf: 'center' }}>
                        {t('questionsN', { n: review.question_count })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="thinking mt-12">{t('plReviewNote')}</div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('plRecs')}</h2>
                <div className="card-sub">{t('plRecsSub')}</div>
              </div>
            </div>
            {skippedNote && (
              <div className="hint-box mt-12">
                <Icon name="check" size={15} /> {t('skippedNote')}
              </div>
            )}
            <div className="rec-list mt-12">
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

        <div className="stack">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('plGoals')}</h2>
                <div className="card-sub">{t('plGoalsSub')}</div>
              </div>
            </div>

            {plan.goals.length === 0 ? (
              <div className="mini-empty mt-12">
                <Icon name="target" size={16} /> {t('plGoalsEmpty')}
              </div>
            ) : (
              <div className="stack mt-12">
                {plan.goals.map((goal) => (
                  <div className="own-question-row goal-row" key={goal.id}>
                    <div className="own-main">
                      <div className="own-prompt">{goal.title}</div>
                      <div className="chip-list goal-chips">
                        <span className="chip sm">
                          <Icon name="knowledge" size={13} />
                          {goal.subject_title || t('plGoalNoSubject')}
                        </span>
                        {goal.target_date && (
                          <span className="chip sm">
                            <Icon name="clock" size={13} />
                            {fmtDate(goal.target_date, locale)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="node-actions">
                      <button type="button" className="btn soft sm" onClick={() => void archiveGoal(goal)}>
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

            <form className="form mt-16" onSubmit={addGoal}>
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
                <button type="submit" className="btn primary" disabled={goalBusy}>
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
