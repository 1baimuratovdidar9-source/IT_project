import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { choiceOptions, choiceText } from '../choices'
import ErrorReason from '../ErrorReason'
import HypothesisCard from '../HypothesisCard'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText } from '../ui'
import { clearSessionDraft, loadSessionDraft, saveSessionDraft } from '../sessionDraft'
import type { AttemptResult, SessionItem, SessionToday } from '../types'

export default function SessionPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [draft] = useState(() => loadSessionDraft(user?.id))
  const [data, setData] = useState<SessionToday | null>(() =>
    draft ? { date: '', items: draft.items, generated_at: '' } : null,
  )
  const [loadError, setLoadError] = useState('')
  const [index, setIndex] = useState(draft?.index ?? 0)
  const [answer, setAnswer] = useState('')
  const [hintOpen, setHintOpen] = useState(false)
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [summary, setSummary] = useState({ attempted: draft?.attempted ?? 0, correct: draft?.correct ?? 0 })
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    if (draft) return
    api<SessionToday>('/session/today')
      .then(setData)
      .catch((err) => setLoadError(apiErrorText(err, t as never)))
  }, [t, draft])

  // Keep the unfinished session so the learner can resume it from the Dashboard.
  useEffect(() => {
    if (!data || data.items.length === 0 || finished) return
    saveSessionDraft(user?.id, { items: data.items, index, attempted: summary.attempted, correct: summary.correct })
  }, [data, index, summary, finished, user?.id])

  if (loadError) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learn')} title={t('sessionTitle')} sub={t('sessionSub')} />
        <ErrorBox>{loadError}</ErrorBox>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learn')} title={t('sessionTitle')} sub={t('sessionSub')} />
        <Loader />
      </div>
    )
  }

  const goHome = () => navigate('/')

  if (data.items.length === 0) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learn')} title={t('sessionTitle')} sub={t('sessionSub')} />
        <div className="mini-empty">
          <Icon name="info" size={16} /> {t('sessionEmpty')}
        </div>
        <div className="mt-4">
          <button type="button" className="btn btn-soft" onClick={goHome}>
            <Icon name="arrowLeft" size={16} />
            {t('sessionBackHome')}
          </button>
        </div>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learn')} title={t('sessionDone')} sub={t('sessionDoneSub')} />
        <section className="card p-5">
          <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4 sm:max-w-sm">
            <span className="text-xs font-medium text-muted">{t('observedLabel')}</span>
            <span className="font-display text-[calc(var(--num-scale)*26px)] leading-none font-extrabold">
              {summary.correct} / {summary.attempted}
            </span>
            <span className="text-xs text-muted">
              {t('correctN', { n: summary.correct })} · {t('attemptedN', { n: summary.attempted })}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={goHome}>
              <Icon name="arrowLeft" size={16} />
              {t('sessionBackHome')}
            </button>
          </div>
        </section>
      </div>
    )
  }

  const item: SessionItem = data.items[index]
  const question = item.question
  const options = choiceOptions(question)
  const isChoice = options.length > 0
  const isLast = index + 1 >= data.items.length

  const submit = async () => {
    if (result || submitting) return
    let value = answer.trim()
    if (isChoice && question.type !== 'single_choice') {
      value = options.find((opt) => opt.id === value)?.text.trim() ?? ''
    }
    if (!value) {
      setError(t('err_invalid_answer_format'))
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const res = await api<AttemptResult>(`/questions/${question.id}/attempts`, {
        method: 'POST',
        body: {
          answer: value,
          hints_used: hintOpen,
          solution_seen: false,
          time_spent_seconds: Math.max(0, Math.round((Date.now() - startedAt) / 1000)),
        },
      })
      setResult(res)
      setSummary((prev) => ({
        attempted: prev.attempted + 1,
        correct: prev.correct + (res.validation.is_correct ? 1 : 0),
      }))
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setSubmitting(false)
    }
  }

  const next = () => {
    if (isLast) {
      clearSessionDraft(user?.id)
      setFinished(true)
      return
    }
    setIndex(index + 1)
    setAnswer('')
    setHintOpen(false)
    setResult(null)
    setError('')
    setStartedAt(Date.now())
  }

  const selectedChoice = isChoice ? answer : ''

  return (
    <div className="page">
      <PageHead eyebrow={t('learn')} title={t('sessionTitle')} sub={t('sessionSub')} />
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {data.items.map((entry, i) => (
            <span
              key={`${entry.skill_id}-${entry.question.id}`}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                i < index ? 'bg-border-strong' : i === index ? 'bg-accent' : 'bg-panel-3'
              }`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{item.skill_title}</div>
            <h2 className="card-title">{t('sessionProgress', { i: index + 1, n: data.items.length })}</h2>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <span className="chip chip-sm">
              {t(`sessionStep_${item.step}` as never)}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={goHome}>
              <Icon name="x" size={15} />
              {t('close')}
            </button>
          </div>
        </div>

        <div className="hint-box">
          <Icon name="lightbulb" size={15} />
          <span>{item.reason}</span>
        </div>

        <section className="card p-5">
          <div className="prompt-box">{question.prompt}</div>

          {question.hint && !result && (
            <div className="mt-3">
              {!hintOpen ? (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setHintOpen(true)}>
                  <Icon name="lightbulb" size={15} />
                  {t('hintBtn')}
                </button>
              ) : (
                <div className="hint-box">
                  <Icon name="lightbulb" size={15} />
                  <div>
                    <b>{t('hintTitle')}</b>
                    <div>{question.hint}</div>
                    <div className="thinking mt-1">{t('hintShownNote')}</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {isChoice ? (
            <div className="mt-4 flex flex-col gap-2.5">
              {options.map((opt, optIndex) => {
                const isSelected = selectedChoice === opt.id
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
                value={isChoice ? '' : answer}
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
            </div>
          )}

          {result && (
            <div className="mt-4 flex flex-col gap-4">
              <div
                className={`flex flex-col gap-3 rounded-2xl border p-4 ${
                  result.validation.is_correct ? 'border-green/30 bg-green/8' : 'border-red/30 bg-red/8'
                }`}
              >
                <div
                  className={`flex items-center gap-2 font-display text-[17px] font-bold ${
                    result.validation.is_correct ? 'text-green' : 'text-red'
                  }`}
                >
                  <Icon name={result.validation.is_correct ? 'check' : 'x'} size={20} />
                  {result.validation.is_correct ? t('resultCorrect') : t('resultIncorrect')}
                </div>
                {!result.validation.is_correct && (
                  <>
                    <div className="text-sm text-text-2">
                      <span className="text-muted">{t('answerLabel')}: </span>
                      <b className="text-text">{choiceText(question, selectedChoice) ?? answer}</b>
                    </div>
                    <div className="text-sm text-text-2">
                      <span className="text-muted">{t('correctAnswerLabel')}: </span>
                      <b className="text-text">{result.correct_answer}</b>
                    </div>
                    <ErrorReason
                      key={result.attempt.id}
                      attemptId={result.attempt.id}
                      suggested={result.attempt.suggested_error_type}
                    />
                    <HypothesisCard key={`hyp-${result.attempt.id}`} attemptId={result.attempt.id} />
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-primary" onClick={next}>
                  {isLast ? t('sessionFinish') : t('sessionNext')}
                  <Icon name={isLast ? 'check' : 'arrowRight'} size={16} />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
