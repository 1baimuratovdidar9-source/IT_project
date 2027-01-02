/* eslint-disable @typescript-eslint/no-explicit-any */
import { ModalPortal } from '../ui'
import { Icon } from '../ui'
import type { GraphState } from '../graph/model'

type Props = {
  t: (key: any, params?: any) => string
  saveName: string
  setSaveName: (v: string) => void
  state: GraphState
  confirmSave: () => void
  onClose: () => void
}

export function GraphSaveModal({ t, saveName, setSaveName, state, confirmSave, onClose }: Props) {
  return (
    <ModalPortal>
      <div className="modal-backdrop" role="presentation" onClick={onClose}>
        <div className="modal" role="dialog" aria-modal="true" aria-label={t('graphSaveTitle')} onClick={(event) => event.stopPropagation()}>
          <div className="modal-title">{t('graphSaveTitle')}</div>
          <div className="form">
            <label className="field">
              <span>{t('graphSaveName')}</span>
              <input
                className="input"
                value={saveName}
                onChange={(event) => setSaveName(event.target.value)}
                autoFocus
                onKeyDown={(event) => {
                  if (event.key === 'Enter') confirmSave()
                }}
              />
            </label>
            {(state.skillTitle || state.topicTitle) && (
              <div className="text-[12px] text-muted">
                {`${t('graphSavedAssoc')}: ${[state.topicTitle, state.skillTitle].filter(Boolean).join(' · ')}`}
              </div>
            )}
            <div className="text-[12px] text-muted">{t('graphSavedLocalNote')}</div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                {t('cancel')}
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmSave}>
                <Icon name="check" size={16} />
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
