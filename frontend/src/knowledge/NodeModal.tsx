import { useState, type FormEvent } from 'react'
import { ModalPortal, ErrorBox, Icon } from '../ui'
import { useI18n } from '../i18n'

export interface ModalState {
  title: string
  withDescription: boolean
  initialTitle: string
  initialDescription: string
  submit: (title: string, description: string) => Promise<void>
}


export function NodeModal({
  state,
  error,
  busy,
  onClose,
  onSubmit,
}: {
  state: ModalState
  error: string
  busy: boolean
  onClose: () => void
  onSubmit: (title: string, description: string) => void
}) {
  const { t } = useI18n()
  const [title, setTitle] = useState(state.initialTitle)
  const [description, setDescription] = useState(state.initialDescription)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onSubmit(title.trim(), description.trim())
  }

  return (
    <ModalPortal>
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={state.title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{state.title}</div>
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>{t('name')}</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </label>
          {state.withDescription && (
            <label className="field">
              <span>{t('description')}</span>
              <textarea className="input textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>
              <Icon name="check" size={16} />
              {t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}

