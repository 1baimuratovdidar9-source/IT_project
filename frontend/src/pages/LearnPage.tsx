import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../api'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { EmptyState, ErrorBox, Icon, Loader, PageHead, Skeleton, STATUS_COLORS, apiErrorText, fmtPercent, statusLabel, topicIcon } from '../ui'
import Practice from './Practice'
import QuestionForm, { type SkillOption } from './QuestionForm'
import TheoryView from './Theory'
import type { Question, TreeResponse, TreeSkill, TreeTopic } from '../types'

interface QueueResponse {
  skill: { id: number; title: string }
  source: string
  questions: Question[]
}

interface QueueData {
  queue: Question[]
  skillTitle: string
  source: 'verified' | 'mine'
  skillId: number | null
}

export default function LearnPage() {
  const { user } = useAuth()
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const skillParam = searchParams.get('skill')
  const questionParam = searchParams.get('question')
  const theoryParam = searchParams.get('theory')
  const theorySkillParam = searchParams.get('theorySkill')
  const sourceParam: 'verified' | 'mine' = searchParams.get('source') === 'mine' ? 'mine' : 'verified'

  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [mine, setMine] = useState<Question[]>([])
  const [error, setError] = useState('')
  const [mineError, setMineError] = useState('')
  const [savedNote, setSavedNote] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [openTopics, setOpenTopics] = useState<Set<number>>(() => new Set())
  const [skillSearch, setSkillSearch] = useState('')

  const [queueData, setQueueData] = useState<QueueData | null>(null)
  const [queueLoading, setQueueLoading] = useState(false)
  const [nonce, setNonce] = useState(0)

  const loadPicker = useCallback(async () => {
    try {
      const [treeRes, mineRes] = await Promise.all([
        api<TreeResponse>('/knowledge/tree'),
        api<{ questions: Question[] }>('/questions?scope=mine&limit=200'),
      ])
      setTree(treeRes)
      setMine(mineRes.questions)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [t])

  useEffect(() => {
    void loadPicker()
  }, [loadPicker])

  useEffect(() => {
    let alive = true
    if (!skillParam && !questionParam) {
      setQueueData(null)
      setQueueLoading(false)
      return
    }
    setQueueLoading(true)
    setError('')
    const request = questionParam
      ? api<{ question: Question }>(`/questions/${questionParam}`).then((res) => ({
          queue: [res.question],
          skillTitle: res.question.skills[0]?.skill_title || '',
          source: 'mine' as const,
          skillId: null,
        }))
      : api<QueueResponse>(`/practice/queue?skill_id=${skillParam}&count=5&source=${sourceParam}`).then((res) => ({
          queue: res.questions,
          skillTitle: res.skill.title,
          source: sourceParam,
          skillId: res.skill.id,
        }))
    request
      .then((data) => {
        if (!alive) return
        setQueueData(data)
      })
      .catch((err) => {
        if (!alive) return
        setQueueData(null)
        setError(apiErrorText(err, t as never))
      })
      .finally(() => {
        if (alive) setQueueLoading(false)
      })
    return () => {
      alive = false
    }
  }, [skillParam, questionParam, sourceParam, nonce, t])

  const flatSkills = useMemo(() => {
    if (!tree) return []
    const list: (SkillOption & { skill: TreeSkill; topicTitle: string })[] = []
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        for (const concept of topic.concepts) {
          for (const group of concept.skill_groups) {
            for (const skill of group.skills) {
              list.push({ id: skill.id, label: `${topic.title} · ${skill.title}`, skill, topicTitle: topic.title })
            }
          }
        }
      }
    }
    return list
  }, [tree])

  const toggleTopic = (topicId: number) => {
    setOpenTopics((prev) => {
      const next = new Set(prev)
      if (next.has(topicId)) next.delete(topicId)
      else next.add(topicId)
      return next
    })
  }

  const countSkills = (topic: TreeTopic) =>
    topic.concepts.reduce((sum, concept) => sum + concept.skill_groups.reduce((s, group) => s + group.skills.length, 0), 0)

  const skillTreeStats = useMemo(() => {
    let skills = 0
    let solved = 0
    if (tree) {
      for (const subject of tree.subjects) {
        for (const topic of subject.topics) {
          for (const concept of topic.concepts) {
            for (const group of concept.skill_groups) {
              for (const skill of group.skills) {
                skills += 1
                solved += skill.state.attempts_count
              }
            }
          }
        }
      }
    }
    return { skills, solved }
  }, [tree])

  const searchLower = skillSearch.trim().toLowerCase()
  const searchActive = searchLower.length > 0
  const skillMatches = (skill: TreeSkill, topic: TreeTopic) =>
    !searchActive || topic.title.toLowerCase().includes(searchLower) || skill.title.toLowerCase().includes(searchLower)
  const topicVisible = (topic: TreeTopic) =>
    !searchActive ||
    topic.title.toLowerCase().includes(searchLower) ||
    topic.description.toLowerCase().includes(searchLower) ||
    topic.concepts.some((concept) =>
      concept.skill_groups.some((group) => group.skills.some((skill) => skill.title.toLowerCase().includes(searchLower))),
    )
  const visibleConcepts = (topic: TreeTopic) =>
    !searchActive
      ? topic.concepts
      : topic.concepts
          .map((concept) => ({
            ...concept,
            skill_groups: concept.skill_groups
              .map((group) => ({ ...group, skills: group.skills.filter((skill) => skillMatches(skill, topic)) }))
              .filter((group) => group.skills.length > 0),
          }))
          .filter((concept) => concept.skill_groups.length > 0)
  const foundSkills = useMemo(() => {
    if (!tree || !searchActive) return 0
    let count = 0
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        if (!topicVisible(topic)) continue
        for (const concept of visibleConcepts(topic)) {
          for (const group of concept.skill_groups) count += group.skills.length
        }
      }
    }
    return count
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, searchLower])

  const startSkill = (skillId: number, source: 'verified' | 'mine' = 'verified') => {
    const next: Record<string, string> = { skill: String(skillId) }
    if (source === 'mine') next.source = 'mine'
    setSearchParams(next)
  }

  const exitPractice = () => {
    setSearchParams({})
    setQueueData(null)
    void loadPicker()
  }

  const importFile = async (file: File) => {
    setSavedNote('')
    setMineError('')
    setImportErrors([])
    setImportBusy(true)
    try {
      const parsed = JSON.parse(await file.text()) as unknown
      const questions = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown } | null)?.questions
      if (!Array.isArray(questions) || questions.length === 0) throw new Error('empty')
      const res = await api<{ imported: number }>('/questions/import', {
        method: 'POST',
        body: { questions },
      })
      setSavedNote(t('importDone', { n: res.imported }))
      await loadPicker()
    } catch (err) {
      if (err instanceof ApiError && err.errors.length > 0) {
        setMineError(t('importFailed'))
        setImportErrors(
          err.errors.map((item) => t('importLine', { n: item.index + 1, message: item.message })),
        )
      } else if (err instanceof ApiError) {
        setMineError(apiErrorText(err, t as never))
      } else {
        setMineError(t('importParseErr'))
      }
    } finally {
      setImportBusy(false)
    }
  }

  const deleteQuestion = async (question: Question) => {
    if (!window.confirm(t('deleteQuestionConfirm'))) return
    setMineError('')
    try {
      await api(`/questions/${question.id}`, { method: 'DELETE' })
      await loadPicker()
    } catch (err) {
      setMineError(apiErrorText(err, t as never))
    }
  }

  if (theoryParam) {
    return (
      <TheoryView
        topicId={Number(theoryParam)}
        skillId={theorySkillParam ? Number(theorySkillParam) : null}
        onBack={() => setSearchParams({})}
      />
    )
  }

  if (!tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learnEyebrow')} title={t('learnTitle')} />
        {error ? <ErrorBox onRetry={() => void loadPicker()}>{error}</ErrorBox> : (
          <div className="grid gap-4">
            <Skeleton lines={4} />
            <Skeleton lines={6} />
          </div>
        )}
      </div>
    )
  }

  if (skillParam || questionParam) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learnEyebrow')} title={t('learnTitle')}>
          <button type="button" className="btn btn-soft" onClick={exitPractice}>
            <Icon name="arrowLeft" size={16} />
            {t('backToSkills')}
          </button>
        </PageHead>

        {error && <ErrorBox>{error}</ErrorBox>}
        {queueLoading && <Loader />}
        {!queueLoading && queueData && (
          <Practice
            key={`${skillParam || ''}-${questionParam || ''}-${queueData.source}-${nonce}`}
            queue={queueData.queue}
            skillTitle={queueData.skillTitle}
            source={queueData.source}
            skillId={queueData.skillId}
            topicTitle={queueData.skillId !== null ? flatSkills.find((item) => item.id === queueData.skillId)?.topicTitle ?? null : null}
            onExit={exitPractice}
            restartBusy={queueLoading}
            onRestart={
              queueData.skillId !== null
                ? () => {
                    setNonce((n) => n + 1)
                  }
                : null
            }
          />
        )}
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('learnEyebrow')} title={t('learnTitle')} sub={t('learnSub')}>
        <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}>
          <Icon name="plus" size={16} />
          {t('addOwn')}
        </button>
      </PageHead>

      {error && <ErrorBox onRetry={() => void loadPicker()}>{error}</ErrorBox>}
      {savedNote && (
        <div className="hint-box">
          <Icon name="check" size={15} /> {savedNote}
        </div>
      )}

      <div className="flex flex-col gap-4">
        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('selectSkillTitle')}</h2>
              <div className="card-sub">{t('selectSkillSub')}</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="chip chip-sm">{t('topicSkillCount', { n: skillTreeStats.skills })}</span>
              <span className="chip chip-sm">{t('attemptsN', { n: skillTreeStats.solved })}</span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-panel-2 px-3.5 py-2.5 transition focus-within:border-accent-text focus-within:ring-[3px] focus-within:ring-accent-soft min-[560px]:max-w-md">
              <Icon name="search" size={16} className="shrink-0 text-muted" />
              <input
                className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-muted"
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder={t('learnSearchPlaceholder')}
                aria-label={t('learnSearchPlaceholder')}
              />
              {skillSearch && (
                <button type="button" className="icon-btn size-7" onClick={() => setSkillSearch('')} aria-label={t('close')}>
                  <Icon name="x" size={15} />
                </button>
              )}
            </div>
            {searchActive && <span className="chip chip-sm">{t('learnFoundN', { n: foundSkills })}</span>}
          </div>

          {tree.subjects.every((s) => s.topics.length === 0) && (
            <div className="mt-4">
              <EmptyState title={t('kmNoSkills')} text={t('kmBuiltinNote')} />
            </div>
          )}
          {searchActive && foundSkills === 0 && (
            <div className="mt-4">
              <EmptyState icon="search" title={t('learnSearchEmpty')} />
            </div>
          )}

          {tree.subjects.map((subject) => (
            <div className="mt-5 flex flex-col gap-4" key={subject.id}>
              <div>
                <div className="eyebrow">{subject.is_builtin ? t('kmTitle') : t('kmOwnBadge')}</div>
                <h3 className="card-title">{subject.title}</h3>
                {subject.description && <div className="card-sub">{subject.description}</div>}
              </div>

              {subject.topics.map((topic) => {
                if (!topicVisible(topic)) return null
                const concepts = visibleConcepts(topic)
                if (searchActive && concepts.length === 0) return null
                const isOpen = searchActive ? true : openTopics.has(topic.id)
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
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                              <Icon name={topicIcon(topic.title)} size={15} />
                            </span>
                            <span className="font-display text-[15px] font-bold">{topic.title}</span>
                            {topic.grade !== null && <span className="chip chip-sm">{t('gradeN', { n: topic.grade })}</span>}
                          </span>
                          {topic.description && <span className="text-[13px] leading-relaxed text-text-2">{topic.description}</span>}
                          <span className="text-xs text-muted">{t('topicSkillCount', { n: countSkills(topic) })}</span>
                        </span>
                        <span className="mt-0.5 shrink-0 text-muted">
                          <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} />
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setSearchParams({ theory: String(topic.id) })}
                      >
                        <Icon name="book" size={14} />
                        {t('theory')}
                      </button>
                    </div>
                    {isOpen &&
                      concepts.map((concept) => (
                        <div className="border-t border-border bg-panel px-4 py-4" key={concept.id}>
                          <div className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{concept.title}</div>
                          <div className="mt-3 flex flex-col gap-4">
                            {concept.skill_groups.map((group) => (
                              <div key={group.id}>
                                <div className="mb-2 text-sm font-semibold">{group.title}</div>
                                <div className="flex flex-col gap-2">
                                  {group.skills.map((skill) => (
                                    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-panel-2 px-4 py-3" key={skill.id}>
                                      <div className="min-w-0">
                                        <div className="text-sm font-semibold">{skill.title}</div>
                                        <div className="mt-0.5 text-xs text-muted">
                                          {t('kmVerifiedQ', { n: skill.verified_questions })} · {t('kmMineQ', { n: skill.own_questions })}
                                        </div>
                                        {skill.state.mastery !== null && (
                                          <div className="bar mt-1.5 h-1 w-full max-w-40">
                                            <span style={{ width: `${Math.round(skill.state.mastery * 100)}%`, background: STATUS_COLORS[skill.state.status] }} />
                                          </div>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="badge">
                                          <span className="badge-dot" style={{ background: STATUS_COLORS[skill.state.status] }} />
                                          {statusLabel(skill.state.status, t as never)}
                                        </span>
                                        {skill.state.mastery !== null && (
                                          <span className="chip chip-sm">{fmtPercent(skill.state.mastery)}</span>
                                        )}
                                        <button
                                          type="button"
                                          className="btn btn-soft btn-sm"
                                          onClick={() => setSearchParams({ theory: String(topic.id), theorySkill: String(skill.id) })}
                                        >
                                          <Icon name="book" size={14} />
                                          {t('theory')}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-primary btn-sm"
                                          disabled={skill.verified_questions === 0}
                                          onClick={() => startSkill(skill.id)}
                                        >
                                          <Icon name="play" size={14} />
                                          {t('practice')}
                                        </button>
                                        {skill.own_questions > 0 && (
                                          <button type="button" className="btn btn-soft btn-sm" onClick={() => startSkill(skill.id, 'mine')}>
                                            {t('practiceMine')}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                )
              })}
            </div>
          ))}
        </section>

        <section className="card p-5">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('myQuestions')}</h2>
              <div className="card-sub">{t('myQuestionsSub')}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className={`btn btn-soft btn-sm ${importBusy ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}>
                <Icon name="plus" size={15} />
                {t('importBtn')}
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  disabled={importBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void importFile(file)
                  }}
                />
              </label>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setFormOpen(true)}>
                <Icon name="plus" size={15} />
                {t('addOwn')}
              </button>
            </div>
          </div>
          <div className="thinking mt-2">{t('importHint')}</div>

          {mineError && (
            <div className="mt-3">
              <ErrorBox>
                <div>{mineError}</div>
                {importErrors.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {importErrors.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
              </ErrorBox>
            </div>
          )}

          {mine.length === 0 ? (
            <div className="mini-empty">
              <Icon name="info" size={16} /> {t('myQuestionsEmpty')}
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              {mine.map((question) => (
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-panel-2 p-4 min-[600px]:flex-row min-[600px]:items-start min-[600px]:justify-between" key={question.id}>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{question.prompt}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span className="chip chip-sm">{t('mineBadge')}</span>{' '}
                      {question.type === 'single_choice' ? t('formTypeChoice') : t('formShort')}
                      {question.skills[0] ? ` · ${question.skills[0].skill_title}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setSearchParams({ question: String(question.id) })}
                    >
                      <Icon name="play" size={14} />
                      {t('ownPractice')}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void deleteQuestion(question)}
                      aria-label={t('delete')}
                      title={t('delete')}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {formOpen && (
        <QuestionForm
          skills={flatSkills.map(({ id, label }) => ({ id, label }))}
          initialSkillId={skillParam ? Number(skillParam) : null}
          defaultLanguage={user?.content_language || 'ru'}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            setSavedNote(t('formSaved'))
            void loadPicker()
          }}
        />
      )}
    </div>
  )
}
