import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { BrandMark, ErrorBox, Icon, Loader, Ring, StatusBadge } from '../ui'

const CLUSTER_ORDER = ['numbers', 'algebra', 'functions', 'geometry']

export default function OnboardingPage() {
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  const [meta, setMeta] = useState(null)
  const [step, setStep] = useState('ratings')
  const [ratings, setRatings] = useState({})
  const [questions, setQuestions] = useState([])
  const [qIndex, setQIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const startRef = useRef(Date.now())
  const inputRef = useRef(null)

  useEffect(() => {
    let alive = true
    api('/meta')
      .then((data) => {
        if (!alive) return
        setMeta(data)
        const init = {}
        data.rating_topics.forEach((t) => {
          init[t.id] = 0
        })
        setRatings(init)
      })
      .catch((e) => setError(e.message))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (step === 'diagnostic' && feedback === null && inputRef.current) inputRef.current.focus()
  }, [step, qIndex, feedback])

  const current = questions[qIndex]
  const labels = meta?.rating_labels || { 0: 'Не знаю', 1: 'Слабо', 2: 'Средне', 3: 'Уверенно' }

  const grouped = useMemo(() => {
    if (!meta) return []
    const map = new Map()
    meta.rating_topics.forEach((t) => {
      if (!map.has(t.cluster)) map.set(t.cluster, [])
      map.get(t.cluster).push(t)
    })
    return CLUSTER_ORDER.filter((c) => map.has(c)).map((c) => ({ key: c, title: meta.clusters[c], topics: map.get(c) }))
  }, [meta])

  const startDiagnostic = async () => {
    setError('')
    setBusy(true)
    try {
      await api('/onboarding/ratings', {
        method: 'POST',
        body: { ratings: Object.entries(ratings).map(([id, value]) => ({ topic_id: Number(id), value })) },
      })
      const data = await api('/diagnostic')
      setQuestions(data.questions)
      setQIndex(0)
      setAnswer('')
      setFeedback(null)
      setStep('diagnostic')
      startRef.current = Date.now()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const submitAnswer = async (e) => {
    if (e) e.preventDefault()
    if (!current || busy || feedback) return
    if (!answer.trim()) return
    setError('')
    setBusy(true)
    try {
      const timeSpent = Math.max(1, Math.round((Date.now() - startRef.current) / 1000))
      const resp = await api('/attempt', {
        method: 'POST',
        body: { question_id: current.id, answer: answer.trim(), time_spent: timeSpent, hints_used: 0, mode: 'diagnostic' },
      })
      setFeedback(resp)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const nextQuestion = async () => {
    if (qIndex + 1 < questions.length) {
      setQIndex(qIndex + 1)
      setAnswer('')
      setFeedback(null)
      startRef.current = Date.now()
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await api('/diagnostic/complete', { method: 'POST' })
      setResult(data)
      setStep('result')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!meta) {
    return (
      <div className="onboard">
        <div className="onboard-card">{error ? <ErrorBox>{error}</ErrorBox> : <Loader label="Готовим диагностику…" />}</div>
      </div>
    )
  }

  return (
    <div className="onboard">
      <div className="onboard-top">
        <div className="auth-logo">
          <BrandMark size={36} />
          <div>
            <div className="brand-name">Axiom</div>
            <div className="brand-sub">Adaptive Intelligence for Learning</div>
          </div>
        </div>
        <div className="onboard-steps">
          <span className={step === 'ratings' ? 'step-pill active' : 'step-pill'}>1. Самооценка</span>
          <span className="step-line" />
          <span className={step === 'diagnostic' ? 'step-pill active' : 'step-pill'}>2. Диагностика</span>
          <span className="step-line" />
          <span className={step === 'result' ? 'step-pill active' : 'step-pill'}>3. Профиль</span>
        </div>
      </div>

      {step === 'ratings' && (
        <div className="onboard-card">
          <div className="eyebrow">Шаг 1 из 3</div>
          <h1 className="onboard-title">Как ты сам оцениваешь свои знания?</h1>
          <p className="onboard-sub">
            Это нужно не для оценки. Система сравнит твою самооценку с реальными результатами и найдёт темы, где ты можешь себя переоценивать.
          </p>
          {grouped.map((group) => (
            <div key={group.key} className="rate-group">
              <div className="rate-group-title">{group.title}</div>
              {group.topics.map((t) => (
                <div key={t.id} className="rate-row">
                  <div className="rate-title">{t.title}</div>
                  <div className="seg" role="group" aria-label={`Самооценка: ${t.title}`}>
                    {[0, 1, 2, 3].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={ratings[t.id] === v ? 'active' : ''}
                        onClick={() => setRatings((r) => ({ ...r, [t.id]: v }))}
                      >
                        {labels[v] || String(v)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="onboard-actions">
            <span className="muted">Дальше — 7 коротких диагностических заданий.</span>
            <button type="button" className="btn primary lg" onClick={startDiagnostic} disabled={busy}>
              {busy ? 'Сохраняем…' : 'Начать диагностику'}
              {!busy && <Icon name="arrowRight" size={18} />}
            </button>
          </div>
        </div>
      )}

      {step === 'diagnostic' && current && (
        <div className="onboard-card">
          <div className="eyebrow">Шаг 2 из 3 · Диагностика</div>
          <div className="diag-progress">
            <div className="diag-progress-bar">
              <span style={{ width: `${(qIndex / questions.length) * 100}%` }} />
            </div>
            <span className="muted">
              Задание {qIndex + 1} из {questions.length}
            </span>
          </div>

          <div className="q-meta">
            <span className="chip">{current.topic.title}</span>
            <span className="diff" title={`Сложность ${current.difficulty} из 5`}>
              {[1, 2, 3, 4, 5].map((d) => (
                <i key={d} className={d <= current.difficulty ? 'on' : ''} />
              ))}
            </span>
          </div>
          <h1 className="diag-prompt">{current.prompt}</h1>

          {!feedback ? (
            <form onSubmit={submitAnswer} className="diag-answer">
              {current.kind === 'choice' ? (
                <div className="options">
                  {current.options.map((opt) => (
                    <button
                      type="button"
                      key={opt}
                      className={`option${answer === opt ? ' selected' : ''}`}
                      onClick={() => setAnswer(opt)}
                    >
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
                />
              )}
              {error && <ErrorBox>{error}</ErrorBox>}
              <button type="submit" className="btn primary lg" disabled={!answer.trim() || busy}>
                {busy ? 'Проверяем…' : 'Ответить'}
              </button>
            </form>
          ) : (
            <div className={`result ${feedback.is_correct ? 'ok' : 'bad'}`}>
              <div className="result-head">
                <span className="result-ico">
                  <Icon name={feedback.is_correct ? 'check' : 'x'} size={20} strokeWidth={2.4} />
                </span>
                <div>
                  <div className="result-title">{feedback.is_correct ? 'Верно' : 'Не совсем'}</div>
                  <div className="result-line">
                    {feedback.is_correct ? (
                      `Тема «${feedback.topic.title}»: уровень ${Math.round(feedback.mastery_after * 100)}%`
                    ) : (
                      <>
                        Верный ответ: <b>{feedback.correct_answer}</b>
                      </>
                    )}
                  </div>
                </div>
              </div>
              {!feedback.is_correct && feedback.misconception_note && (
                <div className="note-line">
                  <Icon name="eye" size={15} /> {feedback.misconception_note}
                </div>
              )}
              <div className="explain">{feedback.explanation}</div>
              <button type="button" className="btn primary lg" onClick={nextQuestion} disabled={busy}>
                {qIndex + 1 < questions.length ? 'Следующее задание' : 'Построить профиль'}
                {!busy && <Icon name="arrowRight" size={18} />}
              </button>
            </div>
          )}
        </div>
      )}

      {step === 'result' && result && (
        <div className="onboard-card result-card">
          <div className="eyebrow">Шаг 3 из 3 · Профиль готов</div>
          <div className="result-hero">
            <Ring value={result.score} size={150} stroke={11}>
              <div className="ring-value">{result.score}%</div>
              <div className="ring-label">индекс знаний</div>
            </Ring>
            <div>
              <h1 className="onboard-title">Твоя стартовая карта знаний</h1>
              <p className="onboard-sub">{result.summary}</p>
              <div className="result-facts">
                <span className="chip">
                  <Icon name="check" size={14} /> Освоено тем: {result.mastered}
                </span>
                <span className="chip">
                  <Icon name="target" size={14} /> Зон роста: {result.gaps.length}
                </span>
              </div>
            </div>
          </div>

          <div className="level-list">
            {result.levels.map((l) => (
              <div key={l.topic_id} className="level-row">
                <div className="level-title">{l.title}</div>
                <div className="bar">
                  <span style={{ width: `${Math.max(4, l.mastery * 100)}%`, background: 'var(--accent)' }} />
                </div>
                <div className="level-pct">{Math.round(l.mastery * 100)}%</div>
                <StatusBadge status={l.status} label={l.status_label} color={meta.statuses[l.status]?.color} />
              </div>
            ))}
          </div>

          <div className="onboard-actions">
            <span className="muted">Дальше профиль будет уточняться после каждого задания.</span>
            <button
              type="button"
              className="btn primary lg"
              onClick={() => {
                if (user) setUser({ ...user, onboarded: true })
                navigate('/', { replace: true })
              }}
            >
              Перейти на главную
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
