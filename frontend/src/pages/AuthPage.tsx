import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { LANGS, useI18n } from '../i18n'
import { BrandMark, ErrorBox, Icon, apiErrorText } from '../ui'

export default function AuthPage() {
  const { login, register } = useAuth()
  const { t, lang, setLang } = useI18n()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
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
    setBusy('form')
    try {
      if (mode === 'login') await login(form.email.trim(), form.password)
      else await register(form.name.trim(), form.email.trim(), form.password)
      navigate('/', { replace: true })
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
      await login('demo@axiom.app', 'axiom123')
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

  return (
    <div className="auth">
      <section className="auth-art">
        <div className="auth-orbit orbit-a" />
        <div className="auth-orbit orbit-b" />
        <div className="auth-grid" />
        <div className="auth-logo">
          <BrandMark size={40} />
          <div>
            <div className="brand-name">Axiom</div>
            <div className="brand-sub">Learning Intelligence</div>
          </div>
        </div>

        <div className="auth-copy">
          <div className="eyebrow">{t('authEyebrow')}</div>
          <h1>
            {t('authTitle')}
            <br />
            <span className="accent-text">{t('authAccent')}</span>
          </h1>
          <p>{t('authSub')}</p>
          <ul className="feature-list">
            {features.map((f) => (
              <li key={f.title}>
                <span className="feature-ico">
                  <Icon name={f.icon} size={18} />
                </span>
                <div>
                  <div className="feature-title">{f.title}</div>
                  <div className="feature-text">{f.text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="auth-foot">{t('authFoot')}</div>
      </section>

      <section className="auth-form-wrap">
        <div className="auth-card">
          <div className="auth-lang" role="group" aria-label="Language">
            {LANGS.map((item) => (
              <button
                key={item.code}
                type="button"
                className={`seg-btn${lang === item.code ? ' active' : ''}`}
                onClick={() => setLang(item.code)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'tab active' : 'tab'}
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
              className={mode === 'register' ? 'tab active' : 'tab'}
              onClick={() => {
                setMode('register')
                setError('')
              }}
            >
              {t('registerTab')}
            </button>
          </div>

          <h2 className="auth-title">{mode === 'login' ? t('loginTitle') : t('registerTitle')}</h2>
          <p className="auth-sub">{mode === 'login' ? t('loginSub') : t('registerSub')}</p>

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

            {error && <ErrorBox>{error}</ErrorBox>}

            <button type="submit" className="btn primary lg full" disabled={!!busy}>
              {busy === 'form' ? '…' : mode === 'login' ? t('loginBtn') : t('registerBtn')}
              {busy !== 'form' && <Icon name="arrowRight" size={18} />}
            </button>
          </form>

          <div className="auth-divider">
            <span>{t('orLabel')}</span>
          </div>

          <button type="button" className="btn soft full" onClick={() => void demo()} disabled={!!busy}>
            <Icon name="sparkles" size={18} />
            {t('demoBtn')}
          </button>
          <p className="auth-hint">{t('demoNote')}</p>
        </div>
      </section>
    </div>
  )
}
