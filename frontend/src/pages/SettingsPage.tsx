import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, downloadJson } from '../api'
import { useAuth } from '../auth'
import { LANGS, useI18n } from '../i18n'
import { MOTION_KEY, applyReduceMotion, initialReduceMotion } from '../motion'
import { ErrorBox, Icon, PageHead, apiErrorText } from '../ui'
import type { Lang, Theme, User } from '../types'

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

  const [verifyNote, setVerifyNote] = useState('')
  const [verifyError, setVerifyError] = useState('')
  const [verifyBusy, setVerifyBusy] = useState(false)

  const [dataError, setDataError] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [communityUrl, setCommunityUrl] = useState('')
  const [fontScale, setFontScale] = useState<number>(() => {
    const saved = localStorage.getItem('astra_font_scale')
    const n = saved ? Number(saved) : 0.9
    return Number.isFinite(n) ? n : 0.9
  })

  const [reduceMotion, setReduceMotion] = useState<boolean>(() => initialReduceMotion())

  useEffect(() => {
    applyReduceMotion(reduceMotion)
    localStorage.setItem(MOTION_KEY, reduceMotion ? '1' : '0')
  }, [reduceMotion])

  useEffect(() => {
    api<{ community_url: string }>('/health')
      .then((res) => setCommunityUrl(res.community_url || ''))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (user) setName(user.name)
  }, [user])

  useEffect(() => {
    document.documentElement.style.fontSize = `${16 * fontScale}px`
    document.documentElement.style.setProperty('--num-scale', String(fontScale))
    localStorage.setItem('astra_font_scale', String(fontScale))
  }, [fontScale])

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

  const sendVerify = async () => {
    setVerifyError('')
    setVerifyNote('')
    setVerifyBusy(true)
    try {
      await api('/auth/verify-email/request', { method: 'POST' })
      setVerifyNote(t('setVerifySent'))
    } catch (err) {
      setVerifyError(apiErrorText(err, t as never))
    } finally {
      setVerifyBusy(false)
    }
  }

  const changeUiLanguage = async (code: Lang) => {
    setLang(code)
    await patchPreferences({ ui_language: code, content_language: code })
  }

  const exportData = async () => {
    setDataError('')
    try {
      const data = await api<unknown>('/me/export')
      downloadJson('astra-data.json', data)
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

  const THEMES: {
    id: Theme
    label: string
    icon: string
    bg: string
    line: string
    accent: string
    accentSoft: string
    ring: string
  }[] = [
    { id: 'light', label: t('setLight'), icon: 'sun', bg: '#f4f5f1', line: 'rgba(0,0,0,0.22)', accent: '#b4ec65', accentSoft: 'rgba(180,236,101,0.35)', ring: 'border-black/10' },
    { id: 'dark', label: t('setDark'), icon: 'moon', bg: '#0c1118', line: 'rgba(255,255,255,0.25)', accent: '#c6f36b', accentSoft: 'rgba(198,243,107,0.3)', ring: 'border-white/10' },
    { id: 'ocean', label: t('setOcean'), icon: 'moon', bg: '#0e1c2e', line: 'rgba(190,225,255,0.3)', accent: '#6cc6ff', accentSoft: 'rgba(108,198,255,0.3)', ring: 'border-white/10' },
    { id: 'sunset', label: t('setSunset'), icon: 'sun', bg: '#fffdf9', line: 'rgba(60,30,10,0.25)', accent: '#ff9a4d', accentSoft: 'rgba(255,154,77,0.35)', ring: 'border-black/10' },
    { id: 'indigo', label: t('setIndigo'), icon: 'moon', bg: '#10121b', line: 'rgba(255,255,255,0.25)', accent: '#929dff', accentSoft: 'rgba(146,157,255,0.3)', ring: 'border-white/10' },
    { id: 'indigoLight', label: t('setIndigoLight'), icon: 'sun', bg: '#f4f5fb', line: 'rgba(24,28,70,0.25)', accent: '#4a55d4', accentSoft: 'rgba(74,85,212,0.3)', ring: 'border-black/10' },
  ]

  const card = (title: string, sub: string | null, body: React.ReactNode) => (
    <section className="card p-5">
      <div className="card-head">
        <div>
          <h2 className="card-title">{title}</h2>
          {sub && <div className="card-sub">{sub}</div>}
        </div>
      </div>
      {body}
    </section>
  )

  return (
    <div className="page">
      <PageHead eyebrow={t('setEyebrow')} title={t('setTitle')} sub={t('setSub')} />

      {dataError && <ErrorBox>{dataError}</ErrorBox>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {card(
            t('setAccount'),
            t('setAccountSub'),
            <form className="form mt-4" onSubmit={saveProfile}>
              <label className="field">
                <span>{t('setName')}</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
              </label>
              <label className="field">
                <span>{t('setEmail')}</span>
                <input className="input" value={user.email} disabled />
              </label>
              {user.email_verified ? (
                <div className="text-[12.5px] text-muted">{t('setEmailVerified')}</div>
              ) : (
                <div className="rounded-xl border border-border bg-panel-2 p-3 text-[13px]">
                  <div className="font-semibold">{t('setEmailNotVerified')}</div>
                  <div className="mt-1 text-muted">{t('setEmailNotVerifiedSub')}</div>
                  {verifyNote && (
                    <div role="status" className="mt-2 text-accent-text">
                      {verifyNote}
                    </div>
                  )}
                  {verifyError && <div className="mt-2 text-red">{verifyError}</div>}
                  <button type="button" className="btn btn-soft btn-sm mt-2" onClick={() => void sendVerify()} disabled={verifyBusy}>
                    {verifyBusy ? '…' : t('setVerifySend')}
                  </button>
                </div>
              )}
              {profileError && <ErrorBox>{profileError}</ErrorBox>}
              <div>
                <button type="submit" className="btn btn-primary" disabled={profileBusy}>
                  {profileNote ? t('setSaved') : t('setSave')}
                  {profileNote && <Icon name="check" size={17} />}
                </button>
              </div>
            </form>,
          )}

          {card(
            t('setPasswordSub'),
            null,
            <form className="form mt-4" onSubmit={changePassword}>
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
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className="btn btn-primary" disabled={passwordBusy}>
                  {t('setPasswordBtn')}
                </button>
                {passwordNote && <span className="text-[13px] text-muted">{passwordNote}</span>}
              </div>
            </form>,
          )}

          {card(
            t('setLanguage'),
            t('setLanguageSub'),
            <>
              <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label={t('setUiLanguage')}>
                {LANGS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${
                      lang === item.code
                        ? 'border-accent-text bg-accent-soft text-text'
                        : 'border-border bg-panel-2 text-text-2 hover:border-border-strong hover:text-text'
                    }`}
                    aria-pressed={lang === item.code}
                    onClick={() => void changeUiLanguage(item.code)}
                  >
                    <span>{item.label}</span>
                    {lang === item.code && <Icon name="check" size={15} className="shrink-0 text-accent-text" />}
                  </button>
                ))}
              </div>
              <p className="thinking mt-3">{t('setLanguageNote')}</p>
            </>,
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {card(
            t('setAppearance'),
            t('setAppearanceSub'),
            <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" role="group" aria-label={t('setThemeGroup')}>
              {THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition ${
                    theme === item.id ? 'border-accent-text bg-accent-soft' : 'border-border bg-panel-2 hover:border-border-strong'
                  }`}
                  aria-pressed={theme === item.id}
                  onClick={() => setTheme(item.id)}
                >
                  <span
                    className={`relative flex h-16 flex-col justify-end gap-1 rounded-lg border p-2.5 ${item.ring}`}
                    style={{ background: item.bg }}
                  >
                    <i className="block h-1.5 w-3/5 rounded-full" style={{ background: item.line }} />
                    <i className="block h-1.5 w-4/5 rounded-full" style={{ background: item.line, opacity: 0.6 }} />
                    <i className="block h-1.5 w-2/5 rounded-full" style={{ background: item.accent }} />
                    <b
                      className="absolute top-2 right-2 size-3 rounded-full"
                      style={{ background: item.accent, boxShadow: `0 0 0 3px ${item.accentSoft}` }}
                    />
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <Icon name={item.icon} size={17} /> {item.label}
                    {theme === item.id && <Icon name="check" size={14} className="ml-auto shrink-0 text-accent-text" />}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold">{t('setFontSize')}</span>
                <span className="text-xs text-muted">{Math.round(fontScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={fontScale}
                onChange={(e) => setFontScale(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent)]"
                aria-label={t('setFontSize')}
              />
              <p className="thinking mt-2">{t('setFontSizeNote')}</p>
            </div>
            <div className="mt-5 border-t border-border pt-4">
              <button
                type="button"
                role="switch"
                aria-checked={reduceMotion}
                className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
                onClick={() => setReduceMotion((v) => !v)}
              >
                <span>
                  <span className="block text-[13px] font-semibold">{t('setMotion')}</span>
                  <span className="mt-0.5 block text-[12px] text-muted">{t('setMotionHint')}</span>
                </span>
                <span
                  className={`relative h-6 w-11 shrink-0 rounded-full border ${
                    reduceMotion ? 'border-accent-text bg-accent' : 'border-border bg-panel-3'
                  }`}
                >
                  <span
                    className={`absolute top-1/2 size-4 -translate-y-1/2 rounded-full ${
                      reduceMotion ? 'left-[calc(100%-1.15rem)] bg-accent-ink' : 'left-1 bg-muted'
                    }`}
                  />
                </span>
              </button>
              <p className="thinking mt-2">{t('setMotionNote')}</p>
            </div>
            </>,
          )}

          {card(
            t('setPrivacy'),
            t('setPrivacySub'),
            <>
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13.5px] text-text-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--accent)]"
                  checked={user.consent_aggregate}
                  onChange={(e) => void patchPreferences({ consent_aggregate: e.target.checked })}
                />
                <span>{t('setConsent')}</span>
              </label>
              <p className="thinking mt-3">{t('setConsentNote')}</p>

              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-soft" onClick={() => navigate('/privacy')}>
                  <Icon name="link" size={16} />
                  {t('setPrivacyPage')}
                </button>
                <button type="button" className="btn btn-soft" onClick={() => navigate('/feedback')}>
                  <Icon name="mail" size={16} />
                  {t('setFeedback')}
                </button>
              </div>

              <div className="mt-4">
                <button type="button" className="btn btn-soft" onClick={() => void exportData()}>
                  <Icon name="download" size={16} />
                  {t('setExportBtn')}
                </button>
                <p className="thinking mt-3">{t('setExportNote')}</p>
              </div>

              <div className="mt-4">
                <div className="font-display text-[15px] font-bold">{t('setDanger')}</div>
                <div className="card-sub">{t('setDeleteNote')}</div>
                <form className="form mt-3" onSubmit={deleteAccount}>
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
                    <button type="submit" className="btn btn-soft text-red hover:border-red/40" disabled={deleteBusy}>
                      <Icon name="trash" size={16} />
                      {t('setDeleteBtn')}
                    </button>
                  </div>
                </form>
              </div>
            </>,
          )}

          {card(
            t('setCommunity'),
            t('setCommunitySub'),
            <>
              {communityUrl ? (
                <a className="btn btn-soft mt-4" href={communityUrl} target="_blank" rel="noreferrer noopener">
                  <Icon name="link" size={16} />
                  {t('setCommunityOpen')}
                </a>
              ) : (
                <p className="thinking mt-3">{t('setCommunityEmpty')}</p>
              )}
              <p className="mt-3 text-sm text-text-2">
                {t('creatorQuestions')}:{' '}
                <a
                  className="text-link"
                  href="https://t.me/mid_zu"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  @mid_zu
                </a>
              </p>
            </>,
          )}

          {card(
            t('setIntegrations'),
            t('setIntegrationsSub'),
            <>
              <p className="mt-3 text-sm leading-relaxed text-text-2">{t('setIntegrationsText')}</p>
              <button type="button" className="btn btn-soft mt-3" onClick={() => navigate('/integrations')}>
                <Icon name="link" size={16} />
                {t('setIntegrationsOpen')}
              </button>
            </>,
          )}

          {card(t('setNotifications'), t('setNotificationsSub'), <p className="thinking mt-3">{t('setNotificationsText')}</p>)}

          {card(
            t('setSessionSub'),
            null,
            <button
              type="button"
              className="btn btn-soft mt-4"
              onClick={() => {
                void logout().then(() => navigate('/auth', { replace: true }))
              }}
            >
              <Icon name="logout" size={16} />
              {t('signOut')}
            </button>,
          )}
        </div>
      </div>
    </div>
  )
}
