import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BrandMark, ErrorBox, Icon } from '../ui'

const FEATURES = [
  { icon: 'knowledge', title: 'Модель знаний по каждой теме', text: 'Система отслеживает, насколько устойчиво ты решаешь задания, и строит карту пробелов.' },
  { icon: 'eye', title: 'Анализ причин ошибок', text: 'Не просто «неверно», а почему: концепция, алгоритм, вычисления или невнимательность.' },
  { icon: 'refresh', title: 'Повторение до забывания', text: 'Задания возвращаются ровно тогда, когда знание начинает слабеть.' },
]

export default function AuthPage() {
  const { user, loading, login, register, loginDemo } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  if (loading) {
    return (
      <div className="full-loader">
        <span className="spinner" />
      </div>
    )
  }
  if (user) return <Navigate to={user.onboarded ? '/' : '/onboarding'} replace />

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!form.email.trim() || !form.password) {
      setError('Заполни email и пароль.')
      return
    }
    if (mode === 'register' && form.name.trim().length < 2) {
      setError('Напиши, как к тебе обращаться.')
      return
    }
    if (mode === 'register' && form.password.length < 6) {
      setError('Пароль должен быть не короче 6 символов.')
      return
    }
    setBusy('form')
    try {
      const u = mode === 'login' ? await login(form.email, form.password) : await register(form.name, form.email, form.password)
      navigate(u.onboarded ? '/' : '/onboarding', { replace: true })
    } catch (err) {
      setError(err.message || 'Что-то пошло не так.')
    } finally {
      setBusy('')
    }
  }

  const demo = async () => {
    setError('')
    setBusy('demo')
    try {
      await loginDemo()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message || 'Не удалось открыть демо-профиль.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="auth">
      <section className="auth-art">
        <div className="auth-orbit orbit-a" />
        <div className="auth-orbit orbit-b" />
        <div className="auth-grid" />
        <div className="auth-logo">
          <BrandMark size={40} />
          <div>
            <div className="brand-name">Astra</div>
            <div className="brand-sub">Adaptive Intelligence for Learning</div>
          </div>
        </div>

        <div className="auth-copy">
          <div className="eyebrow">Персональная система обучения</div>
          <h1>
            Учись не по шаблону.
            <br />
            <span className="accent-text">Понимай, почему ошибаешься.</span>
          </h1>
          <p>
            Astra исследует, как ты решаешь задачи: какие темы знаешь устойчиво, где ошибаешься и что мешает двигаться дальше.
            Вместо общего плана — персональная стратегия обучения.
          </p>
          <ul className="feature-list">
            {FEATURES.map((f) => (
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

        <div className="auth-foot">Математика — первый предмет. Дальше — больше.</div>
      </section>

      <section className="auth-form-wrap">
        <div className="auth-card">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'tab active' : 'tab'} onClick={() => { setMode('login'); setError('') }}>
              Вход
            </button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'tab active' : 'tab'} onClick={() => { setMode('register'); setError('') }}>
              Регистрация
            </button>
          </div>

          <h2 className="auth-title">{mode === 'login' ? 'С возвращением' : 'Начнём учиться'}</h2>
          <p className="auth-sub">
            {mode === 'login'
              ? 'Продолжай с того места, где остановилась система.'
              : 'После короткой диагностики Astra построит твою карту знаний.'}
          </p>

          <form onSubmit={submit} className="form">
            {mode === 'register' && (
              <label className="field">
                <span>Имя</span>
                <input className="input" value={form.name} onChange={update('name')} placeholder="Как к тебе обращаться" autoComplete="name" />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input className="input" type="email" value={form.email} onChange={update('email')} placeholder="you@example.com" autoComplete="email" />
            </label>
            <label className="field">
              <span>Пароль</span>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={update('password')}
                placeholder={mode === 'register' ? 'Минимум 6 символов' : 'Твой пароль'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
            </label>

            {error && <ErrorBox>{error}</ErrorBox>}

            <button type="submit" className="btn primary lg full" disabled={!!busy}>
              {busy === 'form' ? 'Подожди…' : mode === 'login' ? 'Войти' : 'Создать профиль'}
              {busy !== 'form' && <Icon name="arrowRight" size={18} />}
            </button>
          </form>

          <div className="auth-divider">
            <span>или</span>
          </div>

          <button type="button" className="btn soft full" onClick={demo} disabled={!!busy}>
            <Icon name="sparkles" size={18} />
            {busy === 'demo' ? 'Открываем профиль…' : 'Посмотреть демо-профиль'}
          </button>
          <p className="auth-hint">В демо-профиле уже есть история обучения за 6 недель: карта знаний, ошибки и аналитика.</p>
        </div>
      </section>
    </div>
  )
}
