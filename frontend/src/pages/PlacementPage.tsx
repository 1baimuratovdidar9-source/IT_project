import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { JUST_REGISTERED_KEY } from '../auth'
import { choiceOptions } from '../choices'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText } from '../ui'
import type { AttemptResult, Question } from '../types'

interface PlacementItem {
  question: Question
  skill_id: number
  skill_title: string
  topic_id: number
  topic_title: string
}

interface PlacementQueue {
  done: boolean
  placement_done_at: string | null
  count: number
  items: PlacementItem[]
}

const LOCAL_DONE_KEY = 'astra_placement_done_v1'

function markLocalDone() {
  try {
    localStorage.setItem(LOCAL_DONE_KEY, '1')
  } catch {
    /* ignore */
  }
}

/** Short placement check: 8 questions on the key foundation skills. The check can be skipped. */
export default function PlacementPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [queue, setQueue] = useState<PlacementQueue | null>(null)
  const [loadError, setLoadError] = useState('')
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState('')
  const [text, setText] = useState('')
  const [results, setResults] = useState<Record<number, AttemptResult>>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(false)

  const load = () => {
    setLoadError('')
    api<PlacementQueue>('/placement/queue')
      .then((data) => {
        setQueue(data)
        setFinished(data.items.length === 0)
      })
      .catch((err) => setLoadError(apiErrorText(err, t as never)))
  }

  useEffect(() => {
    try {
      sessionStorage.removeItem(JUST_REGISTERED_KEY)
    } catch {
      /* ignore */
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const items = useMemo(() => queue?.items ?? [], [queue])
  const item = items[index]
  const result = results[index]
  const question = item?.question
  const isChoice = !!question && (question.type === 'single_choice' || (question.choices ?? []).length > 0)
  const options = question ? choiceOptions(question) : []

  const summary = useMemo(() => {
    const byTopic = new Map<string, { topic_title: string; correct: number; total: number; order: number }>()
    let correct = 0
    items.forEach((entry, i) => {
      const ok = !!results[i]?.validation.is_correct
      if (ok) correct += 1
      const current = byTopic.get(entry.topic_title)
      if (current) {
        current.total += 1
        if (ok) current.correct += 1
      } else {
        byTopic.set(entry.topic_title, { topic_title: entry.topic_title, correct: ok ? 1 : 0, total: 1, order: i })
      }
    })
    const topics = [...byTopic.values()].sort((a, b) => {
      const aWrong = a.total - a.correct
      const bWrong = b.total - b.correct
      return bWrong - aWrong || a.order - b.order
    })
    const firstWrong = items.find((_, i) => results[i] && !results[i].validation.is_correct)
    const firstSkill = (firstWrong ?? items[0])?.skill_id ?? null
    return { correct, total: items.length, topics, firstSkill }
  }, [items, results])

  const finish = async () => {
    markLocalDone()
    setFinished(true)
    try {
      await api('/placement/complete', { method: 'POST' })
    } catch {
      // The check is finished on this device even when the server call fails.
    }
  }

  const skip = () => {
    markLocalDone()
    navigate('/')
  }

  const submit = async () => {
    if (!question || !item || result) return
    setError('')
    let answer = (isChoice ? selected : text).trim()
    if (isChoice && question.type !== 'single_choice') {
      answer = options.find((opt) => opt.id === answer)?.text.trim() ?? ''
    }
    if (!answer) {
      setError(t('err_invalid_answer_format'))
      return
    }
    setSubmitting(true)
    try {
      const res = await api<AttemptResult>(`/questions/${question.id}/attempts`, {
        method: 'POST',
        body: { answer, hints_used: false, solution_seen: false },
      })
      setResults((prev) => ({ ...prev, [index]: res }))
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setSubmitting(false)
    }
  }

  const next = () => {
    setError('')
    if (index + 1 >= items.length) {
      void finish()
      return
    }
    setIndex(index + 1)
    setSelected('')
    setText('')
  }

  if (loadError) {
    return (
      <div className="page">
        <PageHead eyebrow={t('placementEyebrow')} title={t('placementTitle')} sub={t('placementSub')} />
        <ErrorBox>{loadError}</ErrorBox>
        <div>
          <button type="button" className="btn btn-soft" onClick={load}>
            {t('retry')}
          </button>
        </div>
      </div>
    )
  }

  if (!queue) {
    return (
      <div className="page">
        <PageHead eyebrow={t('placementEyebrow')} title={t('placementTitle')} sub={t('placementSub')} />
        <Loader />
      </div>
    )
  }

  if (finished) {
    return (
      <div className="page">
        <PageHead eyebrow={t('placementEyebrow')} title={t('placementResultTitle')}>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('/')}>
            <Icon name="home" size={15} />
            {t('home')}
          </button>
        </PageHead>
        <section className="card flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-sm">
              <Icon name="check" size={13} />
              {t('placementScore', { correct: summary.correct, total: summary.total })}
            </span>
          </div>
          {summary.total === 0 ? (
            <p className="text-[13.5px] text-text-2">{t('placementEmpty')}</p>
          ) : summary.topics.length > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="eyebrow">{t('placementTopicsTitle')}</div>
              <ul className="flex list-none flex-col gap-1.5 p-0">
                {summary.topics.map((topic) => (
                  <li key={topic.topic_title} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-panel-2 px-3 py-2 text-[13.5px]">
                    <span className="min-w-0 truncate text-text">{topic.topic_title}</span>
                    <span className="chip chip-sm shrink-0">
                      {topic.correct === topic.total ? t('placementAllGood') : `${topic.correct} / ${topic.total}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(summary.firstSkill ? `/learn?skill=${summary.firstSkill}` : '/session')}
            >
              <Icon name="play" size={16} />
              {t('placementStartSession')}
            </button>
            <button type="button" className="btn btn-soft" onClick={() => navigate('/')}>
              <Icon name="sparkles" size={16} />
              {t('placementOpenRecs')}
            </button>
          </div>
        </section>
      </div>
    )
  }

  if (!item || !question) {
    return (
      <div className="page">
        <PageHead eyebrow={t('placementEyebrow')} title={t('placementTitle')} sub={t('placementSub')} />
        <div className="mini-empty">
          <Icon name="info" size={16} /> {t('placementEmpty')}
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('placementEyebrow')} title={t('placementTitle')} sub={t('placementSub')}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={skip}>
          {t('placementSkip')}
        </button>
      </PageHead>

      <div className="flex items-center gap-1.5" aria-hidden="true">
        {items.map((entry, i) => {
          const res = results[i]
          const cls = res
            ? res.validation.is_correct
              ? 'bg-green'
              : 'bg-red'
            : i === index
              ? 'bg-accent'
              : i < index
                ? 'bg-border-strong'
                : 'bg-panel-3'
          return <span key={entry.question.id} className={`h-1.5 flex-1 rounded-full transition-colors ${cls}`} />
        })}
      </div>

      <section className="card flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="eyebrow">{t('placementQuestion', { n: index + 1, total: items.length })}</div>
            <h2 className="card-title">{item.skill_title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip chip-sm">{item.topic_title}</span>
            <span className="chip chip-sm">{isChoice ? t('formTypeChoice') : t('formShort')}</span>
          </div>
        </div>

        <div className="prompt-box">{question.prompt}</div>

        {isChoice ? (
          <div className="flex flex-col gap-2.5">
            {options.map((opt, optIndex) => {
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
                  onClick={() => setSelected(opt.id)}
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
          <div>
            <input
              className="input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              disabled={!!result}
              placeholder={t('answerPlaceholderNumber')}
              aria-label={t('answerLabel')}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !result) void submit()
              }}
            />
          </div>
        )}

        {error && <ErrorBox>{error}</ErrorBox>}

        {result && (
          <div className={`rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed ${result.validation.is_correct ? 'border-green/30 bg-green/10' : 'border-red/30 bg-red/10'}`}>
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <Icon name={result.validation.is_correct ? 'check' : 'x'} size={15} />
              <span className={result.validation.is_correct ? 'text-green' : 'text-red'}>
                {result.validation.is_correct ? t('placementCorrect') : t('placementWrong')}
              </span>
              {!result.validation.is_correct && result.correct_answer && (
                <span className="font-normal text-text-2">
                  {`${t('placementCorrectAnswer')}: ${result.correct_answer}`}
                </span>
              )}
            </div>
            {result.explanation && <div className="mt-1.5 text-text-2">{result.explanation}</div>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!result ? (
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={submitting}>
              <Icon name="check" size={16} />
              {t('placementSubmit')}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={next}>
              {index + 1 >= items.length ? t('placementFinish') : t('placementNext')}
              <Icon name="arrowRight" size={16} />
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
