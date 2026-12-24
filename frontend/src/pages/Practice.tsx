import { useEffect, useRef, useState } from 'react'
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

type Confidence = 'low' | 'medium' | 'high' | ''

export default function Practice({ queue, skillTitle, source, onExit, onRestart, restartBusy }: Props) {
  const { t } = useI18n()
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState('')
  const [text, setText] = useState('')
  const [confidence, setConfidence] = useState<Confidence>('')
  const [solutionSeen, setSolutionSeen] = useState(false)
  const [solutionText, setSolutionText] = useState<string | null>(null)
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [question, setQuestion] = useState<Question | null>(queue[0] ?? null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(queue.length === 0)
  const [summary, setSummary] = useState<{ attempted: number; correct: number; updates: Record<number, SkillState> }>({
    attempted: 0,
    correct: 0,
    updates: {},
  })
  const startedAt = useRef<number>(Date.now())

  useEffect(() => {
    const current = queue[index] ?? null
    setQuestion(current)
    setSelected('')
    setText('')
    setConfidence('')
    setSolutionSeen(false)
    setSolutionText(null)
    setResult(null)
    setError('')
    startedAt.current = Date.now()
  }, [index, queue])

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

  if (finished) {
    const updates = Object.values(summary.updates)
    return (
      <div className="stack">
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

  if (!question) return null

  const submit = async () => {
    setError('')
    const answer = question.type === 'single_choice' ? selected : text.trim()
    if (!answer) {
      setError(t('err_invalid_answer_format'))
      return
    }
    setSubmitting(true)
    try {
      const res = await api<AttemptResult>(`/questions/${question.id}/attempts`, {
        method: 'POST',
        body: {
          answer,
          hints_used: false,
          solution_seen: solutionSeen,
          confidence: confidence || null,
          time_spent_seconds: Math.max(0, Math.round((Date.now() - startedAt.current) / 1000)),
        },
      })
      setResult(res)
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

  const revealSolution = async () => {
    setError('')
    try {
      const res = await api<{ explanation: string }>(`/questions/${question.id}/solution`)
      setSolutionText(res.explanation || '—')
      setSolutionSeen(true)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const next = () => {
    if (index + 1 < queue.length) setIndex((i) => i + 1)
    else setFinished(true)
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
                onClick={() => setSelected(opt.id)}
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
              onChange={(e) => setText(e.target.value)}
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

        {!result && (
          <>
            <div className="mt-16">
              <div className="rec-meta">{t('confidence')}</div>
              <div className="seg mt-12" role="group" aria-label={t('confidence')}>
                {(
                  [
                    ['low', 'confidenceLow'],
                    ['medium', 'confidenceMedium'],
                    ['high', 'confidenceHigh'],
                  ] as const
                ).map(([value, key]) => (
                  <button
                    key={value}
                    type="button"
                    className={`seg-btn${confidence === value ? ' active' : ''}`}
                    onClick={() => setConfidence(confidence === value ? '' : value)}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
              <div className="thinking mt-12">{t('confidenceNote')}</div>
            </div>

            {solutionText === null ? (
              <div className="mt-16">
                <button type="button" className="btn soft sm" onClick={() => void revealSolution()}>
                  <Icon name="eye" size={15} />
                  {t('solutionBtn')}
                </button>
              </div>
            ) : (
              <div className="mt-16">
                <div className="why-panel">
                  <b>{t('solutionTitle')}</b>
                  <div className="solution-box">{solutionText}</div>
                  <div className="thinking">{t('solutionShownNote')}</div>
                </div>
              </div>
            )}

            {error && (
              <div className="mt-12">
                <ErrorBox>{error}</ErrorBox>
              </div>
            )}

            <div className="rec-actions mt-16">
              <button type="button" className="btn primary" onClick={() => void submit()} disabled={submitting}>
                <Icon name="check" size={16} />
                {t('submit')}
              </button>
            </div>
          </>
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
              {result.explanation && (
                <div>
                  <div className="rec-meta">{t('explanationLabel')}</div>
                  <div className="solution-box mt-12">{result.explanation}</div>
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
              <button type="button" className="btn primary" onClick={next}>
                {index + 1 < queue.length ? t('nextQuestion') : t('finishPractice')}
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
