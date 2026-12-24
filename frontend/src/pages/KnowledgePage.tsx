import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useI18n } from '../i18n'
import {
  ErrorBox,
  Icon,
  Loader,
  PageHead,
  STATUS_COLORS,
  StatusBar,
  apiErrorText,
  fmtDate,
  fmtDecimal,
  fmtPercent,
  statusLabel,
} from '../ui'
import type { SkillDetail, Status, TreeResponse, TreeSkill, TreeSubject } from '../types'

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
            <button type="button" className="btn ghost" onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !title.trim()}>
              <Icon name="check" size={16} />
              {t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function KnowledgePage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<SkillDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [modalError, setModalError] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [recalcBusy, setRecalcBusy] = useState(false)
  const [openTopics, setOpenTopics] = useState<Set<number>>(() => new Set())

  const loadDetail = useCallback(
    async (skillId: number) => {
      setDetailLoading(true)
      try {
        setDetail(await api<SkillDetail>(`/knowledge/skills/${skillId}`))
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
      const data = await api<TreeResponse>('/knowledge/tree')
      setTree(data)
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
      setNotice(t('kmRecalcDone'))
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
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  const renderSkill = (skill: TreeSkill, editable: boolean) => (
    <div className="skill-row" key={skill.id}>
      <div className="skill-main">
        <div className="skill-title">{skill.title}</div>
        <div className="skill-sub">
          {t('kmVerifiedQ', { n: skill.verified_questions })}
          {editable ? ` · ${t('kmMineQ', { n: skill.own_questions })}` : ''} ·{' '}
          {t('kmSolvedN', { n: skill.state.attempts_count })}
        </div>
      </div>
      <div className="skill-side">
        <span className="badge">
          <span className="badge-dot" style={{ background: STATUS_COLORS[skill.state.status] }} />
          {statusLabel(skill.state.status, t as never)}
        </span>
        {skill.state.mastery !== null && <span className="chip sm">{fmtPercent(skill.state.mastery)}</span>}
        <button
          type="button"
          className={`btn sm ${selectedId === skill.id ? 'primary' : 'soft'}`}
          onClick={() => (selectedId === skill.id ? (setSelectedId(null), setDetail(null)) : openSkill(skill.id))}
        >
          {selectedId === skill.id ? t('kmHideDetails') : t('kmDetails')}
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

  return (
    <div className="page">
      <PageHead eyebrow={t('kmEyebrow')} title={t('kmTitle')} sub={t('kmSub')}>
        <button type="button" className="btn soft" onClick={() => void recalc()} disabled={recalcBusy}>
          <Icon name="refresh" size={16} />
          {t('kmRecalc')}
        </button>
        <button type="button" className="btn primary" onClick={addSubject}>
          <Icon name="plus" size={16} />
          {t('kmAddSubject')}
        </button>
      </PageHead>

      {error && <ErrorBox>{error}</ErrorBox>}
      {notice && (
        <div className="hint-box">
          <Icon name="check" size={15} /> {notice}
        </div>
      )}

      <section className="card pad mt-12">
        <div className="rec-row-head">
          <span className="rec-title">{t('anStatuses')}</span>
          <span className="rec-meta">{t('anColSkills')}: {totalSkills}</span>
        </div>
        <div className="mt-12">
          <StatusBar
            segments={STATUS_ORDER.map((status) => ({
              key: status,
              value: summary[status],
              label: statusLabel(status, t as never),
              color: STATUS_COLORS[status],
            }))}
          />
        </div>
        <div className="chip-list mt-12">
          {STATUS_ORDER.map((status) => (
            <span className="chip km-chip" key={status}>
              <span className="type-dot" style={{ background: STATUS_COLORS[status] }} />
              {statusLabel(status, t as never)} <b>{summary[status]}</b>
            </span>
          ))}
        </div>
      </section>

      {selectedId !== null && (
        <section className="card pad mt-16">
          {detailLoading && <Loader />}
          {!detailLoading && detail && (
            <div className="stack">
              <div className="card-head">
                <div>
                  <nav className="crumbs eyebrow" aria-label={t('kmTitle')}>
                    <span>{detail.path.subject.title}</span>
                    <Icon name="chevronRight" size={12} />
                    <span>{detail.path.topic.title}</span>
                    <Icon name="chevronRight" size={12} />
                    <span>{detail.path.concept.title}</span>
                    <Icon name="chevronRight" size={12} />
                    <span>{detail.path.skill_group.title}</span>
                  </nav>
                  <h2 className="card-title">{detail.skill.title}</h2>
                  <div className="card-sub">{detail.skill.description || detail.path.skill_group.title}</div>
                </div>
                <div className="node-actions">
                  {detail.verified_questions > 0 && (
                    <button type="button" className="btn primary sm" onClick={() => navigate(`/learn?skill=${detail.skill.id}`)}>
                      <Icon name="play" size={14} />
                      {t('practice')}
                    </button>
                  )}
                  {detail.own_questions > 0 && (
                    <button type="button" className="btn soft sm" onClick={() => navigate(`/learn?skill=${detail.skill.id}&source=mine`)}>
                      {t('practiceMine')}
                    </button>
                  )}
                </div>
              </div>

              <div className="detail-grid">
                <div className="fact">
                  <span className="fact-label">{t('kmEstimate')}</span>
                  <span className="fact-value">{fmtPercent(detail.state.mastery)}</span>
                  <span className="fact-sub">
                    <span className="type-dot" style={{ background: STATUS_COLORS[detail.state.status], marginRight: 6 }} />
                    {statusLabel(detail.state.status, t as never)}
                  </span>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('kmObserved')}</span>
                  <span className="fact-value">
                    {detail.state.correct_count} / {detail.state.attempts_count}
                  </span>
                  <span className="fact-sub">{t('attemptsN', { n: detail.state.attempts_count })}</span>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('kmEvidence')}</span>
                  <span className="fact-value">{fmtDecimal(detail.state.evidence_mass)}</span>
                  <span className="fact-sub">{t(`suff_${detail.state.sufficiency}` as never)}</span>
                </div>
                <div className="fact">
                  <span className="fact-label">{t('kmUncertainty')}</span>
                  <span className="fact-value">{fmtDecimal(detail.state.uncertainty)}</span>
                  <span className="fact-sub">{t('kmModel', { model: detail.state.model_version })}</span>
                </div>
              </div>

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
                    <div className="thinking mt-12">{t('kmNoPrereq')}</div>
                  </>
                ) : (
                  <div className="rel-map">
                    <div className="rel-col">
                      <div className="rec-meta">{t('kmPrereq')}</div>
                      {detail.prerequisites.map((rel) => (
                        <button
                          key={`${rel.skill_id}-${rel.type}`}
                          type="button"
                          className="rel-node rel-prereq"
                          onClick={() => openSkill(rel.skill_id)}
                        >
                          <Icon name="link" size={14} />
                          {rel.title}
                        </button>
                      ))}
                    </div>
                    <div className="rel-connector" aria-hidden="true">
                      <span />
                      <Icon name="arrowRight" size={16} />
                    </div>
                    <div className="rel-col rel-col-current">
                      <div className="rec-meta">{t('kmRelMap')}</div>
                      <div className="rel-node rel-current">{detail.skill.title}</div>
                    </div>
                  </div>
                )}
              </div>

              {detail.questions.length > 0 && (
                <div>
                  <div className="rec-meta">{t('kmQuestionsTitle')}</div>
                  <div className="stack mt-12">
                    {detail.questions.map((question) => (
                      <div className="why-factor" key={question.id}>
                        <span style={{ flex: 1, textAlign: 'left' }}>{question.prompt}</span>
                        <b>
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
        </section>
      )}

      <div className="stack mt-16">
        {tree.subjects.map((subject) => (
          <section className="card pad" key={subject.id}>
            <div className="card-head">
              <div>
                <div className="eyebrow">{subject.is_builtin ? t('kmTitle') : t('kmOwnBadge')}</div>
                <h2 className="card-title">{subject.title}</h2>
                <div className="card-sub">{subject.description}</div>
              </div>
              {subject.editable && (
                <div className="node-actions">
                  <button type="button" className="btn soft sm" onClick={() => addTopic(subject)}>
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

            {subject.topics.length === 0 && <div className="mini-empty mt-12">{t('kmNoSkills')}</div>}

            <div className="stack mt-12">
              {subject.topics.map((topic) => {
                const isOpen = openTopics.has(topic.id)
                const stats = topicStats(topic)
                return (
                <div className="tree-topic" key={topic.id}>
                  <div className="tree-topic-head">
                    <button
                      type="button"
                      className="tree-topic-toggle"
                      aria-expanded={isOpen}
                      onClick={() => toggleTopic(topic.id)}
                    >
                      <span className="tree-topic-toggle-main">
                        <span className="tree-topic-title">{topic.title}</span>
                        {topic.description && <span className="tree-topic-desc">{topic.description}</span>}
                        <span className="skill-sub km-topic-stats">
                          <span>{t('kmSolvedN', { n: stats.solved })}</span>
                          <span>{stats.avg === null ? t('kmAvgNoData') : t('kmAvgProgress', { pct: fmtPercent(stats.avg) })}</span>
                          <span>{t('topicSkillCount', { n: stats.count })}</span>
                        </span>
                      </span>
                      <span className="tree-topic-toggle-icon">
                        <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} />
                      </span>
                    </button>
                    {subject.editable && (
                      <div className="node-actions" style={{ marginLeft: 'auto' }}>
                        <button type="button" className="btn soft sm" onClick={() => addConcept(topic.id)}>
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

                  {isOpen && topic.concepts.map((concept) => (
                    <div className="tree-concept" key={concept.id}>
                      <div className="tree-topic-head">
                        <span className="tree-concept-title">{concept.title}</span>
                        {subject.editable && (
                          <div className="node-actions">
                            <button type="button" className="btn ghost sm" onClick={() => addGroup(concept.id)}>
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

                      {concept.skill_groups.map((group) => (
                        <div key={group.id}>
                          <div className="tree-topic-head">
                            <span className="tree-group-title">{group.title}</span>
                            {subject.editable && (
                              <div className="node-actions">
                                <button type="button" className="btn ghost sm" onClick={() => addSkill(group.id)}>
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
                          {group.skills.map((skill) => renderSkill(skill, subject.editable))}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>

      <section className="card pad mt-16">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('kmHowTitle')}</h2>
            <div className="card-sub">{t('kmBuiltinNote')}</div>
          </div>
        </div>
        <p className="thinking mt-12">{t('kmHowText')}</p>
      </section>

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
