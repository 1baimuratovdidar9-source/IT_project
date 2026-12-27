import { useEffect, useState } from 'react'
import { api } from './api'
import { choiceOptions } from './choices'
import { useI18n } from './i18n'
import { ErrorBox, Icon, apiErrorText } from './ui'
import type { AttemptResult, Hypothesis } from './types'

interface Props {
  attemptId: number
}

/** A checkable guess after a wrong answer: the gap may be in a prerequisite skill. */
export default function HypothesisCard({ attemptId }: Props) {
  const { t } = useI18n()
  const [data, setData] = useState<Hypothesis | null>(null)
  const [open, setOpen] = useState(false)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api<{ hypothesis: Hypothesis | null }>(`/attempts/${attemptId}/hypothesis`)
      .then((res) => {
        if (alive) setData(res.hypothesis)
      })
      .catch(() => {
        // A hypothesis is a bonus: silence a failed lookup.
      })
    return () => {
      alive = false
    }
  }, [attemptId])

  if (!data) return null
  const question = data.diagnostic_question
  const options = choiceOptions(question)
  const isChoice = options.length > 0

  const submit = async () => {
    if (busy || result) return
    let value = answer.trim()
    if (isChoice && question.type !== 'single_choice') {
      value = options.find((opt) => opt.id === value)?.text.trim() ?? ''
    }
    if (!value) {
      setError(t('err_invalid_answer_format'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await api<AttemptResult>(`/questions/${question.id}/attempts`, {
        method: 'POST',
        body: { answer: value, hints_used: false, solution_seen: false },
      })
      setResult(res)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-border bg-panel-2 p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="chip chip-sm">
          <Icon name="lightbulb" size={13} />
          {t('hypTitle')}
        </span>
        <span className="chip chip-sm">
          {data.strength === 'high' ? t('hypStrengthHigh') : t('hypStrengthMedium')}
        </span>
      </div>
      <div className="mt-2 text-sm text-text-2">{data.message}</div>
      {!open && !result && (
        <div className="mt-3">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen(true)}>
            <Icon name="target" size={15} />
            {t('hypCheck')}
          </button>
        </div>
      )}
      {(open || result) && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="thinking">{t('hypNote')}</div>
          <div className="prompt-box">{question.prompt}</div>
          {isChoice ? (
            <div className="flex flex-col gap-2">
              {options.map((opt, optIndex) => {
                const selected = answer === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`opt-btn${selected ? ' selected' : ''}${result ? ' is-locked' : ''}`}
                    disabled={!!result}
                    aria-pressed={selected}
                    onClick={() => setAnswer(opt.id)}
                  >
                    <span className="opt-letter">{String.fromCharCode(65 + optIndex)}</span>
                    <span className="min-w-0 flex-1 break-words">{opt.text}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <input
              className="input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={!!result}
              aria-label={t('answerLabel')}
              placeholder={
                String(question.answer_spec?.mode) === 'text' ? t('answerPlaceholderText') : t('answerPlaceholderNumber')
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !result) void submit()
              }}
            />
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
          {!result && (
            <div>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void submit()}>
                <Icon name="check" size={15} />
                {t('submit')}
              </button>
            </div>
          )}
          {result && (
            <div
              className={`flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold ${
                result.validation.is_correct ? 'border-green/30 bg-green/8 text-green' : 'border-red/30 bg-red/8 text-red'
              }`}
            >
              <Icon name={result.validation.is_correct ? 'check' : 'x'} size={16} />
              {result.validation.is_correct ? t('hypConfirmed') : t('hypRefuted')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
