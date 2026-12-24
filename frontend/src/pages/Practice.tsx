import { useRef, useState } from 'react'
import { api } from '../api'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, fmtDecimal, fmtPercent, statusLabel, apiErrorText, STATUS_COLORS } from '../ui'
import type { AttemptResult, Question, SkillState } from '../types'

interface Props {
  queue: Question[]
  skillTitle: string
  source: 'verified' | 'mine'
  onExit: () => void
  onRestart: (() => void) | null
  restartBusy?: boolean
}

export default function Practice({ queue, skillTitle, source, onExit, onRestart, restartBusy }: Props) {
  const { t } = useI18n()
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [results, setResults] = useState<Record<number, AttemptResult>>({})
  const [solutions, setSolutions] = useState<Record<number, string>>({})
  const [solutionOpen, setSolutionOpen] = useState<Record<number, boolean>>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(queue.length === 0)
  const [summary, setSummary] = useState<{ attempted: number; correct: number; updates: Record<number, SkillState> }>({
    attempted: 0,
    correct: 0,
    updates: {},
  })
  const startedAt = useRef<Record<number, number>>({})

  if (queue.length === 0) {
    return (
      <div className="stack">
        <div className="mini-empty">
          <Icon name="info" size={16} /> {t('queueEmptyText')}
        </div>
        <div>
          <button type="button" className="btn soft" onClick={onExit}>
            <Icon name="arrowLeft" size={16} />
            {t('backToSkills')}
          </button>
        </div>
      </div>
    )
  }

  const goTo = (target: number) => {
    if (target < 0 || target >= queue.length) return
    setError('')
    setIndex(target)
    if (!startedAt.current[target]) startedAt.current[target] = Date.now()
  }

  const toggleSolution = async (target: number, questionId: number) => {
    setError('')
    if (solutionOpen[target]) {
      setSolutionOpen((prev) => ({ ...prev, [target]: false }))
      return
    }
    if (solutions[target] === undefined) {
      try {
        const res = await api<{ explanation: string }>(`/questions/${questionId}/solution`)
        setSolutions((prev) => ({ ...prev, [target]: res.explanation || '—' }))
      } catch (err) {
        setError(apiErrorText(err, t as never))
        return
      }
    }
    setSolutionOpen((prev) => ({ ...prev, [target]: true }))
  }

  if (finished) {
    const updates = Object.values(summary.updates)
    return (
      <div className="stack">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('reviewTitle')}</h2>
              <div className="card-sub">{t('reviewSub')}</div>
            </div>
          </div>
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="review-list mt-12">
            {queue.map((item, i) => {
              const res = results[i]
              const rawAnswer = answers[i]
              const answerText = rawAnswer
                ? item.type === 'single_choice'
                  ? item.options.find((opt) => opt.id === rawAnswer)?.text || rawAnswer
                  : rawAnswer
                : ''
              const solution = solutions[i]
              return (
                <div className="review-item" key={item.id}>
                  <div className="review-head">
                    <span className="review-num">{i + 1}</span>
                    <span className="review-prompt">{item.prompt}</span>
                    <span
                      className="chip sm"
                      style={{ color: res ? (res.validation.is_correct ? 'var(--green)' : 'var(--red)') : undefined }}
                    >
                      <Icon name={res ? (res.validation.is_correct ? 'check' : 'x') : 'info'} size={13} />
                      {res ? (res.validation.is_correct ? t('resultCorrect') : t('resultIncorrect')) : t('noAnswer')}
                    </span>
                  </div>
                  <div className="review-answers">
                    <div>
                      <span className="muted">{t('answerLabel')}: </span>
                      <b>{answerText || t('noAnswer')}</b>
                    </div>
                    {res && (
                      <div>
                        <span className="muted">{t('correctAnswerLabel')}: </span>
                        <b>{res.correct_answer}</b>
                      </div>
                    )}
                  </div>
                  {(!res || !res.validation.is_correct) && (
                    <button
                      type="button"
                      className="btn soft sm"
                      onClick={() => void toggleSolution(i, item.id)}
                    >
                      <Icon name="eye" size={15} />
                      {solutionOpen[i] ? t('close') : t('solutionBtn')}
                    </button>
                  )}
                  {solutionOpen[i] && solution !== undefined && (
                    <>
                      <div className="solution-box">{solution}</div>
                      <div className="thinking mt-12">{t('solutionShownNote')}</div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <div className="result-card">
          <div className="result-title">
            <Icon name="check" size={20} />
            {t('summaryTitle')}
          </div>
          <div className="muted">{t('summarySub')}</div>
          <div className="detail-grid">
            <div className="fact">
              <span className="fact-label">{t('observedLabel')}</span>
              <span className="fact-value">
                {summary.correct} / {summary.attempted}
              </span>
              <span className="fact-sub">
                {t('correctN', { n: summary.correct })} · {t('attemptedN', { n: summary.attempted })}
              </span>
            </div>
            {updates.map((state) => (
              <div className="fact" key={state.skill_id}>
                <span className="fact-label">{t('estimateLabel')}</span>
                <span className="fact-value">{fmtPercent(state.mastery)}</span>
                <span className="fact-sub">
                  {statusLabel(state.status, t as never)} · {t(`suff_${state.sufficiency}` as never)}
                </span>
              </div>
            ))}
          </div>
          <div className="thinking">
            {t('kmEvidence')}: {fmtDecimal(updates[0]?.evidence_mass)} · {t('uncertaintyLabel')}:{' '}
            {fmtDecimal(updates[0]?.uncertainty)} · {t('kmModel', { model: updates[0]?.model_version || 'mastery-baseline-v1' })}
          </div>
        </div>
        <div className="rec-actions">
          {onRestart && source === 'verified' && (
            <button type="button" className="btn primary" onClick={onRestart} disabled={restartBusy}>
              <Icon name="refresh" size={16} />
              {t('continuePractice')}
            </button>
          )}
          <button type="button" className="btn soft" onClick={onExit}>
            <Icon name="arrowLeft" size={16} />
            {t('backToSkills')}
          </button>
        </div>
      </div>
    )
  }

  const question = queue[index]
  if (!question) return null

  const result = results[index]
  const isLast = index + 1 >= queue.length
  const selected = question.type === 'single_choice' ? answers[index] || '' : ''
  const text = question.type === 'single_choice' ? '' : answers[index] || ''

  const setAnswer = (value: string) => {
    setAnswers((prev) => ({ ...prev, [index]: value }))
  }

  const submit = async () => {
    setError('')
    if (result) return
    const answer = (question.type === 'single_choice' ? selected : text).trim()
    if (!answer) {
      setError(t('err_invalid_answer_format'))
      return
    }
    setSubmitting(true)
    try {
      const started = startedAt.current[index] ?? Date.now()
      const res = await api<AttemptResult>(`/questions/${question.id}/attempts`, {
        method: 'POST',
        body: {
          answer,
          hints_used: false,
          solution_seen: false,
          time_spent_seconds: Math.max(0, Math.round((Date.now() - started) / 1000)),
        },
      })
      setResults((prev) => ({ ...prev, [index]: res }))
      setSummary((prev) => {
        const nextUpdates = { ...prev.updates }
        for (const update of res.skill_updates) nextUpdates[update.skill_id] = update
        return {
          attempted: prev.attempted + 1,
          correct: prev.correct + (res.validation.is_correct ? 1 : 0),
          updates: nextUpdates,
        }
      })
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack">
      <div className="practice-head">
        <div>
          <div className="eyebrow">{t('practiceTitle', { skill: skillTitle })}</div>
          <h2 className="card-title">
            {index + 1} / {queue.length}
          </h2>
        </div>
        <div className="node-actions">
          {source === 'mine' && <span className="chip sm">{t('mineBadge')}</span>}
          {question.type && (
            <span className="chip sm">{question.type === 'single_choice' ? t('formTypeChoice') : t('formShort')}</span>
          )}
          <button type="button" className="btn ghost sm" onClick={onExit}>
            <Icon name="x" size={15} />
            {t('close')}
          </button>
        </div>
      </div>

      <div className="q-nav" aria-label={t('practiceTitle', { skill: skillTitle })}>
        {queue.map((item, i) => {
          const res = results[i]
          const stateClass = res ? (res.validation.is_correct ? ' correct' : ' wrong') : ''
          return (
            <button
              key={item.id}
              type="button"
              className={`q-nav-btn${i === index ? ' current' : ''}${stateClass}`}
              onClick={() => goTo(i)}
              aria-label={`${i + 1}`}
            >
              {i + 1}
            </button>
          )
        })}
      </div>

      <section className="card pad">
        <div className="prompt-box">{question.prompt}</div>

        {question.type === 'single_choice' ? (
          <div className="opt-list mt-16">
            {question.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`opt-btn${selected === opt.id ? ' selected' : ''}`}
                disabled={!!result}
                onClick={() => setAnswer(opt.id)}
              >
                {opt.text}
              </button>
            ))}
          </div>
        ) : (
          <div className="answer-row mt-16">
            <input
              className="input"
              value={text}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={!!result}
              placeholder={
                String(question.answer_spec?.mode) === 'text' ? t('answerPlaceholderText') : t('answerPlaceholderNumber')
              }
              aria-label={t('answerLabel')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !result) void submit()
              }}
            />
          </div>
        )}

        {error && (
          <div className="mt-12">
            <ErrorBox>{error}</ErrorBox>
          </div>
        )}

        {!result && (
          <div className="rec-actions mt-16">
            <button type="button" className="btn primary" onClick={() => void submit()} disabled={submitting}>
              <Icon name="check" size={16} />
              {t('submit')}
            </button>
            {index > 0 && (
              <button type="button" className="btn soft" onClick={() => goTo(index - 1)}>
                <Icon name="arrowLeft" size={16} />
                {t('previousQuestion')}
              </button>
            )}
            <button
              type="button"
              className="btn soft"
              onClick={() => (isLast ? setFinished(true) : goTo(index + 1))}
            >
              {isLast ? t('finishTest') : t('nextQuestion')}
              <Icon name="arrowRight" size={16} />
            </button>
          </div>
        )}

        {result && (
          <div className="stack mt-16">
            <div className={`result-card ${result.validation.is_correct ? 'good' : 'bad'}`}>
              <div className={`result-title ${result.validation.is_correct ? 'good' : 'bad'}`}>
                <Icon name={result.validation.is_correct ? 'check' : 'x'} size={20} />
                {result.validation.is_correct ? t('resultCorrect') : t('resultIncorrect')}
              </div>
              {!result.validation.is_correct && (
                <div>
                  <span className="muted">{t('correctAnswerLabel')}: </span>
                  <b>{result.correct_answer}</b>
                </div>
              )}
              <div>
                <button
                  type="button"
                  className="btn soft sm"
                  onClick={() => void toggleSolution(index, question.id)}
                >
                  <Icon name="eye" size={15} />
                  {solutionOpen[index] ? t('close') : t('solutionBtn')}
                </button>
              </div>
              {solutionOpen[index] && solutions[index] !== undefined && (
                <div className="why-panel">
                  <b>{t('solutionTitle')}</b>
                  <div className="solution-box">{solutions[index]}</div>
                  <div className="thinking">{t('solutionShownNote')}</div>
                </div>
              )}
            </div>

            <div>
              <div className="card-sub">{t('stateAfter')}</div>
              <div className="detail-grid mt-12">
                {result.skill_updates.map((state) => (
                  <div className="fact" key={state.skill_id}>
                    <span className="fact-label">{t('estimateLabel')}</span>
                    <span className="fact-value">{fmtPercent(state.mastery)}</span>
                    <span className="fact-sub">
                      <span className="type-dot" style={{ background: STATUS_COLORS[state.status], marginRight: 6 }} />
                      {statusLabel(state.status, t as never)}
                    </span>
                    <span className="fact-sub">
                      {t('observedLabel')}: {state.correct_count} / {state.attempts_count}
                    </span>
                    <span className="fact-sub">
                      {t('dataLabel')}: {t(`suff_${state.sufficiency}` as never)} · {t('kmEvidence')} {fmtDecimal(state.evidence_mass)} ·{' '}
                      {t('uncertaintyLabel')} {fmtDecimal(state.uncertainty)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="thinking mt-12">
                {t('estimatesNote')} {t('kmModel', { model: result.skill_updates[0]?.model_version || 'mastery-baseline-v1' })}
              </div>
            </div>

            <div className="rec-actions">
              {index > 0 && (
                <button type="button" className="btn soft" onClick={() => goTo(index - 1)}>
                  <Icon name="arrowLeft" size={16} />
                  {t('previousQuestion')}
                </button>
              )}
              <button
                type="button"
                className="btn primary"
                onClick={() => (isLast ? setFinished(true) : goTo(index + 1))}
              >
                {isLast ? t('finishTest') : t('nextQuestion')}
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
