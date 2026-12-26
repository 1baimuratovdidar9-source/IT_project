import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, apiStream } from './api'
import { useI18n } from './i18n'
import { ErrorBox, Icon } from './ui'

interface TutorStatus {
  enabled: boolean
  daily_limit: number
  used_today: number
  remaining: number
}

interface TutorMessageView {
  id: number | string
  mode: string
  role: 'user' | 'assistant'
  content: string
}

interface Props {
  topicId?: number | null
  skillId?: number | null
  questionId?: number | null
  allowMistake?: boolean
  onClose: () => void
}

const MODE_KEYS = {
  explain: 'tutorExplain',
  hint: 'tutorHint',
  mistake: 'tutorMistake',
  custom: 'tutorPlaceholder',
} as const

function errorText(code: string, t: (key: never) => string): string {
  if (code === 'tutor_limit_reached') return t('tutorErrLimit' as never)
  if (code === 'no_attempt') return t('tutorErrNoAttempt' as never)
  if (code === 'tutor_not_configured') return t('tutorErrDisabled' as never)
  if (code === 'tutor_unavailable' || code === 'network') return t('tutorErrUnavailable' as never)
  return t('tutorErrGeneric' as never)
}

export function useTutorStatus(): TutorStatus | null {
  const [status, setStatus] = useState<TutorStatus | null>(null)
  useEffect(() => {
    let alive = true
    api<TutorStatus>('/tutor/status')
      .then((res) => {
        if (alive) setStatus(res)
      })
      .catch(() => {
        /* the tutor block stays hidden */
      })
    return () => {
      alive = false
    }
  }, [])
  return status
}

