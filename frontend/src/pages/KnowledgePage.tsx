import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, apiDownload } from '../api'
import { useI18n } from '../i18n'
import {
  ErrorBox,
  Icon,
  Loader,
  ModalPortal,
  PageHead,
  Skeleton,
  STATUS_COLORS,
  topicIcon,
  StatusBar,
  apiErrorText,
  fmtDate,
  fmtDecimal,
  fmtPercent,
  statusLabel,
  useToast,
} from '../ui'
import KnowledgeGraph, { type KnowledgeRelationItem, type MapFilter } from '../KnowledgeGraph'
import type { LibraryFileItem, SkillDetail, Status, TreeResponse, TreeSkill, TreeSubject } from '../types'

function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 901px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 901px)')
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return wide
}

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

type NodeKind = 'subject' | 'topic' | 'concept' | 'group' | 'skill'

const ENDPOINT: Record<NodeKind, string> = {
  subject: 'subjects',
  topic: 'topics',
  concept: 'concepts',
  group: 'skill-groups',
  skill: 'skills',
}

interface ModalState {
  title: string
  withDescription: boolean
  initialTitle: string
  initialDescription: string
  submit: (title: string, description: string) => Promise<void>
}

function NodeModal({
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

export default function KnowledgePage() {
  const { t, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()
  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [relations, setRelations] = useState<KnowledgeRelationItem[]>([])
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<SkillDetail | null>(null)
  const [skillFiles, setSkillFiles] = useState<LibraryFileItem[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [modalError, setModalError] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [recalcBusy, setRecalcBusy] = useState(false)
  const [openTopics, setOpenTopics] = useState<Set<number>>(() => new Set())
  const [tab, setTab] = useState<'map' | 'tree'>('map')
  const [filter, setFilter] = useState<MapFilter>('all')
  const [mapSearch, setMapSearch] = useState('')
  const [mapFull, setMapFull] = useState(false)
  const [mapHintOpen, setMapHintOpen] = useState(() => {
    try {
      return localStorage.getItem('astra_map_hint_v1') !== '1'
    } catch {
      return true
    }
  })
  const isWide = useIsWide()

  const dismissMapHint = () => {
    setMapHintOpen(false)
    try {
      localStorage.setItem('astra_map_hint_v1', '1')
    } catch {
      /* ignore */
    }
  }

  const loadDetail = useCallback(
    async (skillId: number) => {
      setDetailLoading(true)
      try {
        const [skillDetail, files] = await Promise.all([
          api<SkillDetail>(`/knowledge/skills/${skillId}`),
          api<{ files: LibraryFileItem[] }>(`/library/files?skill_id=${skillId}`),
        ])
        setDetail(skillDetail)
        setSkillFiles(files.files)
      } catch (err) {
        setError(apiErrorText(err, t as never))
      } finally {
        setDetailLoading(false)
      }
    },
    [t],
  )

  const reload = useCallback(async () => {
    try {
      const [data, rel] = await Promise.all([
        api<TreeResponse>('/knowledge/tree'),
        api<{ relations: KnowledgeRelationItem[] }>('/knowledge/relations'),
      ])
      setTree(data)
      setRelations(rel.relations)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [t])

  useEffect(() => {
    void reload()
  }, [reload])

  const openSkill = (skillId: number) => {
    setSelectedId(skillId)
    setDetail(null)
    setSkillFiles([])
    void loadDetail(skillId)
  }

  const summary = useMemo(() => {
    const counts: Record<Status, number> = {
      UNASSESSED: 0,
      PROVISIONAL: 0,
      DEVELOPING: 0,
      ESTABLISHED: 0,
      REQUIRES_REASSESSMENT: 0,
    }
    if (!tree) return counts
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        for (const concept of topic.concepts) {
          for (const group of concept.skill_groups) {
            for (const skill of group.skills) counts[skill.state.status] += 1
          }
        }
      }
    }
    return counts
  }, [tree])

  const totalSkills = Object.values(summary).reduce((s, n) => s + n, 0)

  const flatSkills = useMemo(
    () =>
      tree
        ? tree.subjects.flatMap((subject) =>
            subject.topics.flatMap((topic) =>
              topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills)),
            ),
          )
        : [],
    [tree],
  )
  const gapsCount = useMemo(() => flatSkills.filter((skill) => skill.is_blind_spot).length, [flatSkills])
  const checkedCount = totalSkills - summary.UNASSESSED
  const matchesFilter = useCallback(
    (skill: TreeSkill) =>
      filter === 'all' || (filter === 'gaps' ? !!skill.is_blind_spot : skill.state.status === filter),
    [filter],
  )
  const shownCount = filter === 'all' ? totalSkills : flatSkills.filter(matchesFilter).length
  const mapQuery = mapSearch.trim().toLowerCase()
  const mapMatches = useMemo(() => {
    const list: { id: number; title: string }[] = []
    if (!tree || !mapQuery) return list
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        const topicHit = topic.title.toLowerCase().includes(mapQuery)
        for (const concept of topic.concepts) {
          for (const group of concept.skill_groups) {
            for (const skill of group.skills) {
              if (!matchesFilter(skill)) continue
              if (!topicHit && !skill.title.toLowerCase().includes(mapQuery)) continue
              list.push({ id: skill.id, title: skill.title })
            }
          }
        }
      }
    }
    return list
  }, [tree, mapQuery, matchesFilter])

  const closeDetail = useCallback(() => {
    setSelectedId(null)
    setDetail(null)
  }, [])

  useEffect(() => {
    if (selectedId === null && !mapFull) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (selectedId !== null) closeDetail()
      else setMapFull(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, mapFull, closeDetail])

  const toggleTopic = (topicId: number) => {
    setOpenTopics((prev) => {
      const next = new Set(prev)
      if (next.has(topicId)) next.delete(topicId)
      else next.add(topicId)
      return next
    })
  }

  const topicStats = (topic: TreeSubject['topics'][number]) => {
    const skills = topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills))
    const solved = skills.reduce((sum, skill) => sum + skill.state.attempts_count, 0)
    const rated = skills.filter((skill) => skill.state.mastery !== null)
    const avg =
      rated.length > 0
        ? rated.reduce((sum, skill) => sum + (skill.state.mastery as number), 0) / rated.length
        : null
    return { solved, avg, count: skills.length }
  }

  const openModal = (state: ModalState) => {
    setModalError('')
    setModal(state)
  }

  const runModal = async (title: string, description: string) => {
    if (!modal) return
    setModalBusy(true)
    setModalError('')
    try {
      await modal.submit(title, description)
      setModal(null)
      toast(t('toastSaved'))
      await reload()
      if (selectedId) await loadDetail(selectedId)
    } catch (err) {
      setModalError(apiErrorText(err, t as never))
    } finally {
      setModalBusy(false)
    }
  }

  const askDelete = async (kind: NodeKind, id: number, title: string) => {
    if (!window.confirm(t('kmDeleteConfirm', { title }))) return
    setError('')
    try {
      await api(`/knowledge/${ENDPOINT[kind]}/${id}`, { method: 'DELETE' })
      if (selectedId === id) {
        setSelectedId(null)
        setDetail(null)
      }
      toast(t('toastDeleted'))
      await reload()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const askRename = (kind: NodeKind, id: number, title: string, description = '') =>
    openModal({
      title: t('kmRenameTitle'),
      withDescription: false,
      initialTitle: title,
      initialDescription: description,
      submit: async (nextTitle) => {
        await api(`/knowledge/${ENDPOINT[kind]}/${id}`, { method: 'PATCH', body: { title: nextTitle } })
      },
    })

  const addSubject = () =>
    openModal({
      title: t('kmAddSubject'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/subjects', { method: 'POST', body: { title, description, language: 'ru' } })
      },
    })

  const addTopic = (subject: TreeSubject) =>
    openModal({
      title: t('kmAddTopic'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/topics', { method: 'POST', body: { subject_id: subject.id, title, description } })
      },
    })

  const addConcept = (topicId: number) =>
    openModal({
      title: t('kmAddConcept'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/concepts', { method: 'POST', body: { topic_id: topicId, title, description } })
      },
    })

  const addGroup = (conceptId: number) =>
    openModal({
      title: t('kmAddGroup'),
      withDescription: false,
      initialTitle: '',
      initialDescription: '',
      submit: async (title) => {
        await api('/knowledge/skill-groups', { method: 'POST', body: { concept_id: conceptId, title } })
      },
    })

  const addSkill = (groupId: number) =>
    openModal({
      title: t('kmAddSkill'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/skills', { method: 'POST', body: { skill_group_id: groupId, title, description } })
      },
    })

  const recalc = async () => {
    setRecalcBusy(true)
    setError('')
    try {
      await api('/knowledge/recalculate', { method: 'POST' })
      toast(t('kmRecalcDone'))
      await reload()
      if (selectedId) await loadDetail(selectedId)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setRecalcBusy(false)
    }
  }

  if (!tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('kmEyebrow')} title={t('kmTitle')} />
        {error ? <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox> : (
          <div className="grid gap-4">
            <Skeleton lines={3} />
            <Skeleton lines={6} />
          </div>
        )}
      </div>
    )
  }

  const actions = 'flex shrink-0 flex-wrap items-center gap-1.5 max-[900px]:min-w-0 max-[900px]:shrink'

  const mapFilters: { key: MapFilter; label: string; count: number }[] = [
    { key: 'all', label: t('kmFilterAll'), count: totalSkills },
    { key: 'gaps', label: t('kmFilterGaps'), count: gapsCount },
    { key: 'UNASSESSED', label: statusLabel('UNASSESSED', t as never), count: summary.UNASSESSED },
    { key: 'REQUIRES_REASSESSMENT', label: statusLabel('REQUIRES_REASSESSMENT', t as never), count: summary.REQUIRES_REASSESSMENT },
    { key: 'ESTABLISHED', label: statusLabel('ESTABLISHED', t as never), count: summary.ESTABLISHED },
  ]
  const chipClass = (active: boolean) =>
    `chip chip-sm cursor-pointer transition max-[900px]:min-h-[40px] ${
      active ? 'border-accent-text bg-accent-soft text-accent-text' : 'hover:border-border-strong hover:text-text'
    }`

  const renderSkill = (skill: TreeSkill, editable: boolean) => (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-panel-2 px-4 py-3" key={skill.id}>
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

  const detailPanel = (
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
    </>
  )

  return (
    <div className="page">
      <PageHead eyebrow={t('kmEyebrow')} title={t('kmTitle')} sub={t('kmSub')} />

      {error && <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox>}

      <div
        className="flex w-full max-w-sm gap-1 rounded-xl border border-border bg-panel-2 p-1 max-[900px]:max-w-none"
        role="tablist"
        aria-label={t('kmTitle')}
      >
        {(['map', 'tree'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-semibold transition max-[900px]:min-h-[44px] ${
              tab === key ? 'bg-panel text-text shadow-sm' : 'text-muted hover:text-text'
            }`}
            onClick={() => setTab(key)}
          >
            <Icon name={key === 'map' ? 'knowledge' : 'book'} size={15} />
            {t(key === 'map' ? 'kmTabMap' : 'kmTabTree')}
          </button>
        ))}
      </div>

      {tab === 'map' && (
        <div
          className={`grid grid-cols-1 items-start gap-4 ${
            selectedId !== null && isWide ? 'min-[901px]:grid-cols-[minmax(0,1fr)_420px]' : ''
          }`}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-[15.5px] font-bold">{t('anStatuses')}</span>
                <span className="rec-meta">{t('anColSkills')}: {totalSkills}</span>
              </div>
              <div className="mt-3">
                <StatusBar
                  segments={STATUS_ORDER.map((status) => ({
                    key: status,
                    value: summary[status],
                    label: statusLabel(status, t as never),
                    color: STATUS_COLORS[status],
                  }))}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {STATUS_ORDER.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={chipClass(filter === status)}
                    aria-pressed={filter === status}
                    onClick={() => setFilter((prev) => (prev === status ? 'all' : status))}
                  >
                    <span className="type-dot" style={{ background: STATUS_COLORS[status] }} />
                    {statusLabel(status, t as never)} <b>{summary[status]}</b>
                  </button>
                ))}
              </div>
              <div className="thinking mt-2.5">{t('kmStatusFilterHint')}</div>
            </section>

            <section className="card p-5">
              <div className="card-head">
                <div>
                  <h2 className="card-title">{t('kmGraphTitle')}</h2>
                  <div className="card-sub">{t('kmGraphSub')}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="chip chip-sm">{t('kmCheckedN', { n: checkedCount, total: totalSkills })}</span>
                  <span className="chip chip-sm">{t('kmGapsN', { n: gapsCount })}</span>
                </div>
              </div>

              {!isWide && mapHintOpen && (
                <div className="hint-box mt-4">
                  <Icon name="info" size={15} className="shrink-0" />
                  <span className="min-w-0 flex-1">{t('kmMapPhoneHint')}</span>
                  <button type="button" className="btn btn-soft btn-sm shrink-0 max-[900px]:min-h-[44px]" onClick={dismissMapHint}>
                    {t('gotIt')}
                  </button>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-panel-2 px-3.5 py-2.5 transition focus-within:border-accent-text focus-within:ring-[3px] focus-within:ring-accent-soft min-[560px]:max-w-md">
                  <Icon name="search" size={16} className="shrink-0 text-muted" />
                  <input
                    className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-muted"
                    value={mapSearch}
                    onChange={(e) => setMapSearch(e.target.value)}
                    placeholder={t('kmMapSearch')}
                    aria-label={t('kmMapSearch')}
                  />
                  {mapSearch && (
                    <button type="button" className="icon-btn size-7" onClick={() => setMapSearch('')} aria-label={t('close')}>
                      <Icon name="x" size={15} />
                    </button>
                  )}
                </div>
                {mapQuery && <span className="chip chip-sm">{t('kmShownN', { n: mapMatches.length, total: totalSkills })}</span>}
              </div>
              {mapQuery && mapMatches.length === 0 && (
                <div className="mini-empty mt-3">
                  <Icon name="search" size={16} /> {t('kmMapSearchEmpty')}
                </div>
              )}
              {mapQuery && mapMatches.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {mapMatches.slice(0, 6).map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      className="chip chip-sm cursor-pointer transition hover:border-border-strong hover:text-text max-[900px]:min-h-[40px]"
                      onClick={() => openSkill(match.id)}
                    >
                      {match.title}
                    </button>
                  ))}
                  {mapMatches.length > 6 && <span className="text-[11.5px] text-muted">+{mapMatches.length - 6}</span>}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('kmFilterLabel')}>
                {mapFilters.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={chipClass(filter === item.key)}
                    aria-pressed={filter === item.key}
                    onClick={() => setFilter(item.key)}
                  >
                    {item.label} <b>{item.count}</b>
                  </button>
                ))}
                {filter !== 'all' && (
                  <span className="text-[11.5px] text-muted">{t('kmShownN', { n: shownCount, total: totalSkills })}</span>
                )}
                <button
                  type="button"
                  className="btn btn-soft btn-sm ml-auto hidden max-[900px]:inline-flex max-[900px]:min-h-[44px]"
                  onClick={() => setMapFull(true)}
                >
                  <Icon name="expand" size={14} />
                  {t('kmMapFull')}
                </button>
              </div>

              <div className="mt-4">
                <KnowledgeGraph
                  tree={tree}
                  relations={relations}
                  selectedId={selectedId}
                  onSelect={openSkill}
                  filter={filter}
                  compact={selectedId !== null && isWide}
                  search={mapQuery}
                />
              </div>
            </section>
          </div>

          {selectedId !== null && isWide && (
            <aside
              className="sticky top-4 flex max-h-[calc(100vh-2rem)] min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-card"
              aria-label={detail?.skill.title || t('kmDetails')}
            >
              {detailPanel}
            </aside>
          )}
        </div>
      )}

      {mapFull && (
        <ModalPortal>
          <div className="fixed inset-0 z-[70] flex flex-col bg-bg text-text" role="dialog" aria-modal="true" aria-label={t('kmGraphTitle')}>
            <div className="flex items-center justify-between gap-2 border-b border-border bg-bg-soft px-4 py-2.5">
              <div className="min-w-0">
                <div className="font-display text-[15px] font-bold">{t('kmGraphTitle')}</div>
                <div className="text-[11.5px] text-muted">{t('kmMapFullHint')}</div>
              </div>
              <button
                type="button"
                className="icon-btn shrink-0 max-[900px]:size-[44px]"
                onClick={() => setMapFull(false)}
                aria-label={t('kmClose')}
              >
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-[#060a10] p-2">
              <KnowledgeGraph tree={tree} relations={relations} selectedId={selectedId} onSelect={openSkill} filter={filter} search={mapQuery} fullscreen />
            </div>
          </div>
        </ModalPortal>
      )}

      {selectedId !== null && !isWide && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-sm"
            role="presentation"
            onClick={closeDetail}
          >
            <div
              className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-panel shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label={detail?.skill.title || t('kmDetails')}
              onClick={(e) => e.stopPropagation()}
            >
              {detailPanel}
            </div>
          </div>
        </ModalPortal>
      )}

      {tab === 'tree' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="thinking max-w-md">{t('kmBuiltinNote')}</div>
            <div className={actions}>
              <button
                type="button"
                className="btn btn-ghost btn-sm max-[900px]:min-h-[44px]"
                onClick={() => void recalc()}
                disabled={recalcBusy}
              >
                <Icon name="refresh" size={14} />
                {t('kmRecalc')}
              </button>
              <button type="button" className="btn btn-soft btn-sm max-[900px]:min-h-[44px]" onClick={addSubject}>
                <Icon name="plus" size={14} />
                {t('kmAddSubject')}
              </button>
            </div>
          </div>
        {tree.subjects.map((subject) => (
          <section className="card p-5" key={subject.id}>
            <div className="card-head">
              <div>
                <div className="eyebrow">{subject.is_builtin ? t('kmTitle') : t('kmOwnBadge')}</div>
                <h2 className="card-title">{subject.title}</h2>
                <div className="card-sub">{subject.description}</div>
              </div>
              {subject.editable && (
                <div className={actions}>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => addTopic(subject)}>
                    <Icon name="plus" size={14} />
                    {t('kmAddTopic')}
                  </button>
                  <button type="button" className="icon-btn" onClick={() => askRename('subject', subject.id, subject.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => void askDelete('subject', subject.id, subject.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )}
            </div>

            {subject.topics.length === 0 && <div className="mini-empty mt-3">{t('kmNoSkills')}</div>}

            <div className="mt-4 flex flex-col gap-3">
              {subject.topics.map((topic) => {
                const isOpen = openTopics.has(topic.id)
                const stats = topicStats(topic)
                return (
                  <div className="overflow-hidden rounded-xl border border-border bg-panel-2" key={topic.id}>
                    <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 cursor-pointer items-start justify-between gap-3 text-left"
                        aria-expanded={isOpen}
                        onClick={() => toggleTopic(topic.id)}
                      >
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="flex items-center gap-2">
                            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                              <Icon name={topicIcon(topic.title)} size={15} />
                            </span>
                            <span className="font-display text-[15px] font-bold">{topic.title}</span>
                          </span>
                          {topic.description && <span className="text-[13px] leading-relaxed text-text-2">{topic.description}</span>}
                          <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                            <span>{t('kmSolvedN', { n: stats.solved })}</span>
                            <span>{stats.avg === null ? t('kmAvgNoData') : t('kmAvgProgress', { pct: fmtPercent(stats.avg) })}</span>
                            <span>{t('topicSkillCount', { n: stats.count })}</span>
                          </span>
                          {stats.avg !== null && (
                            <div className="bar mt-1.5 h-1 w-full max-w-xs">
                              <span style={{ width: `${Math.round(stats.avg * 100)}%`, background: 'var(--accent)' }} />
                            </div>
                          )}
                        </span>
                        <span className="mt-0.5 shrink-0 text-muted">
                          <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} />
                        </span>
                      </button>
                      {subject.editable && (
                        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
                          <button type="button" className="btn btn-soft btn-sm" onClick={() => addConcept(topic.id)}>
                            <Icon name="plus" size={13} />
                            {t('kmAddConcept')}
                          </button>
                          <button type="button" className="icon-btn" onClick={() => askRename('topic', topic.id, topic.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                            <Icon name="edit" size={15} />
                          </button>
                          <button type="button" className="icon-btn" onClick={() => void askDelete('topic', topic.id, topic.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    {isOpen &&
                      topic.concepts.map((concept) => (
                        <div className="border-t border-border bg-panel px-4 py-4" key={concept.id}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{concept.title}</span>
                            {subject.editable && (
                              <div className={actions}>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addGroup(concept.id)}>
                                  <Icon name="plus" size={13} />
                                  {t('kmAddGroup')}
                                </button>
                                <button type="button" className="icon-btn" onClick={() => askRename('concept', concept.id, concept.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                                  <Icon name="edit" size={14} />
                                </button>
                                <button type="button" className="icon-btn" onClick={() => void askDelete('concept', concept.id, concept.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                                  <Icon name="trash" size={14} />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="mt-3 flex flex-col gap-4">
                            {concept.skill_groups.map((group) => (
                              <div key={group.id}>
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-semibold">{group.title}</span>
                                  {subject.editable && (
                                    <div className={actions}>
                                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => addSkill(group.id)}>
                                        <Icon name="plus" size={13} />
                                        {t('kmAddSkill')}
                                      </button>
                                      <button type="button" className="icon-btn" onClick={() => askRename('group', group.id, group.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                                        <Icon name="edit" size={14} />
                                      </button>
                                      <button type="button" className="icon-btn" onClick={() => void askDelete('group', group.id, group.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                                        <Icon name="trash" size={14} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-col gap-2">{group.skills.map((skill) => renderSkill(skill, subject.editable))}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        </div>
      )}

      {modal && (
        <NodeModal
          state={modal}
          error={modalError}
          busy={modalBusy}
          onClose={() => setModal(null)}
          onSubmit={(title, description) => void runModal(title, description)}
        />
      )}
    </div>
  )
}
