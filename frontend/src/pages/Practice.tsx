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
      <div className="flex flex-col gap-4">
        <div className="mini-empty">
          <Icon name="info" size={16} /> {t('queueEmptyText')}
        </div>
        <div>
          <button type="button" className="btn btn-soft" onClick={onExit}>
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
      <div className="flex flex-col gap-4">
        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('reviewTitle')}</h2>
              <div className="card-sub">{t('reviewSub')}</div>
            </div>
          </div>
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="mt-4 flex flex-col gap-4">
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
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-panel-2 p-4" key={item.id}>
                  <div className="flex flex-wrap items-start gap-2.5">
                    <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-panel-3 text-xs font-bold text-text-2">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-sm font-semibold">{item.prompt}</span>
                    <span
                      className="chip chip-sm"
                      style={{ color: res ? (res.validation.is_correct ? 'var(--green)' : 'var(--red)') : undefined }}
                    >
                      <Icon name={res ? (res.validation.is_correct ? 'check' : 'x') : 'info'} size={13} />
                      {res ? (res.validation.is_correct ? t('resultCorrect') : t('resultIncorrect')) : t('noAnswer')}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 text-[13.5px] text-text-2">
                    <div>
                      <span className="text-muted">{t('answerLabel')}: </span>
                      <b className="text-text">{answerText || t('noAnswer')}</b>
                    </div>
                    {res && (
                      <div>
                        <span className="text-muted">{t('correctAnswerLabel')}: </span>
                        <b className="text-text">{res.correct_answer}</b>
                      </div>
                    )}
                  </div>
                  {(!res || !res.validation.is_correct) && (
                    <div>
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => void toggleSolution(i, item.id)}>
                        <Icon name="eye" size={15} />
                        {solutionOpen[i] ? t('close') : t('solutionBtn')}
                      </button>
                    </div>
                  )}
                  {solutionOpen[i] && solution !== undefined && (
                    <>
                      <div className="solution-box">{solution}</div>
                      <div className="thinking">{t('solutionShownNote')}</div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <div className="flex flex-col gap-3 rounded-2xl border border-green/30 bg-green/8 p-5">
          <div className="flex items-center gap-2 font-display text-[17px] font-bold text-green">
            <Icon name="check" size={20} />
            {t('summaryTitle')}
          </div>
          <div className="text-[13.5px] text-text-2">{t('summarySub')}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel p-4">
              <span className="text-xs font-medium text-muted">{t('observedLabel')}</span>
              <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">
                {summary.correct} / {summary.attempted}
              </span>
              <span className="text-xs text-muted">
                {t('correctN', { n: summary.correct })} · {t('attemptedN', { n: summary.attempted })}
              </span>
            </div>
            {updates.map((state) => (
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel p-4" key={state.skill_id}>
                <span className="text-xs font-medium text-muted">{t('estimateLabel')}</span>
                <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">{fmtPercent(state.mastery)}</span>
                <span className="text-xs text-muted">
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
        <div className="flex flex-wrap items-center gap-2">
          {onRestart && source === 'verified' && (
            <button type="button" className="btn btn-primary" onClick={onRestart} disabled={restartBusy}>
              <Icon name="refresh" size={16} />
              {t('continuePractice')}
            </button>
          )}
          <button type="button" className="btn btn-soft" onClick={onExit}>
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">{t('practiceTitle', { skill: skillTitle })}</div>
          <h2 className="card-title">
            {index + 1} / {queue.length}
          </h2>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {source === 'mine' && <span className="chip chip-sm">{t('mineBadge')}</span>}
          {question.type && (
            <span className="chip chip-sm">{question.type === 'single_choice' ? t('formTypeChoice') : t('formShort')}</span>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onExit}>
            <Icon name="x" size={15} />
            {t('close')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" aria-label={t('practiceTitle', { skill: skillTitle })}>
        {queue.map((item, i) => {
          const res = results[i]
          const state = res ? (res.validation.is_correct ? 'border-green/50 text-green' : 'border-red/50 text-red') : ''
          const current = i === index ? 'border-accent-text bg-accent-soft text-text' : 'border-border bg-panel-2 text-text-2 hover:border-border-strong hover:text-text'
          return (
            <button
              key={item.id}
              type="button"
              className={`grid size-9 cursor-pointer place-items-center rounded-xl border text-[13px] font-semibold transition ${current} ${state}`}
              onClick={() => goTo(i)}
              aria-label={`${i + 1}`}
            >
              {i + 1}
            </button>
          )
        })}
      </div>

      <section className="card p-5">
        <div className="prompt-box">{question.prompt}</div>

        {question.type === 'single_choice' ? (
          <div className="mt-4 flex flex-col gap-2.5">
            {question.options.map((opt, optIndex) => {
              const isSelected = selected === opt.id
              const isCorrectOpt = !!result && opt.text.trim() === result.correct_answer.trim()
              const isWrongOpt = !!result && isSelected && !result.validation.is_correct
              const stateClass = isCorrectOpt ? ' correct' : isWrongOpt ? ' wrong' : isSelected ? ' selected' : ''
              const locked = result ? ' is-locked' : ''
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`opt-btn${stateClass}${locked}`}
                  disabled={!!result}
                  aria-pressed={isSelected}
                  onClick={() => setAnswer(opt.id)}
                >
                  <span className="opt-letter">{String.fromCharCode(65 + optIndex)}</span>
                  <span className="min-w-0 flex-1 break-words">{opt.text}</span>
                  {(isCorrectOpt || isWrongOpt) && (
                    <span className={`opt-mark ${isCorrectOpt ? 'correct' : 'wrong'}`}>
                      <Icon name={isCorrectOpt ? 'check' : 'x'} size={15} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ) : (
          <div className="mt-4">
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
          <div className="mt-3">
            <ErrorBox>{error}</ErrorBox>
          </div>
        )}

        {!result && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={submitting}>
              <Icon name="check" size={16} />
              {t('submit')}
            </button>
            {index > 0 && (
              <button type="button" className="btn btn-soft" onClick={() => goTo(index - 1)}>
                <Icon name="arrowLeft" size={16} />
                {t('previousQuestion')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => (isLast ? setFinished(true) : goTo(index + 1))}
            >
              {isLast ? t('finishTest') : t('nextQuestion')}
              <Icon name="arrowRight" size={16} />
            </button>
          </div>
        )}

        {result && (
          <div className="mt-4 flex flex-col gap-4">
            <div className={`flex flex-col gap-3 rounded-2xl border p-4 ${result.validation.is_correct ? 'border-green/30 bg-green/8' : 'border-red/30 bg-red/8'}`}>
              <div className={`flex items-center gap-2 font-display text-[17px] font-bold ${result.validation.is_correct ? 'text-green' : 'text-red'}`}>
                <Icon name={result.validation.is_correct ? 'check' : 'x'} size={20} />
                {result.validation.is_correct ? t('resultCorrect') : t('resultIncorrect')}
              </div>
              {!result.validation.is_correct && (
                <div className="text-sm text-text-2">
                  <span className="text-muted">{t('correctAnswerLabel')}: </span>
                  <b className="text-text">{result.correct_answer}</b>
                </div>
              )}
              <div>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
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
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {result.skill_updates.map((state) => (
                  <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4" key={state.skill_id}>
                    <span className="text-xs font-medium text-muted">{t('estimateLabel')}</span>
                    <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">{fmtPercent(state.mastery)}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <span className="type-dot" style={{ background: STATUS_COLORS[state.status] }} />
                      {statusLabel(state.status, t as never)}
                    </span>
                    <span className="text-xs text-muted">
                      {t('observedLabel')}: {state.correct_count} / {state.attempts_count}
                    </span>
                    <span className="text-xs text-muted">
                      {t('dataLabel')}: {t(`suff_${state.sufficiency}` as never)} · {t('kmEvidence')} {fmtDecimal(state.evidence_mass)} ·{' '}
                      {t('uncertaintyLabel')} {fmtDecimal(state.uncertainty)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="thinking mt-3">
                {t('estimatesNote')} {t('kmModel', { model: result.skill_updates[0]?.model_version || 'mastery-baseline-v1' })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {index > 0 && (
                <button type="button" className="btn btn-soft" onClick={() => goTo(index - 1)}>
                  <Icon name="arrowLeft" size={16} />
                  {t('previousQuestion')}
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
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
