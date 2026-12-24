import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, downloadJson } from '../api'
import { useAuth } from '../auth'
import { LANGS, useI18n } from '../i18n'
import { ErrorBox, Icon, PageHead, apiErrorText } from '../ui'
import type { Lang, User } from '../types'

export default function SettingsPage() {
  const { user, setUser, theme, setTheme, logout } = useAuth()
  const { t, lang, setLang } = useI18n()
  const navigate = useNavigate()

  const [name, setName] = useState(user?.name || '')
  const [profileNote, setProfileNote] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordNote, setPasswordNote] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)

  const [dataError, setDataError] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [communityUrl, setCommunityUrl] = useState('')

  useEffect(() => {
    api<{ community_url: string }>('/health')
      .then((res) => setCommunityUrl(res.community_url || ''))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (user) setName(user.name)
  }, [user])

  if (!user) return null

  const patchPreferences = async (body: Record<string, unknown>) => {
    setDataError('')
    try {
      const res = await api<{ user: User }>('/me/preferences', { method: 'PATCH', body })
      setUser(res.user)
    } catch (err) {
      setDataError(apiErrorText(err, t as never))
    }
  }

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setProfileError('')
    setProfileNote('')
    if (!name.trim()) {
      setProfileError(t('errNameShort'))
      return
    }
    setProfileBusy(true)
    try {
      const res = await api<{ user: User }>('/me/profile', { method: 'PATCH', body: { name: name.trim() } })
      setUser(res.user)
      setProfileNote(t('setSaved'))
    } catch (err) {
      setProfileError(apiErrorText(err, t as never))
    } finally {
      setProfileBusy(false)
    }
  }

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    setPasswordError('')
    setPasswordNote('')
    if (!currentPassword || newPassword.length < 8) {
      setPasswordError(t('errPasswordShort'))
      return
    }
    setPasswordBusy(true)
    try {
      await api('/me/password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      })
      setCurrentPassword('')
      setNewPassword('')
      setPasswordNote(t('setPasswordDone'))
    } catch (err) {
      setPasswordError(apiErrorText(err, t as never))
    } finally {
      setPasswordBusy(false)
    }
  }

  const changeUiLanguage = async (code: Lang) => {
    setLang(code)
    await patchPreferences({ ui_language: code })
  }

  const exportData = async () => {
    setDataError('')
    try {
      const data = await api<unknown>('/me/export')
      downloadJson('axiom-data.json', data)
    } catch (err) {
      setDataError(apiErrorText(err, t as never))
    }
  }

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault()
    setDeleteError('')
    if (!deletePassword) {
      setDeleteError(t('errFillFields'))
      return
    }
    if (!window.confirm(t('setDeleteConfirm'))) return
    setDeleteBusy(true)
    try {
      await api('/me', { method: 'DELETE', body: { password: deletePassword } })
      await logout()
      navigate('/auth', { replace: true })
    } catch (err) {
      setDeleteError(apiErrorText(err, t as never))
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('setEyebrow')} title={t('setTitle')} sub={t('setSub')} />

      {dataError && <ErrorBox>{dataError}</ErrorBox>}

      <div className="two-col">
        <div className="stack">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setAccount')}</h2>
                <div className="card-sub">{t('setAccountSub')}</div>
              </div>
            </div>
            <form className="form mt-12" onSubmit={saveProfile}>
              <label className="field">
                <span>{t('setName')}</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
              </label>
              <label className="field">
                <span>{t('setEmail')}</span>
                <input className="input" value={user.email} disabled />
              </label>
              {profileError && <ErrorBox>{profileError}</ErrorBox>}
              <div className="settings-actions">
                <button type="submit" className="btn primary" disabled={profileBusy}>
                  {profileNote ? t('setSaved') : t('setSave')}
                  {profileNote && <Icon name="check" size={17} />}
                </button>
              </div>
            </form>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setPasswordSub')}</h2>
              </div>
            </div>
            <form className="form mt-12" onSubmit={changePassword}>
              <label className="field">
                <span>{t('setCurrentPassword')}</span>
                <input
                  className="input"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>
              <label className="field">
                <span>{t('setNewPassword')}</span>
                <input
                  className="input"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('passwordRegisterPlaceholder')}
                  autoComplete="new-password"
                />
              </label>
              {passwordError && <ErrorBox>{passwordError}</ErrorBox>}
              <div className="settings-actions">
                <button type="submit" className="btn primary" disabled={passwordBusy}>
                  {t('setPasswordBtn')}
                </button>
                {passwordNote && <span className="muted">{passwordNote}</span>}
              </div>
            </form>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setLanguage')}</h2>
                <div className="card-sub">{t('setLanguageSub')}</div>
              </div>
            </div>
            <div className="field mt-12">
              <span>{t('setUiLanguage')}</span>
              <div className="seg" role="group" aria-label={t('setUiLanguage')}>
                {LANGS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`seg-btn${lang === item.code ? ' active' : ''}`}
                    onClick={() => void changeUiLanguage(item.code)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field mt-12">
              <span>{t('setContentLanguage')}</span>
              <div className="seg" role="group" aria-label={t('setContentLanguage')}>
                {LANGS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`seg-btn${user.content_language === item.code ? ' active' : ''}`}
                    onClick={() => void patchPreferences({ content_language: item.code })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="thinking mt-12">{t('setLanguageNote')}</p>
          </section>
        </div>

        <div className="stack">
          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setAppearance')}</h2>
                <div className="card-sub">{t('setAppearanceSub')}</div>
              </div>
            </div>
            <div className="theme-cards mt-12">
              <button type="button" className={`theme-card${theme === 'light' ? ' active' : ''}`} onClick={() => setTheme('light')}>
                <span className="theme-preview light">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="theme-name">
                  <Icon name="sun" size={17} /> {t('setLight')}
                </span>
              </button>
              <button type="button" className={`theme-card${theme === 'dark' ? ' active' : ''}`} onClick={() => setTheme('dark')}>
                <span className="theme-preview dark">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="theme-name">
                  <Icon name="moon" size={17} /> {t('setDark')}
                </span>
              </button>
            </div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setPrivacy')}</h2>
                <div className="card-sub">{t('setPrivacySub')}</div>
              </div>
            </div>

            <label className="form-row mt-12" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={user.consent_aggregate}
                onChange={(e) => void patchPreferences({ consent_aggregate: e.target.checked })}
              />
              <span>{t('setConsent')}</span>
            </label>
            <p className="thinking mt-12">{t('setConsentNote')}</p>

            <div className="mt-16">
              <button type="button" className="btn soft" onClick={() => void exportData()}>
                <Icon name="download" size={16} />
                {t('setExportBtn')}
              </button>
              <p className="thinking mt-12">{t('setExportNote')}</p>
            </div>

            <div className="mt-16">
              <div className="card-title" style={{ fontSize: 15 }}>
                {t('setDanger')}
              </div>
              <div className="card-sub">{t('setDeleteNote')}</div>
              <form className="form mt-12" onSubmit={deleteAccount}>
                <label className="field">
                  <span>{t('setDeletePassword')}</span>
                  <input
                    className="input"
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </label>
                {deleteError && <ErrorBox>{deleteError}</ErrorBox>}
                <div>
                  <button type="submit" className="btn soft" style={{ color: 'var(--red)' }} disabled={deleteBusy}>
                    <Icon name="trash" size={16} />
                    {t('setDeleteBtn')}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setCommunity')}</h2>
                <div className="card-sub">{t('setCommunitySub')}</div>
              </div>
            </div>
            {communityUrl ? (
              <a className="btn soft mt-12" href={communityUrl} target="_blank" rel="noreferrer noopener">
                <Icon name="link" size={16} />
                {t('setCommunityOpen')}
              </a>
            ) : (
              <p className="thinking mt-12">{t('setCommunityEmpty')}</p>
            )}
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setIntegrations')}</h2>
                <div className="card-sub">{t('setIntegrationsSub')}</div>
              </div>
            </div>
            <p className="thinking mt-12">{t('setIntegrationsText')}</p>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setNotifications')}</h2>
                <div className="card-sub">{t('setNotificationsSub')}</div>
              </div>
            </div>
            <p className="thinking mt-12">{t('setNotificationsText')}</p>
          </section>

          <section className="card pad">
            <div className="card-head">
              <div>
                <h2 className="card-title">{t('setSessionSub')}</h2>
              </div>
            </div>
            <button
              type="button"
              className="btn soft mt-12"
              onClick={() => {
                void logout().then(() => navigate('/auth', { replace: true }))
              }}
            >
              <Icon name="logout" size={16} />
              {t('signOut')}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
