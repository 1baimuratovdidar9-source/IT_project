import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { BrandMark, ErrorBox, Icon, LangMenu } from '../ui'

const TOKEN_KEY = 'astra_admin_token'

interface FeedbackRow {
  id: number
  name: string
  email: string
  page: string
  message: string
  created_at: string
}

async function adminRequest<T>(path: string, token: string, method = 'GET'): Promise<T> {
  const res = await fetch(`/api${path}`, { method, headers: { 'X-Admin-Token': token } })
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as { detail?: unknown } | null
  if (!res.ok) {
    const code = typeof data?.detail === 'string' ? data.detail : 'generic'
    throw new Error(code)
  }
  return data as T
}

export default function AdminFeedbackPage() {
  const { t, lang } = useI18n()
  const [token, setToken] = useState('')
  const [activeToken, setActiveToken] = useState('')
  const [messages, setMessages] = useState<FeedbackRow[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const errorText = useCallback(
    (code: string) => {
      if (code === 'admin_not_configured') return t('adminFeedbackNotConfigured')
      if (code === 'wrong_admin_token') return t('adminFeedbackBadToken')
      return t('adminFeedbackBadToken')
    },
    [t],
  )

  const load = useCallback(
    async (key: string) => {
      if (!key.trim()) {
        setError(t('adminFeedbackNoToken'))
        return
      }
      setLoading(true)
      setError('')
      try {
        const data = await adminRequest<{ total: number; messages: FeedbackRow[] }>(
          '/admin/feedback',
          key,
        )
        setMessages(data.messages)
        setTotal(data.total)
        setActiveToken(key)
        try {
          sessionStorage.setItem(TOKEN_KEY, key)
        } catch {
          /* ignore */
        }
      } catch (err) {
        setError(errorText(err instanceof Error ? err.message : 'generic'))
        setMessages([])
        setTotal(0)
      } finally {
        setLoading(false)
      }
    },
    [errorText, t],
  )

  useEffect(() => {
    let saved = '' // eslint-disable-line no-useless-assignment
    try {
      saved = sessionStorage.getItem(TOKEN_KEY) || ''
    } catch {
      saved = ''
    }
    if (saved) {
      setToken(saved)
      void load(saved)
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void load(token)
  }

  const remove = async (row: FeedbackRow) => {
    if (!activeToken) return
    if (!window.confirm(t('adminFeedbackDelete') + ' #' + row.id + '?')) return
    setDeletingId(row.id)
    setError('')
    try {
      await adminRequest(`/admin/feedback/${row.id}`, activeToken, 'DELETE')
      setMessages((list) => list.filter((item) => item.id !== row.id))
      setTotal((value) => Math.max(0, value - 1))
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : 'generic'))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-50 border-b border-border bg-bg-soft/85 backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-[920px] items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Astra">
            <BrandMark size={32} />
            <span className="font-display text-[19px] leading-none font-extrabold tracking-[-0.02em]">
              Astra
            </span>
          </Link>
          <LangMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-8 sm:py-12">
        <div className="eyebrow">Astra</div>
        <h1 className="font-display text-[clamp(24px,4vw,36px)] leading-tight font-extrabold tracking-[-0.03em]">
          {t('adminFeedbackTitle')}
        </h1>
        <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-text-2">
          {t('adminFeedbackSub')}
        </p>

        <form className="card mt-6 flex max-w-xl flex-col gap-3 p-5" onSubmit={submit}>
          <label className="field">
            <span>{t('adminFeedbackToken')}</span>
            <input
              className="input"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t('adminFeedbackTokenPlaceholder')}
              autoComplete="off"
            />
          </label>
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? '…' : t('adminFeedbackOpen')}
            </button>
            {activeToken && (
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => void load(activeToken)}
                disabled={loading}
              >
                <Icon name="refresh" size={16} />
                {t('adminFeedbackRefresh')}
              </button>
            )}
          </div>
        </form>

        {activeToken && (
          <div className="mt-6">
            <p className="text-[13px] font-semibold text-muted">
              {t('adminFeedbackTotal', { n: total })}
            </p>
            {messages.length === 0 ? (
              <p className="mt-3 text-sm text-text-2">{t('adminFeedbackEmpty')}</p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {messages.map((row) => (
                  <article key={row.id} className="card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[13px] font-semibold">
                        #{row.id} · {row.name || t('adminFeedbackAnonymous')}
                      </div>
                      <div className="text-[12px] text-muted">
                        {new Date(row.created_at).toLocaleString(lang)}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-col gap-0.5 text-[12.5px] text-text-2">
                      <span>
                        {t('adminFeedbackEmailLabel')}:{' '}
                        {row.email ? (
                          <a className="text-link" href={`mailto:${row.email}`}>
                            {row.email}
                          </a>
                        ) : (
                          '—'
                        )}
                      </span>
                      {row.page && (
                        <span>
                          {t('adminFeedbackPage')}: {row.page}
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed whitespace-pre-wrap">{row.message}</p>
                    <div className="mt-3">
                      <button
                        type="button"
                        className="btn btn-soft text-red hover:border-red/40"
                        onClick={() => void remove(row)}
                        disabled={deletingId === row.id}
                      >
                        <Icon name="trash" size={16} />
                        {t('adminFeedbackDelete')}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
