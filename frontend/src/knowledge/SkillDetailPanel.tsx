/* eslint-disable @typescript-eslint/no-explicit-any */
import { useNavigate } from 'react-router-dom'
import { apiDownload } from '../api'
import { Icon, STATUS_COLORS, statusLabel, fmtPercent, fmtDecimal, fmtDate, apiErrorText, Loader } from '../ui'
import type { SkillDetail, LibraryFileItem } from '../types'

type Props = {
  detail: SkillDetail | null
  detailLoading: boolean
  closeDetail: () => void
  t: (key: any, params?: any) => string
  locale: string
  skillFiles: LibraryFileItem[]
  setError: (msg: string) => void
  openSkill: (id: number) => void
}

export function SkillDetailPanel({ detail, detailLoading, closeDetail, t, locale, skillFiles, setError, openSkill }: Props) {
  const navigate = useNavigate()
  const actions = 'flex shrink-0 flex-wrap items-center gap-1.5 max-[900px]:min-w-0 max-[900px]:shrink'
  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <span className="text-[11px] font-bold tracking-[0.1em] text-accent-text uppercase">{t('kmDetails')}</span>
        <button type="button" className="icon-btn max-[900px]:size-[44px]" onClick={closeDetail} aria-label={t('kmClose')}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {detailLoading && <Loader />}
        {!detailLoading && detail && (
          <div className="flex flex-col gap-4">
            <div className="card-head">
              <div className="min-w-0">
                <nav className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-accent-text uppercase" aria-label={t('kmTitle')}>
                  <span>{detail.path.subject.title}</span>
                  <Icon name="chevronRight" size={12} className="text-muted" />
                  <span>{detail.path.topic.title}</span>
                  <Icon name="chevronRight" size={12} className="text-muted" />
                  <span>{detail.path.concept.title}</span>
                  <Icon name="chevronRight" size={12} className="text-muted" />
                  <span>{detail.path.skill_group.title}</span>
                </nav>
                <h2 className="card-title">{detail.skill.title}</h2>
                <div className="card-sub">{detail.skill.description || detail.path.skill_group.title}</div>
              </div>
              <div className={actions}>
                {detail.verified_questions > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm max-[900px]:min-h-[44px]"
                    onClick={() => navigate(`/learn?skill=${detail.skill.id}`)}
                  >
                    <Icon name="play" size={14} />
                    {t('practice')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-soft btn-sm max-[900px]:min-h-[44px]"
                  onClick={() => navigate(`/learn?theory=${detail.path.topic.id}&theorySkill=${detail.skill.id}`)}
                >
                  <Icon name="book" size={14} />
                  {t('kmTheory')}
                </button>
                {detail.own_questions > 0 && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm max-[900px]:min-h-[44px]"
                    onClick={() => navigate(`/learn?skill=${detail.skill.id}&source=mine`)}
                  >
                    {t('practiceMine')}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
                <span className="text-xs font-medium text-muted">{t('kmEstimate')}</span>
                <span className="font-display text-[calc(var(--num-scale)*24px)] leading-none font-extrabold">{fmtPercent(detail.state.mastery)}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <span className="type-dot" style={{ background: STATUS_COLORS[detail.state.status] }} />
                  {statusLabel(detail.state.status, t as never)}
                </span>
              </div>
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
                <span className="text-xs font-medium text-muted">{t('kmObserved')}</span>
                <span className="font-display text-[calc(var(--num-scale)*24px)] leading-none font-extrabold">
                  {detail.state.correct_count} / {detail.state.attempts_count}
                </span>
                <span className="text-xs text-muted">{t('attemptsN', { n: detail.state.attempts_count })}</span>
              </div>
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
                <span className="text-xs font-medium text-muted">{t('kmEvidence')}</span>
                <span className="font-display text-[calc(var(--num-scale)*24px)] leading-none font-extrabold">{fmtDecimal(detail.state.evidence_mass)}</span>
                <span className="text-xs text-muted">{t(`suff_${detail.state.sufficiency}` as never)}</span>
              </div>
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-panel-2 p-4">
                <span className="text-xs font-medium text-muted">{t('kmUncertainty')}</span>
                <span className="font-display text-[calc(var(--num-scale)*24px)] leading-none font-extrabold">{fmtDecimal(detail.state.uncertainty)}</span>
                <span className="text-xs text-muted">{t('kmModel', { model: detail.state.model_version })}</span>
              </div>
            </div>

            <details>
              <summary className="cursor-pointer text-[12.5px] font-semibold text-muted hover:text-text max-[900px]:py-2">
                {t('kmHowTitle')}
              </summary>
              <p className="thinking mt-2">{t('kmHowText')}</p>
            </details>

            <div className="why-panel">
              <b>{t('kmReview')}</b>
              {detail.review ? (
                detail.review.is_due ? (
                  <div>
                    {t('kmReviewDue', { n: detail.review.overdue_days })} · {t('kmOverdueN', { n: detail.review.overdue_days })}
                  </div>
                ) : (
                  <div>{t('kmReviewAt', { date: fmtDate(detail.review.due_at, locale) })}</div>
                )
              ) : (
                <div>{t('kmNoReview')}</div>
              )}
              <div className="thinking">
                {t('kmVerifiedQ', { n: detail.verified_questions })} · {t('kmMineQ', { n: detail.own_questions })}
              </div>
            </div>

            <div>
              {detail.prerequisites.length === 0 ? (
                <>
                  <div className="rec-meta">{t('kmPrereq')}</div>
                  <div className="thinking mt-3">{t('kmNoPrereq')}</div>
                </>
              ) : (
                <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="rec-meta">{t('kmPrereq')}</div>
                    {detail.prerequisites.map((rel) => (
                      <button
                        key={`${rel.skill_id}-${rel.type}`}
                        type="button"
                        className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-xl border border-border bg-panel-2 px-3 py-2 text-left text-[13px] font-semibold text-text-2 transition hover:border-accent-text hover:text-text"
                        onClick={() => openSkill(rel.skill_id)}
                      >
                        <Icon name="link" size={14} />
                        {rel.title}
                      </button>
                    ))}
                  </div>
                  <div className="hidden shrink-0 flex-col items-center gap-1 text-muted sm:flex" aria-hidden="true">
                    <span className="h-px w-10 bg-border-strong" />
                    <Icon name="arrowRight" size={16} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="rec-meta">{t('kmRelMap')}</div>
                    <div className="self-start rounded-xl border border-accent-text bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent-text">
                      {detail.skill.title}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="rec-meta">{t('kmUnlocks')}</div>
              {detail.unlocks.length === 0 ? (
                <div className="thinking mt-3">{t('kmNoUnlocks')}</div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {detail.unlocks.map((rel) => (
                    <button
                      key={`${rel.skill_id}-${rel.type}`}
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-panel-2 px-3 py-2 text-left text-[13px] font-semibold text-text-2 transition hover:border-accent-text hover:text-text"
                      onClick={() => openSkill(rel.skill_id)}
                    >
                      <Icon name="arrowRight" size={14} />
                      {rel.title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="rec-meta">{t('libFilesTitle')}</div>
              {skillFiles.length === 0 ? (
                <div className="thinking mt-3">{t('libNoFiles')}</div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {skillFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-panel-2 px-3 py-2 text-left text-[13px] font-semibold text-text-2 transition hover:border-accent-text hover:text-text"
                      onClick={() => void apiDownload(`/library/files/${file.id}/download`, file.name).catch((err) => setError(apiErrorText(err, t as never)))}
                    >
                      <Icon name="download" size={14} />
                      {file.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {detail.questions.length > 0 && (
              <div>
                <div className="rec-meta">{t('kmQuestionsTitle')}</div>
                <div className="mt-2 flex flex-col gap-2">
                  {detail.questions.map((question) => (
                    <div className="why-factor" key={question.id}>
                      <span className="flex-1 text-left">{question.prompt}</span>
                      <b className="shrink-0">
                        {t('difficultyN', { n: question.difficulty })} ·{' '}
                        {question.status === 'verified' ? t('verifiedBadge') : t('mineBadge')}
                      </b>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>  )
}
