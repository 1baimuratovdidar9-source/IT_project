import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { ErrorBox, Icon, Loader, PageHead, plural } from '../ui'

function formatSec(sec) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function LearnPage() {
  const [params] = useSearchParams()
  const topicParam = params.get('topic')
  const reasonParam = params.get('reason')
  const isPractice = !!topicParam

  const [session, setSession] = useState(null)
  const [item, setItem] = useState(null)
  const [probe, setProbe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState([])

  const [answer, setAnswer] = useState('')
  const [hintOpen, setHintOpen] = useState(false)
  const [hintsUsed, setHintsUsed] = useState(0)
  const [stage, setStage] = useState('answer')
  const [attempt, setAttempt] = useState(null)
  const [diag, setDiag] = useState(null)
  const [reasonCode, setReasonCode] = useState(null)
  const [explainText, setExplainText] = useState('')
  const [busy, setBusy] = useState(false)
  const [elapsed, setElapsed] = useState(0)

  const startRef = useRef(Date.now())
  const inputRef = useRef(null)

  const resetQuestion = useCallback(() => {
    setAnswer('')
    setHintOpen(false)
    setHintsUsed(0)
    setStage('answer')
    setAttempt(null)
    setDiag(null)
    setReasonCode(null)
    setExplainText('')
    setElapsed(0)
    startRef.current = Date.now()
  }, [])

  const loadSession = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await api('/session/today')
      setSession(data)
      const idx = data.plan.items.findIndex((it) => !it.done)
      if (idx >= 0) setItem({ ...data.plan.items[idx], index: idx, total: data.plan.items.length })
      else setItem(null)
      resetQuestion()
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [resetQuestion])

  const loadPractice = useCallback(
    async (topicId, code) => {
      setLoading(true)
      setError('')
      try {
        const qs = new URLSearchParams({ topic_id: topicId })
        if (code) qs.set('reason_code', code)
        const data = await api(`/practice/next?${qs.toString()}`)
        setItem({
          question: data.question,
          reason: data.reason,
          reason_code: data.reason_code,
          phase: 'practice',
          phase_label: 'Практика',
          topic_id: data.topic_id,
        })
        resetQuestion()
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    },
    [resetQuestion],
  )

  useEffect(() => {
    setAnswers([])
    setProbe(null)
    setSession(null)
    setItem(null)
    if (isPractice) loadPractice(topicParam, reasonParam)
    else loadSession()
  }, [topicParam, reasonParam, isPractice, loadPractice, loadSession])

  useEffect(() => {
    if (stage !== 'answer') return undefined
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 500)
    return () => clearInterval(timer)
  }, [stage, item])

  const submit = async (e) => {
    if (e) e.preventDefault()
    if (!item || stage !== 'answer' || busy) return
    const value = answer.trim()
    if (!value) return
    setBusy(true)
    setError('')
    const timeSpent = Math.max(1, Math.round((Date.now() - startRef.current) / 1000))
    const sessionItem = !isPractice && !probe
    try {
      const resp = await api('/attempt', {
        method: 'POST',
        body: {
          question_id: item.question.id,
          answer: value,
          time_spent: timeSpent,
          hints_used: hintsUsed,
          mode: sessionItem ? 'session' : 'practice',
          session_id: sessionItem ? session.plan.id : null,
        },
      })
      setAttempt(resp)
      setStage(resp.is_correct ? 'feedback' : 'wrong')
      if (!probe) {
        setAnswers((prev) => [
          ...prev,
          {
            question_id: item.question.id,
            topic: resp.topic.short,
            topic_title: resp.topic.title,
            is_correct: resp.is_correct,
            phase: item.phase_label,
          },
        ])
      }
      if (sessionItem) {
        setSession((prev) => {
          if (!prev) return prev
          const items = prev.plan.items.map((it) => (it.question_id === item.question.id ? { ...it, done: true } : it))
          const done = items.filter((it) => it.done).length
          return { ...prev, plan: { ...prev.plan, items, finished: done >= items.length }, progress: { done, total: items.length } }
        })
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const sendDiagnosis = async (code) => {
    if (!attempt || busy) return
    setBusy(true)
    setError('')
    try {
      const resp = await api(`/attempts/${attempt.attempt_id}/diagnose`, {
        method: 'POST',
        body: { reason_code: code, explanation: explainText || null },
      })
      setDiag(resp)
      setStage('diagnosis')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const next = () => {
    if (probe) {
      const backToSession = probe.returnToSession
      setProbe(null)
      if (backToSession) loadSession()
      else loadPractice(topicParam, reasonParam)
      return
    }
    if (isPractice) {
      loadPractice(topicParam, reasonParam)
      return
    }
    if (!session || !item) return
    const items = session.plan.items
    let nextIdx = items.findIndex((it, i) => i > item.index && !it.done)
    if (nextIdx < 0) nextIdx = items.findIndex((it) => !it.done)
    if (nextIdx >= 0) {
      setItem({ ...items[nextIdx], index: nextIdx, total: items.length })
      resetQuestion()
    } else {
      setItem(null)
    }
  }

  const checkHypothesis = async (h) => {
    setBusy(true)
    setError('')
    const returnToSession = !isPractice && !probe
    try {
      const data = await api(`/practice/next?topic_id=${h.topic_id}&reason_code=hypothesis`)
      setProbe({ returnToSession })
      setItem({
        question: data.question,
        reason: data.reason,
        reason_code: 'hypothesis',
        phase: 'probe',
        phase_label: 'Проверка гипотезы',
        topic_id: data.topic_id,
      })
      resetQuestion()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const startNewSession = async () => {
    setBusy(true)
    setError('')
    try {
      const data = await api('/session/new', { method: 'POST' })
      setSession(data)
      setAnswers([])
      setProbe(null)
      const idx = data.plan.items.findIndex((it) => !it.done)
      if (idx >= 0) setItem({ ...data.plan.items[idx], index: idx, total: data.plan.items.length })
      else setItem(null)
      resetQuestion()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const nextLabel = probe
    ? probe.returnToSession
      ? 'Вернуться к сессии'
      : 'Следующее задание'
    : isPractice
      ? 'Следующее задание'
      : item && item.index !== undefined && item.index + 1 >= item.total
        ? 'Завершить сессию'
        : 'Следующее задание'

  const headSub = isPractice
    ? 'Задания подобраны под твой текущий уровень и историю ошибок.'
    : 'Персональный маршрут: повторение, слабые места, новый шаг и проверка.'

  const q = item?.question
  const total = session?.progress?.total ?? 0
  const doneCount = session?.progress?.done ?? 0
  const solved = answers.length
  const correctCount = answers.filter((a) => a.is_correct).length

  return (
    <div className="page">
      <PageHead eyebrow="Обучение" title={isPractice ? 'Практика' : 'Ежедневная сессия'} sub={headSub}>
        <Link to="/" className="btn ghost">
          <Icon name="home" size={16} /> На главную
        </Link>
      </PageHead>

      {error && <ErrorBox>{error}</ErrorBox>}

      {loading ? (
        <div className="card pad learn-wrap">
          <Loader label="Подбираем задание…" />
        </div>
      ) : !item ? (
        <div className="learn-wrap">
          <section className="card pad summary-card">
            <div className="summary-ico">
              <Icon name="check" size={34} strokeWidth={2.4} />
            </div>
            <h2 className="summary-title">{total > 0 && doneCount >= total ? 'Сессия завершена' : 'На сегодня заданий нет'}</h2>
            <p className="summary-sub">
              {solved > 0
                ? `Ты решил(а) ${solved} ${plural(solved, 'задание', 'задания', 'заданий')} и верно ответил(а) на ${correctCount}. Система уже обновила карту знаний.`
                : 'Все задания выполнены. Можно собрать новую сессию или потренировать тему в карте знаний.'}
            </p>

            {total > 0 && (
              <div className="summary-stats">
                <div>
                  <div className="summary-stat-value">{doneCount} / {total}</div>
                  <div className="summary-stat-label">заданий выполнено</div>
                </div>
                <div>
                  <div className="summary-stat-value">{solved > 0 ? `${Math.round((correctCount / solved) * 100)}%` : '—'}</div>
                  <div className="summary-stat-label">точность за сессию</div>
                </div>
                <div>
                  <div className="summary-stat-value">{solved > 0 ? correctCount : '—'}</div>
                  <div className="summary-stat-label">верных ответов</div>
                </div>
              </div>
            )}

            {answers.length > 0 && (
              <div className="summary-list">
                {answers.map((a, i) => (
                  <div className="summary-row" key={`${a.question_id}-${i}`}>
                    <span className={`timeline-dot ${a.is_correct ? 'ok' : 'bad'}`}>
                      <Icon name={a.is_correct ? 'check' : 'x'} size={11} strokeWidth={2.8} />
                    </span>
                    <span className="summary-row-topic">{a.topic_title}</span>
                    <span className="muted">{a.phase}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="summary-actions">
              <button type="button" className="btn primary lg" onClick={startNewSession} disabled={busy}>
                <Icon name="refresh" size={17} />
                {busy ? 'Собираем…' : 'Новая сессия'}
              </button>
              <Link to="/knowledge" className="btn soft lg">
                <Icon name="knowledge" size={17} /> Карта знаний
              </Link>
            </div>
          </section>
        </div>
      ) : (
        <div className="learn-wrap">
          {!isPractice && session && !probe && (
            <div className="session-bar">
              <div className="seg-progress">
                {session.plan.items.map((it, i) => (
                  <span key={`${it.question_id}-${i}`} className={it.done ? 'done' : i === item.index ? 'current' : ''} />
                ))}
              </div>
              <span className="muted">
                Шаг {Math.min((item.index ?? 0) + 1, item.total)} из {item.total} · {item.phase_label}
              </span>
            </div>
          )}

          {probe && (
            <div className="probe-banner">
              <Icon name="target" size={18} />
              <span>
                Проверка гипотезы: тема «{q.topic.title}». Это диагностическое задание — оно не входит в сессию.
              </span>
              {probe.returnToSession && (
                <button type="button" className="text-link as-button" onClick={next}>
                  Вернуться к сессии
                </button>
              )}
            </div>
          )}

          <section className="card q-card">
            <div className="q-top">
              <div className="q-meta">
                <span className={`phase-chip phase-${item.phase}`}>{item.phase_label}</span>
                <span className="chip">{q.topic.title}</span>
                <span className="diff" title={`Сложность ${q.difficulty} из 5`}>
                  {[1, 2, 3, 4, 5].map((d) => (
                    <i key={d} className={d <= q.difficulty ? 'on' : ''} />
                  ))}
                </span>
                {q.is_transfer && <span className="chip sm blue">перенос</span>}
                {q.is_challenge && <span className="chip sm amber">со звёздочкой</span>}
              </div>
              {stage === 'answer' && (
                <span className="q-timer">
                  <Icon name="clock" size={15} /> {formatSec(elapsed)}
                </span>
              )}
            </div>

            <div className="q-reason">
              <Icon name="lightbulb" size={17} />
              <div>
                <span className="q-reason-label">Почему это задание</span>
                <span className="q-reason-text">{item.reason}</span>
              </div>
            </div>

            <h2 className="q-prompt">{q.prompt}</h2>

            {stage === 'answer' && (
              <form onSubmit={submit} className="q-answer">
                {q.kind === 'choice' ? (
                  <div className="options">
                    {q.options.map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        className={`option${answer === opt ? ' selected' : ''}`}
                        onClick={() => setAnswer(opt)}
                      >
                        <span className="option-mark" />
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    ref={inputRef}
                    className="input lg answer-input"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Введи ответ"
                    inputMode="decimal"
                    autoComplete="off"
                    autoFocus
                  />
                )}

                {q.hint && !hintOpen && (
                  <div className="hint-toggle">
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => {
                        setHintOpen(true)
                        setHintsUsed(1)
                      }}
                    >
                      <Icon name="lightbulb" size={15} /> Нужна подсказка?
                    </button>
                    <span className="muted">Подсказка учитывается как менее самостоятельное решение.</span>
                  </div>
                )}
                {hintOpen && (
                  <div className="hint-box">
                    <Icon name="lightbulb" size={18} />
                    <div>
                      <b>Подсказка.</b> {q.hint}
                    </div>
                  </div>
                )}

                <div className="q-actions">
                  <button type="submit" className="btn primary lg" disabled={!answer.trim() || busy}>
                    {busy ? 'Проверяем…' : 'Ответить'}
                    {!busy && <Icon name="arrowRight" size={18} />}
                  </button>
                </div>
              </form>
            )}

            {stage === 'feedback' && attempt && (
              <div className="result ok">
                <div className="result-head">
                  <span className="result-ico">
                    <Icon name="check" size={20} strokeWidth={2.4} />
                  </span>
                  <div className="result-head-text">
                    <div className="result-title">Верно!</div>
                    <div className="result-line">
                      Ответ: <b>{attempt.correct_answer}</b>
                    </div>
                  </div>
                  {attempt.mastery_delta > 0 && (
                    <span className="delta-chip">+{Math.round(attempt.mastery_delta * 100)}% к теме</span>
                  )}
                </div>
                <div className="explain">{attempt.explanation}</div>
                <div className="mastery-line">
                  <span className="type-dot" style={{ background: 'var(--green)' }} />
                  Тема «{attempt.topic.title}»: {Math.round(attempt.mastery_after * 100)}% · {attempt.status_label}
                </div>
                <div className="q-actions">
                  <button type="button" className="btn primary lg" onClick={next}>
                    {nextLabel}
                    <Icon name="arrowRight" size={18} />
                  </button>
                </div>
              </div>
            )}

            {stage === 'wrong' && attempt && (
              <div className="result bad">
                <div className="result-head">
                  <span className="result-ico">
                    <Icon name="x" size={20} strokeWidth={2.4} />
                  </span>
                  <div className="result-head-text">
                    <div className="result-title">Не совсем</div>
                    <div className="result-line">
                      Твой ответ: <b>{answer}</b>. Помоги системе понять, что произошло.
                    </div>
                  </div>
                </div>

                <div className="reason-title">Что пошло не так?</div>
                <div className="reason-grid">
                  {(attempt.reason_options || []).map((opt) => (
                    <button
                      type="button"
                      key={opt.code}
                      className={`reason-opt${reasonCode === opt.code ? ' selected' : ''}`}
                      onClick={() => setReasonCode(opt.code)}
                    >
                      <span className="reason-opt-top">
                        <span className="type-dot" data-type={opt.code} />
                        <b>{opt.label}</b>
                        {attempt.suggested_error_type === opt.code && <span className="suggest-tag">возможно</span>}
                      </span>
                      <span className="reason-opt-ex">{opt.example}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  className="textarea"
                  rows={2}
                  value={explainText}
                  onChange={(e) => setExplainText(e.target.value)}
                  placeholder="Опиши словами, как ты рассуждал(а). Необязательно, но помогает точнее определить причину."
                  maxLength={600}
                />

                <div className="q-actions">
                  <button type="button" className="btn primary lg" onClick={() => sendDiagnosis(reasonCode)} disabled={!reasonCode || busy}>
                    {busy ? 'Анализируем…' : 'Продолжить'}
                    {!busy && <Icon name="arrowRight" size={18} />}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => sendDiagnosis(null)} disabled={busy}>
                    Пропустить
                  </button>
                </div>
              </div>
            )}

            {stage === 'diagnosis' && attempt && diag && (
              <div className="diag-wrap">
                <div className="result bad diag">
                  <div className="result-head">
                    <span className="result-ico">
                      <Icon name="eye" size={20} />
                    </span>
                    <div className="result-head-text">
                      <div className="result-title">Разбор ошибки</div>
                      <div className="result-line">
                        Вероятная причина: <b>{diag.error_label}</b>
                      </div>
                    </div>
                  </div>

                  {diag.misconception_note && (
                    <div className="note-line">
                      <Icon name="info" size={15} />
                      <span>Типичная ошибка: {diag.misconception_note}</span>
                    </div>
                  )}

                  <div className="answer-compare">
                    <span className="answer-bad">
                      <Icon name="x" size={14} /> Твой ответ: <b>{attempt.answer_given}</b>
                    </span>
                    <span className="answer-good">
                      <Icon name="check" size={14} /> Верно: <b>{diag.correct_answer}</b>
                    </span>
                  </div>

                  <div className="explain solution">{diag.explanation}</div>

                  <div className="mastery-line">
                    <span className="type-dot" style={{ background: 'var(--red)' }} />
                    Тема «{attempt.topic.title}»: {Math.round(diag.mastery_after * 100)}% · {diag.status_label}
                  </div>
                </div>

                {diag.hypothesis && (
                  <div className="hypo">
                    <div className="hypo-ico">
                      <Icon name="target" size={21} />
                    </div>
                    <div className="hypo-body">
                      <div className="hypo-label">Гипотеза Knowledge Engine · уверенность {diag.hypothesis.strength}</div>
                      <div className="hypo-title">Возможен пробел в теме «{diag.hypothesis.topic_title}»</div>
                      <p>{diag.hypothesis.message}</p>
                      <div className="hypo-actions">
                        {!probe ? (
                          <button type="button" className="btn primary" onClick={() => checkHypothesis(diag.hypothesis)} disabled={busy}>
                            Проверить гипотезу
                            <Icon name="arrowRight" size={17} />
                          </button>
                        ) : (
                          <span className="muted">Гипотеза будет учтена в следующей сессии.</span>
                        )}
                        <span className="muted">Это предположение, а не вывод: система проверит его отдельным заданием.</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="q-actions">
                  <button type="button" className="btn primary lg" onClick={next}>
                    {nextLabel}
                    <Icon name="arrowRight" size={18} />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
