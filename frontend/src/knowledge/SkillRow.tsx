/* eslint-disable @typescript-eslint/no-explicit-any */
import { Icon, STATUS_COLORS, statusLabel, fmtPercent } from '../ui'
import type { TreeSkill } from '../types'

type Props = {
  skill: TreeSkill
  editable: boolean
  t: (key: any, params?: any) => string
  openSkill: (id: number) => void
  askRename: (kind: any, id: number, title: string, description?: string) => void
  askDelete: (kind: any, id: number, title: string) => void | Promise<void>
}

export function SkillRow({ skill, editable, t, openSkill, askRename, askDelete }: Props) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-panel-2 px-4 py-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{skill.title}</div>
        <div className="mt-0.5 text-xs text-muted">
          {t('kmVerifiedQ', { n: skill.verified_questions })}
          {editable ? ` · ${t('kmMineQ', { n: skill.own_questions })}` : ''} ·{' '}
          {t('kmSolvedN', { n: skill.state.attempts_count })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge">
          <span className="badge-dot" style={{ background: STATUS_COLORS[skill.state.status] }} />
          {statusLabel(skill.state.status, t as never)}
        </span>
        {skill.state.mastery !== null && <span className="chip chip-sm">{fmtPercent(skill.state.mastery)}</span>}
        {skill.is_blind_spot && <span className="chip chip-sm">{t('blindMapMark')}</span>}
        <button type="button" className="btn btn-sm btn-soft" onClick={() => openSkill(skill.id)}>
          {t('kmDetails')}
        </button>
        {editable && (
          <>
            <button type="button" className="icon-btn" onClick={() => askRename('skill', skill.id, skill.title)} aria-label={t('kmRename')} title={t('kmRename')}>
              <Icon name="edit" size={15} />
            </button>
            <button type="button" className="icon-btn" onClick={() => void askDelete('skill', skill.id, skill.title)} aria-label={t('kmDelete')} title={t('kmDelete')}>
              <Icon name="trash" size={15} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
