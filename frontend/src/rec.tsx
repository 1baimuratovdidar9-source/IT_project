import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from './i18n'
import { ACTION_ICONS, Icon, fmtDecimal, fmtPercent, statusLabel } from './ui'
import type { Recommendation } from './types'

interface Props {
  rec: Recommendation
  onSkip?: (rec: Recommendation) => Promise<void> | void
  onAccept?: (rec: Recommendation) => void
  showSkip?: boolean
}

export default function RecommendationCard({ rec, onSkip, onAccept, showSkip = true }: Props) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const technical = rec.explanation.technical
  const factors = technical.factors

  const start = () => {
    onAccept?.(rec)
    navigate(`/learn?skill=${rec.skill_id}`)
  }

  const skip = async () => {
    if (!onSkip) return
    setBusy(true)
    try {
      await onSkip(rec)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2.5 text-text">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
          <Icon name={ACTION_ICONS[rec.action]} size={20} />
        </span>
        <span className="font-display text-[15.5px] font-bold">{rec.skill_title}</span>
        <span className="chip chip-sm">
          <Icon name={ACTION_ICONS[rec.action]} size={13} />
          {t(`action_${rec.action}` as never)}
        </span>
        <span className="badge" data-status={rec.state.status}>
          <span className="badge-dot" style={{ background: statusColor(rec.state.status) }} />
          {statusLabel(rec.state.status, t as never)}
        </span>
        <span className="rec-meta">
          {rec.topic_title} · {t('questionsN', { n: rec.question_count })}
        </span>
      </div>

      <div className="text-sm leading-relaxed text-text-2">{rec.explanation.short}</div>

      {open && (
        <div className="why-panel">
          <ul className="flex list-disc flex-col gap-1 pl-4 text-[13px]">
            {rec.explanation.detailed.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <div className="font-mono text-xs text-muted">{t('techFormula', { formula: technical.formula })}</div>
          <div className="font-mono text-xs text-muted">{t('techScore', { score: technical.score })}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="why-factor">
              <span>{t('estimateLabel')}</span>
              <b>{fmtPercent(rec.state.mastery)}</b>
            </div>
            <div className="why-factor">
              <span>{t('dataLabel')}</span>
              <b>{t(`suff_${rec.state.sufficiency}` as never)}</b>
            </div>
            <div className="why-factor">
              <span>{t('kmEvidence')}</span>
              <b>{fmtDecimal(rec.state.evidence_mass)}</b>
            </div>
            <div className="why-factor">
              <span>{t('uncertaintyLabel')}</span>
              <b>{fmtDecimal(rec.state.uncertainty)}</b>
            </div>
            <div className="why-factor">
              <span>{t('attemptsN', { n: rec.state.attempts_count })}</span>
              <b>
                {rec.state.correct_count} / {rec.state.attempts_count}
              </b>
            </div>
            <div className="why-factor">
              <span>{t('action_review')}</span>
              <b>{rec.review_due ? t('yes') : t('no')}</b>
            </div>
          </div>
          <div className="thinking">{t('kmModel', { model: technical.model_version })}</div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={start}>
          <Icon name="play" size={15} />
          {t('accept')}
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Icon name="info" size={15} />
          {open ? t('hideWhy') : t('why')}
        </button>
        {showSkip && onSkip && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void skip()} disabled={busy}>
            {t('skip')}
          </button>
        )}
        {typeof factors.mastery_deficit === 'number' && (
          <span className="rec-meta ml-auto">
            {t('estimateLabel')}: {fmtPercent(rec.state.mastery)}
          </span>
        )}
      </div>
    </div>
  )
}

function statusColor(status: Recommendation['state']['status']): string {
  switch (status) {
    case 'ESTABLISHED':
      return 'var(--green)'
    case 'DEVELOPING':
      return 'var(--blue)'
    case 'PROVISIONAL':
      return 'var(--amber)'
    case 'REQUIRES_REASSESSMENT':
      return 'var(--orange)'
    default:
      return 'var(--muted)'
  }
}
