import { useState } from 'react'
import { api } from './api'
import { useI18n } from './i18n'
import { ERROR_TYPE_CODES } from './types'
import { ErrorBox, Icon, apiErrorText } from './ui'

interface Props {
  attemptId: number
  suggested?: string | null
}

/** Short optional question after a wrong answer: "What went wrong?". */
export default function ErrorReason({ attemptId, suggested }: Props) {
  const { t } = useI18n()
  const [choice, setChoice] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [skipped, setSkipped] = useState(false)
  const [error, setError] = useState('')

  if (skipped) return null

  const save = async (code: string) => {
    if (busy) return
    if (code === 'other' && !note.trim()) return
    setBusy(true)
    setError('')
    try {
      await api(`/attempts/${attemptId}/reason`, {
        method: 'POST',
        body: { error_type: code, note: code === 'other' ? note.trim() : '' },
      })
      setSaved(true)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-border bg-panel-2 p-4">
      <div className="text-sm font-semibold">{t('errorReasonTitle')}</div>
      <div className="mt-1 text-xs text-muted">{t('errorReasonSub')}</div>
      {saved ? (
        <div className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-green">
          <Icon name="check" size={16} />
          {t('errorReasonSaved')}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {ERROR_TYPE_CODES.map((code) => {
              const active = choice === code
              return (
                <button
                  key={code}
                  type="button"
                  className="chip chip-sm cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent)' : undefined,
                    color: active ? 'var(--accent-text)' : undefined,
                  }}
                  disabled={busy}
                  onClick={() => {
                    setChoice(code)
                    if (code !== 'other') void save(code)
                  }}
                >
                  {t(`errorType_${code}` as never)}
                  {suggested === code && <span className="text-muted"> · {t('errorReasonSuggested')}</span>}
                </button>
              )
            })}
          </div>
          {choice === 'other' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input min-w-0 flex-1"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('errorReasonNotePlaceholder')}
                aria-label={t('errorReasonNotePlaceholder')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void save('other')
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || !note.trim()}
                onClick={() => void save('other')}
              >
                {t('errorReasonSend')}
              </button>
            </div>
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSkipped(true)}>
              {t('errorReasonSkip')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
