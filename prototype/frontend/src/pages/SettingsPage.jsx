import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { ErrorBox, Icon, PageHead } from '../ui'

export default function SettingsPage() {
  const { user, updateProfile, theme, setTheme, logout } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(user?.name || '')
  const [minutes, setMinutes] = useState(user?.daily_minutes || 30)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const save = async (e) => {
    e.preventDefault()
    setError('')
    setSaved(false)
    if (name.trim().length < 2) {
      setError('Имя должно быть не короче 2 символов.')
      return
    }
    setBusy(true)
    try {
      await updateProfile({ name: name.trim(), daily_minutes: Number(minutes) })
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead eyebrow="Настройки" title="Профиль и параметры" sub="Имя, цель по времени и оформление интерфейса." />

      <div className="settings-grid">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">Профиль ученика</h2>
              <div className="card-sub">Эти данные видны только тебе</div>
            </div>
          </div>
          <form className="form" onSubmit={save}>
            <label className="field">
              <span>Имя</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </label>
            <label className="field">
              <span>Email</span>
              <input className="input" value={user?.email || ''} disabled />
            </label>
            <label className="field">
              <span>Цель по времени в день</span>
              <select className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)}>
                {[15, 20, 30, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>
                    {m} минут
                  </option>
                ))}
              </select>
            </label>
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="settings-actions">
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? 'Сохраняем…' : saved ? 'Сохранено' : 'Сохранить изменения'}
                {saved && <Icon name="check" size={17} />}
              </button>
              {saved && <span className="muted">Изменения применены.</span>}
            </div>
          </form>
        </section>

        <div className="settings-col">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Оформление</h2>
                <div className="card-sub">Тема сохраняется в профиле</div>
              </div>
            </div>
            <div className="theme-cards">
              <button type="button" className={`theme-card${theme === 'dark' ? ' active' : ''}`} onClick={() => setTheme('dark')}>
                <span className="theme-preview dark">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="theme-name">
                  <Icon name="moon" size={17} /> Тёмная
                </span>
              </button>
              <button type="button" className={`theme-card${theme === 'light' ? ' active' : ''}`} onClick={() => setTheme('light')}>
                <span className="theme-preview light">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="theme-name">
                  <Icon name="sun" size={17} /> Светлая
                </span>
              </button>
            </div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Как работает Axiom</h2>
                <div className="card-sub">Коротко о ключевых принципах</div>
              </div>
            </div>
            <ul className="principles">
              <li><b>Модель знаний.</b> Каждая попытка обновляет вероятность освоения темы и уверенность системы.</li>
              <li><b>Гипотезы, а не ярлыки.</b> Ошибка запускает предположение о пробеле в основе, которое проверяется отдельным заданием.</li>
              <li><b>Интервальное повторение.</b> Чем устойчивее знание, тем реже система к нему возвращается.</li>
              <li><b>Объяснимость.</b> У каждой рекомендации и оценки есть причина.</li>
            </ul>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">Сессия</h2>
                <div className="card-sub">Выйти из профиля на этом устройстве</div>
              </div>
            </div>
            <button type="button" className="btn soft" onClick={() => { logout(); navigate('/auth') }}>
              <Icon name="logout" size={17} /> Выйти из аккаунта
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
