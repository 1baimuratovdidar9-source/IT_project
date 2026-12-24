import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { EmptyState, ErrorBox, Icon, Loader, PageHead, STATUS_COLORS, apiErrorText, fmtPercent, statusLabel } from '../ui'
import Practice from './Practice'
import QuestionForm, { type SkillOption } from './QuestionForm'
import type { Question, TreeResponse, TreeSkill } from '../types'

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
  const sourceParam: 'verified' | 'mine' = searchParams.get('source') === 'mine' ? 'mine' : 'verified'

  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [mine, setMine] = useState<Question[]>([])
  const [error, setError] = useState('')
  const [mineError, setMineError] = useState('')
  const [savedNote, setSavedNote] = useState('')
  const [formOpen, setFormOpen] = useState(false)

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

  if (!tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learnEyebrow')} title={t('learnTitle')} />
        {error ? <ErrorBox>{error}</ErrorBox> : <Loader />}
      </div>
    )
  }

  if (skillParam || questionParam) {
    return (
      <div className="page">
        <PageHead eyebrow={t('learnEyebrow')} title={t('learnTitle')}>
          <button type="button" className="btn soft" onClick={exitPractice}>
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
        <button type="button" className="btn primary" onClick={() => setFormOpen(true)}>
          <Icon name="plus" size={16} />
          {t('addOwn')}
        </button>
      </PageHead>

      {error && <ErrorBox>{error}</ErrorBox>}
      {savedNote && (
        <div className="hint-box">
          <Icon name="check" size={15} /> {savedNote}
        </div>
      )}

      <div className="stack">
        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('selectSkillTitle')}</h2>
              <div className="card-sub">{t('selectSkillSub')}</div>
            </div>
          </div>

          {tree.subjects.every((s) => s.topics.length === 0) && (
            <EmptyState title={t('kmNoSkills')} text={t('kmBuiltinNote')} />
          )}

          {tree.subjects.map((subject) => (
            <div className="stack mt-16" key={subject.id}>
              <div>
                <div className="eyebrow">{subject.is_builtin ? t('kmTitle') : t('kmOwnBadge')}</div>
                <h3 className="card-title">{subject.title}</h3>
                {subject.description && <div className="card-sub">{subject.description}</div>}
              </div>

              {subject.topics.map((topic) => (
                <div className="tree-topic" key={topic.id}>
                  <div>
                    <div className="tree-topic-title">{topic.title}</div>
                    {topic.description && <div className="tree-topic-desc">{topic.description}</div>}
                  </div>
                  {topic.concepts.map((concept) => (
                    <div className="tree-concept" key={concept.id}>
                      <div className="tree-concept-title">{concept.title}</div>
                      {concept.skill_groups.map((group) => (
                        <div key={group.id}>
                          <div className="tree-group-title">{group.title}</div>
                          {group.skills.map((skill) => (
                            <div className="skill-row" key={skill.id}>
                              <div className="skill-main">
                                <div className="skill-title">{skill.title}</div>
                                <div className="skill-sub">
                                  {t('kmVerifiedQ', { n: skill.verified_questions })} · {t('kmMineQ', { n: skill.own_questions })}
                                </div>
                              </div>
                              <div className="skill-side">
                                <span className="badge">
                                  <span className="badge-dot" style={{ background: STATUS_COLORS[skill.state.status] }} />
                                  {statusLabel(skill.state.status, t as never)}
                                </span>
                                {skill.state.mastery !== null && (
                                  <span className="chip sm">{fmtPercent(skill.state.mastery)}</span>
                                )}
                                <button
                                  type="button"
                                  className="btn primary sm"
                                  disabled={skill.verified_questions === 0}
                                  onClick={() => startSkill(skill.id)}
                                >
                                  <Icon name="play" size={14} />
                                  {t('practice')}
                                </button>
                                {skill.own_questions > 0 && (
                                  <button type="button" className="btn soft sm" onClick={() => startSkill(skill.id, 'mine')}>
                                    {t('practiceMine')}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </section>

        <section className="card pad">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t('myQuestions')}</h2>
              <div className="card-sub">{t('myQuestionsSub')}</div>
            </div>
            <button type="button" className="btn soft sm" onClick={() => setFormOpen(true)}>
              <Icon name="plus" size={15} />
              {t('addOwn')}
            </button>
          </div>

          {mineError && <ErrorBox>{mineError}</ErrorBox>}

          {mine.length === 0 ? (
            <div className="mini-empty">
              <Icon name="info" size={16} /> {t('myQuestionsEmpty')}
            </div>
          ) : (
            <div className="stack mt-12">
              {mine.map((question) => (
                <div className="own-question-row" key={question.id}>
                  <div className="own-main">
                    <div className="own-prompt">{question.prompt}</div>
                    <div className="skill-sub">
                      <span className="chip sm">{t('mineBadge')}</span>{' '}
                      {question.type === 'single_choice' ? t('formTypeChoice') : t('formShort')}
                      {question.skills[0] ? ` · ${question.skills[0].skill_title}` : ''}
                    </div>
                  </div>
                  <div className="node-actions">
                    <button
                      type="button"
                      className="btn primary sm"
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
