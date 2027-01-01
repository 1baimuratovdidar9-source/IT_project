import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { JUST_REGISTERED_KEY, useAuth } from '../auth'
import { useI18n } from '../i18n'
import { BrandMark, ErrorBox, Icon, LangMenu, apiErrorText } from '../ui'

export default function AuthPage() {
  const { login, register } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!form.email.trim() || !form.password) {
      setError(t('errFillFields'))
      return
    }
    if (mode === 'register' && form.name.trim().length < 1) {
      setError(t('errNameShort'))
      return
    }
    if (mode === 'register' && form.password.length < 8) {
      setError(t('errPasswordShort'))
      return
    }
    if (mode === 'register' && !agree) {
      setError(t('errConsent'))
      return
    }
    setBusy('form')
    try {
      if (mode === 'login') {
        await login(form.email.trim(), form.password)
        navigate('/', { replace: true })
      } else {
        try {
          sessionStorage.setItem(JUST_REGISTERED_KEY, '1')
        } catch {
          /* ignore */
        }
        try {
          await register(form.name.trim(), form.email.trim(), form.password)
        } catch (err) {
          try {
            sessionStorage.removeItem(JUST_REGISTERED_KEY)
          } catch {
            /* ignore */
          }
          throw err
        }
      }
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy('')
    }
  }

  const demo = async () => {
    setError('')
    setBusy('demo')
    try {
      await login('demo@astra.app', 'astra123')
      navigate('/', { replace: true })
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy('')
    }
  }

  const features = [
    { icon: 'knowledge', title: t('authFeature1T'), text: t('authFeature1X') },
    { icon: 'target', title: t('authFeature2T'), text: t('authFeature2X') },
    { icon: 'lightbulb', title: t('authFeature3T'), text: t('authFeature3X') },
  ]

  const tab = (active: boolean) =>
    `cursor-pointer rounded-lg px-3 py-2 text-[13.5px] font-semibold transition ${active ? 'bg-panel text-text shadow-sm' : 'text-muted hover:text-text'}`

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <section className="relative flex flex-col justify-between gap-8 overflow-hidden border-b border-border bg-bg-soft p-7 lg:border-r lg:border-b-0 lg:p-12">
        <div className="pointer-events-none absolute -top-40 -right-32 size-105 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-44 -left-24 size-96 rounded-full bg-blue/10 blur-3xl" aria-hidden="true" />
        <div className="relative flex items-center gap-3">
          <BrandMark size={40} />
          <div>
            <div className="font-display text-[19px] leading-none font-extrabold tracking-[-0.02em]">Astra</div>
            <div className="mt-0.5 text-[10px] tracking-[0.07em] text-muted uppercase">Learning Intelligence</div>
          </div>
        </div>

        <div className="relative">
          <div className="eyebrow">{t('authEyebrow')}</div>
          <h1 className="font-display text-[clamp(calc(var(--num-scale)*30px),5vw,calc(var(--num-scale)*46px))] leading-[1.06] font-extrabold tracking-[-0.03em]">
            {t('authTitle')}
            <br />
            <span className="text-accent-text">{t('authAccent')}</span>
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-text-2">{t('authSub')}</p>
          <ul className="mt-8 flex flex-col gap-4 max-lg:hidden">
            {features.map((f) => (
              <li className="flex items-start gap-3" key={f.title}>
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon name={f.icon} size={18} />
                </span>
                <div>
                  <div className="text-sm font-semibold">{f.title}</div>
                  <div className="text-[12.5px] leading-relaxed text-muted">{f.text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative text-xs text-muted max-lg:hidden">{t('authFoot')}</div>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-6 lg:px-10">
        <div className="w-full max-w-105">
          <div className="mb-4 flex justify-end">
            <LangMenu />
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-panel-2 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={tab(mode === 'login')}
              onClick={() => {
                setMode('login')
                setError('')
              }}
            >
              {t('loginTab')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={tab(mode === 'register')}
              onClick={() => {
                setMode('register')
                setError('')
              }}
            >
              {t('registerTab')}
            </button>
          </div>

          <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.02em]">
            {mode === 'login' ? t('loginTitle') : t('registerTitle')}
          </h2>
          <p className="mt-1 mb-5 text-[13.5px] text-muted">{mode === 'login' ? t('loginSub') : t('registerSub')}</p>

          <form onSubmit={submit} className="form">
            {mode === 'register' && (
              <label className="field">
                <span>{t('name')}</span>
                <input className="input" value={form.name} onChange={update('name')} placeholder={t('namePlaceholder')} autoComplete="name" />
              </label>
            )}
            <label className="field">
              <span>{t('email')}</span>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={update('email')}
                placeholder={t('emailPlaceholder')}
                autoComplete="email"
              />
            </label>
            <label className="field">
              <span>{t('password')}</span>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={update('password')}
                placeholder={mode === 'register' ? t('passwordRegisterPlaceholder') : t('passwordLoginPlaceholder')}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
            </label>

            {mode === 'login' && (
              <div className="-mt-1 text-right">
                <Link to="/forgot-password" className="text-[13px] font-medium text-accent-text hover:underline">
                  {t('authForgotLink')}
                </Link>
              </div>
            )}

            {mode === 'register' && (
              <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] leading-relaxed text-text-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                />
                <span>
                  {t('authAgreePrefix')}{' '}
                  <Link to="/privacy" target="_blank" className="font-medium text-accent-text hover:underline">
                    {t('privacyLink')}
                  </Link>
                </span>
              </label>
            )}

            {error && <ErrorBox>{error}</ErrorBox>}

            <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={!!busy}>
              {busy === 'form' ? '…' : mode === 'login' ? t('loginBtn') : t('registerBtn')}
              {busy !== 'form' && <Icon name="arrowRight" size={18} />}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            <span>{t('orLabel')}</span>
          </div>

          <button type="button" className="btn btn-soft btn-full" onClick={() => void demo()} disabled={!!busy}>
            <Icon name="sparkles" size={18} />
            {t('demoBtn')}
          </button>
          <p className="mt-2.5 text-center text-xs text-muted">{t('demoNote')}</p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-[12px] text-muted">
            <Link to="/privacy" className="underline hover:text-text">
              {t('privacyLink')}
            </Link>
            <Link to="/feedback" className="underline hover:text-text">
              {t('feedbackLink')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
