import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import { BrandMark, ErrorBox, LangMenu, apiErrorText } from '../ui'

function PublicCard({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-105">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link to="/auth" className="flex items-center gap-3">
            <BrandMark size={36} />
            <span className="font-display text-[18px] font-extrabold tracking-[-0.02em]">Astra</span>
          </Link>
          <LangMenu />
        </div>
        <section className="card p-6">
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 mb-5 text-[13.5px] text-muted">{sub}</p>
          {children}
        </section>
      </div>
    </div>
  )
}

export function ForgotPasswordPage() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!email.trim()) {
      setError(t('errFillFields'))
      return
    }
    setBusy(true)
    try {
      await api('/auth/password-reset/request', { method: 'POST', body: { email: email.trim() }, auth: false })
      setSent(true)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PublicCard title={t('forgotTitle')} sub={t('forgotSub')}>
      {sent ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-sm text-text-2">
            {t('forgotSent')}
          </p>
          <Link to="/auth" className="btn btn-primary btn-full">
            {t('forgotBack')}
          </Link>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>{t('email')}</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('emailPlaceholder')}
              autoComplete="email"
            />
          </label>
          {error && <ErrorBox>{error}</ErrorBox>}
          <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
            {busy ? '…' : t('forgotBtn')}
          </button>
          <Link to="/auth" className="text-center text-[13px] font-medium text-accent-text hover:underline">
            {t('forgotBack')}
          </Link>
        </form>
      )}
    </PublicCard>
  )
}

export function ResetPasswordPage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const token = (params.get('token') || '').trim()
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState(token ? '' : t('err_reset_token_invalid'))
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError(t('errPasswordShort'))
      return
    }
    setBusy(true)
    try {
      await api('/auth/password-reset/confirm', {
        method: 'POST',
        body: { token, new_password: password },
        auth: false,
      })
      setDone(true)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PublicCard title={t('resetTitle')} sub={t('resetSub')}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-sm text-text-2">
            {t('resetDone')}
          </p>
          <Link to="/auth" className="btn btn-primary btn-full">
            {t('forgotBack')}
          </Link>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>{t('resetNewPassword')}</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('passwordRegisterPlaceholder')}
              autoComplete="new-password"
            />
          </label>
          {error && <ErrorBox>{error}</ErrorBox>}
          <button type="submit" className="btn btn-primary btn-full" disabled={busy || !token}>
            {busy ? '…' : t('resetBtn')}
          </button>
          <Link to="/auth" className="text-center text-[13px] font-medium text-accent-text hover:underline">
            {t('forgotBack')}
          </Link>
        </form>
      )}
    </PublicCard>
  )
}

export function VerifyEmailPage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const token = (params.get('token') || '').trim()
  const [state, setState] = useState<'loading' | 'ok' | 'error'>(token ? 'loading' : 'error')
  const [error, setError] = useState(token ? '' : t('err_verify_token_invalid'))

  useEffect(() => {
    if (!token) return
    let alive = true
    api(`/auth/verify-email?token=${encodeURIComponent(token)}`, { auth: false })
      .then(() => {
        if (alive) setState('ok')
      })
      .catch((err) => {
        if (!alive) return
        setError(apiErrorText(err, t as never))
        setState('error')
      })
    return () => {
      alive = false
    }
  }, [token, t])

  return (
    <PublicCard title={t('verifyTitle')} sub={t('verifySub')}>
      {state === 'loading' && (
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="spinner" />
          {t('verifyChecking')}
        </div>
      )}
      {state === 'ok' && (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-sm text-text-2">
            {t('verifyOk')} {t('verifyOkNote')}
          </p>
          <Link to="/auth" className="btn btn-primary btn-full">
            {t('verifyGoLogin')}
          </Link>
        </div>
      )}
      {state === 'error' && (
        <div className="flex flex-col gap-4">
          <ErrorBox>{error}</ErrorBox>
          <Link to="/auth" className="btn btn-soft btn-full">
            {t('forgotBack')}
          </Link>
        </div>
      )}
    </PublicCard>
  )
}