export default function TutorPanel({ topicId = null, skillId = null, questionId = null, allowMistake = false, onClose }: Props) {
  const { t } = useI18n()
  const [status, setStatus] = useState<TutorStatus | null>(null)
  const [messages, setMessages] = useState<TutorMessageView[]>([])
  const [streamMode, setStreamMode] = useState<string | null>(null)
  const [streamText, setStreamText] = useState('')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let alive = true
    const query = new URLSearchParams()
    if (questionId !== null) query.set('question_id', String(questionId))
    else if (skillId !== null) query.set('skill_id', String(skillId))
    else if (topicId !== null) query.set('topic_id', String(topicId))
    const historyQuery = query.toString()
    Promise.all([
      api<TutorStatus>('/tutor/status').catch(() => null),
      historyQuery
        ? api<{ messages: TutorMessageView[] }>(`/tutor/history?${historyQuery}`).catch(() => ({ messages: [] }))
        : Promise.resolve({ messages: [] }),
    ]).then(([statusRes, historyRes]) => {
      if (!alive) return
      if (statusRes) setStatus(statusRes)
      setMessages(historyRes.messages)
    })
    return () => {
      alive = false
      abortRef.current?.abort()
    }
  }, [topicId, skillId, questionId])

  const modeLabel = (mode: string) => {
    const key = MODE_KEYS[mode as keyof typeof MODE_KEYS]
    return key ? t(key) : mode
  }

  const refreshStatus = () => {
    api<TutorStatus>('/tutor/status')
      .then((res) => setStatus(res))
      .catch(() => {})
  }

  const ask = async (mode: 'explain' | 'hint' | 'mistake' | 'custom', text = '') => {
    if (busy) return
    if (mode === 'custom' && !text.trim()) return
    setError('')
    setBusy(true)
    setStreamMode(mode)
    setStreamText('')
    const localId = `local-${Date.now()}`
    const userMessage: TutorMessageView = {
      id: localId,
      mode,
      role: 'user',
      content: mode === 'custom' ? text.trim() : '',
    }
    setMessages((prev) => [...prev, userMessage])
    const controller = new AbortController()
    abortRef.current = controller
    let answer = ''
    try {
      await apiStream('/tutor/ask', {
        body: {
          mode,
          skill_id: skillId ?? undefined,
          question_id: questionId ?? undefined,
          topic_id: topicId ?? undefined,
          text: mode === 'custom' ? text.trim() : '',
        },
        signal: controller.signal,
        onText: (piece) => {
          answer += piece
          setStreamText(answer)
        },
      })
      setMessages((prev) => [
        ...prev,
        { id: `assistant-${Date.now()}`, mode, role: 'assistant', content: answer },
      ])
      if (mode === 'custom') setInput('')
      refreshStatus()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (answer) {
          setMessages((prev) => [
            ...prev,
            { id: `assistant-${Date.now()}`, mode, role: 'assistant', content: answer },
          ])
        } else {
          setMessages((prev) => prev.filter((item) => item.id !== localId))
        }
      } else {
        setMessages((prev) => prev.filter((item) => item.id !== localId))
        const code = err instanceof Error && 'code' in err ? String((err as { code: unknown }).code) : 'generic'
        setError(errorText(code, t as never))
      }
    } finally {
      abortRef.current = null
      setBusy(false)
      setStreamMode(null)
      setStreamText('')
    }
  }

  const submitCustom = (e: FormEvent) => {
    e.preventDefault()
    void ask('custom', input)
  }

  if (!status || !status.enabled) return null

  const limitLeft = status.remaining <= 0
  const blocked = busy || limitLeft

  const bubble = (role: 'user' | 'assistant', mode: string, content: string, key: string | number) => (
    <div key={key} className={`flex ${role === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[92%] rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap ${
          role === 'user'
            ? 'border-accent-text/40 bg-accent-soft text-text'
            : 'border-border bg-panel-2 text-text-2'
        }`}
      >
        {role === 'user' && <div className="mb-0.5 text-[11px] font-semibold text-muted">{modeLabel(mode)}</div>}
        {role === 'user' && mode !== 'custom' ? '' : content}
      </div>
    </div>
  )

  return (
    <section className="card p-5" aria-label={t('tutor')}>
      <div className="card-head">
        <div>
          <h2 className="card-title flex items-center gap-2">
            <Icon name="sparkles" size={18} /> {t('tutor')}
          </h2>
          <div className="card-sub">{t('tutorDisclaimer')}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          <Icon name="x" size={15} />
          {t('close')}
        </button>
      </div>

      {(messages.length > 0 || streamMode !== null) && (
        <div className="mt-4 flex flex-col gap-2.5">
          {messages.map((item) =>
            item.role === 'user'
              ? bubble('user', item.mode, item.content, item.id)
              : bubble('assistant', item.mode, item.content, item.id),
          )}
          {streamMode !== null && bubble('assistant', streamMode, streamText || t('tutorThinking'), 'stream')}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-soft btn-sm" disabled={blocked} onClick={() => void ask('explain')}>
          <Icon name="book" size={15} />
          {t('tutorExplain')}
        </button>
        <button type="button" className="btn btn-soft btn-sm" disabled={blocked} onClick={() => void ask('hint')}>
          <Icon name="lightbulb" size={15} />
          {t('tutorHint')}
        </button>
        {allowMistake && (
          <button type="button" className="btn btn-soft btn-sm" disabled={blocked} onClick={() => void ask('mistake')}>
            <Icon name="search" size={15} />
            {t('tutorMistake')}
          </button>
        )}
      </div>

      <form className="mt-3 flex flex-wrap gap-2" onSubmit={submitCustom}>
        <input
          className="input min-w-0 flex-1"
          value={input}
          maxLength={1000}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('tutorPlaceholder')}
          aria-label={t('tutorPlaceholder')}
          disabled={busy}
        />
        <button type="submit" className="btn btn-primary" disabled={blocked || !input.trim()}>
          <Icon name="arrowRight" size={16} />
          {t('tutorSend')}
        </button>
      </form>

      {error && (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}

      {limitLeft ? (
        <div className="hint-box mt-3">
          <Icon name="info" size={15} /> {t('tutorErrLimit')}
        </div>
      ) : (
        <p className="thinking mt-3">{t('tutorRemaining', { n: status.remaining })}</p>
      )}
    </section>
  )
}
