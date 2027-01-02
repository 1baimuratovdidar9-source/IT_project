import type { EditState, TFunction } from './types'

export function TheoryEditor({
  edit,
  busy,
  t,
  onChange,
  onSave,
  onCancel,
}: {
  edit: EditState
  busy: boolean
  t: TFunction
  onChange: (next: EditState) => void
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <section className="card p-5">
      <h2 className="card-title">{edit.id === null ? t('theoryAdd') : t('theoryEdit')}</h2>
      <div className="form mt-4">
        <label className="field">
          <span>{t('theoryCardTitle')}</span>
          <input
            className="input"
            value={edit.title}
            maxLength={200}
            onChange={(e) => onChange({ ...edit, title: e.target.value })}
          />
        </label>
        <label className="field">
          <span>{t('theoryCardBody')}</span>
          <textarea
            className="input textarea min-h-36"
            rows={6}
            value={edit.body}
            onChange={(e) => onChange({ ...edit, body: e.target.value })}
          />
        </label>
        <label className="field">
          <span>{t('theoryCardFormulas')}</span>
          <textarea
            className="input textarea min-h-24"
            rows={3}
            value={edit.formulas}
            onChange={(e) => onChange({ ...edit, formulas: e.target.value })}
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={onSave} disabled={busy}>
          {t('save')}
        </button>
        <button type="button" className="btn btn-soft" onClick={onCancel} disabled={busy}>
          {t('cancel')}
        </button>
      </div>
    </section>
  )
}
