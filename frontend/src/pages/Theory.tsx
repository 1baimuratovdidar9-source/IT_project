import { Fragment, useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Diagram } from '../theory/Diagram'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, apiErrorText } from '../ui'
import TutorPanel, { useTutorStatus } from '../TutorPanel'

export interface TheoryExample {
  title?: string
  steps: string[]
}

export interface TheoryDiagram {
  type: string
  params: Record<string, unknown>
}

export interface TheoryCard {
  id: number
  topic_id: number | null
  skill_id: number | null
  title: string
  body: string
  formulas: string[]
  examples: TheoryExample[]
  diagrams: TheoryDiagram[]
  position: number
  editable: boolean
}

interface TheoryResponse {
  topic: { id: number; title: string; description: string; grade: number | null } | null
  skill: { id: number; title: string } | null
  editable: boolean
  cards: TheoryCard[]
}



function inlineBold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
  )
}

function TheoryLines({ text, lead }: { text: string; lead?: boolean }) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const parts: { bullet: boolean; lines: string[] }[] = []
  for (const line of lines) {
    const bullet = line.startsWith('• ')
    const last = parts[parts.length - 1]
    if (last && last.bullet === bullet) last.lines.push(line)
    else parts.push({ bullet, lines: [line] })
  }
  let paragraphIndex = 0
  return (
    <>
      {parts.map((part, i) =>
        part.bullet ? (
          <ul className="flex flex-col gap-1.5 text-[15px] leading-[1.7] text-text-2" key={i}>
            {part.lines.map((line, j) => (
              <li className="flex gap-2" key={j}>
                <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{inlineBold(line.slice(2))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Fragment key={i}>
            {part.lines.map((line, j) => {
              const isLead = Boolean(lead) && paragraphIndex === 0
              paragraphIndex += 1
              return (
                <p key={j} className={isLead ? 'text-[16.5px] leading-[1.7] text-text' : 'text-[15px] leading-[1.75] text-text-2'}>
                  {inlineBold(line)}
                </p>
              )
            })}
          </Fragment>
        ),
      )}
    </>
  )
}

function TheoryBody({ body }: { body: string }) {
  const blocks = body.split(/\n\n+/)
  let leadUsed = false
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, i) => {
        const trimmed = block.trim()
        if (!trimmed) return null
        if (trimmed.startsWith('## ')) {
          const [first, ...rest] = trimmed.split('\n')
          return (
            <Fragment key={i}>
              <h3 className="mt-2 font-display text-[16.5px] font-bold text-text first:mt-0">
                {inlineBold(first.slice(3))}
              </h3>
              {rest.length > 0 && <TheoryLines text={rest.join('\n')} />}
            </Fragment>
          )
        }
        const lead = !leadUsed
        leadUsed = true
        return <TheoryLines key={i} text={trimmed} lead={lead} />
      })}
    </div>
  )
}


const WIDE_DIAGRAMS = new Set(['function_graph', 'tangent_line', 'area_under_curve', 'unit_circle', 'tree_diagram', 'coordinate_plane'])

interface EditState {
  id: number | null
  title: string
  body: string
  formulas: string
}

export default function TheoryView({
  topicId,
  skillId,
  onBack,
}: {
  topicId: number
  skillId: number | null
  onBack: () => void
}) {
  const { t } = useI18n()
  const [data, setData] = useState<TheoryResponse | null>(null)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<EditState | null>(null)
  const [actionError, setActionError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const tutorStatus = useTutorStatus()

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ topic_id: String(topicId) })
      if (skillId !== null) query.set('skill_id', String(skillId))
      const res = await api<TheoryResponse>(`/knowledge/theory?${query.toString()}`)
      setData(res)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [topicId, skillId, t])

  useEffect(() => {
    void load()
  }, [load])

  const startCreate = () => {
    setActionError('')
    setNote('')
    setEdit({ id: null, title: '', body: '', formulas: '' })
  }

  const startEdit = (card: TheoryCard) => {
    setActionError('')
    setNote('')
    setEdit({ id: card.id, title: card.title, body: card.body, formulas: card.formulas.join('\n') })
  }

  const save = async () => {
    if (!edit) return
    if (!edit.title.trim() || !edit.body.trim()) {
      setActionError(t('err_validation'))
      return
    }
    setBusy(true)
    setActionError('')
    try {
      const payload = {
        title: edit.title.trim(),
        body: edit.body.trim(),
        formulas: edit.formulas.split('\n').map((line) => line.trim()).filter(Boolean),
      }
      if (edit.id === null) {
        await api('/knowledge/theory', {
          method: 'POST',
          body: { ...payload, topic_id: skillId === null ? topicId : null, skill_id: skillId },
        })
      } else {
        await api(`/knowledge/theory/${edit.id}`, { method: 'PATCH', body: payload })
      }
      setEdit(null)
      setNote(t('theorySaved'))
      await load()
    } catch (err) {
      setActionError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (card: TheoryCard) => {
    if (!window.confirm(t('theoryDeleteConfirm'))) return
    setBusy(true)
    setActionError('')
    try {
      await api(`/knowledge/theory/${card.id}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      setActionError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{t('theoryEyebrow')}</div>
          <h1 className="page-title">
            {data?.topic ? t('theoryTitle', { topic: data.topic.title }) : t('theory')}
          </h1>
          {data?.topic?.grade ? (
            <p className="page-sub">
              {t('gradeN', { n: data.topic.grade })}
              {data.skill ? ` · ${data.skill.title}` : ''}
            </p>
          ) : null}
        </div>
        <div className="page-head-actions">
          {tutorStatus?.enabled && (
            <button
              type="button"
              className="btn btn-soft"
              aria-expanded={tutorOpen}
              onClick={() => setTutorOpen((v) => !v)}
            >
              <Icon name="sparkles" size={16} />
              {t('tutor')}
            </button>
          )}
          <button type="button" className="btn btn-soft" onClick={onBack}>
            <Icon name="arrowLeft" size={16} />
            {t('backToSkills')}
          </button>
        </div>
      </header>

      {tutorOpen && tutorStatus?.enabled && (
        <div className="mb-4">
          <TutorPanel
            key={`${topicId}-${skillId ?? 'topic'}`}
            topicId={topicId}
            skillId={skillId}
            allowMistake={false}
            onClose={() => setTutorOpen(false)}
          />
        </div>
      )}

      {error && <ErrorBox>{error}</ErrorBox>}
      {!data && !error && <Loader />}

      {data && (
        <div className="flex flex-col gap-4">
          {note && (
            <div className="hint-box">
              <Icon name="check" size={15} /> {note}
            </div>
          )}
          {actionError && <ErrorBox>{actionError}</ErrorBox>}

          {data.cards.length === 0 && !edit && (
            <div className="card p-5">
              <div className="mini-empty">
                <Icon name="info" size={16} /> {t('theoryEmpty')}
              </div>
            </div>
          )}

          {data.cards.map((card) => (
            <section className="card overflow-hidden" key={card.id}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-gradient-to-br from-accent/12 via-panel to-panel p-5 sm:p-6">
                <div className="min-w-0 flex-1">
                  <div className="eyebrow">{t('theoryEyebrow')}</div>
                  <h2 className="font-display text-[clamp(calc(var(--num-scale)*22px),2.6vw,calc(var(--num-scale)*30px))] leading-tight font-extrabold tracking-[-0.02em]">{card.title}</h2>
                  {card.skill_id !== null && <div className="card-sub">{t('theorySkillBadge')}</div>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="chip chip-sm">
                      {t('theoryStats', { f: card.formulas.length, e: card.examples.length, d: card.diagrams.length })}
                    </span>
                  </div>
                </div>
                {card.editable && !edit && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => startEdit(card)}>
                      <Icon name="edit" size={14} /> {t('theoryEdit')}
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => void remove(card)} disabled={busy}>
                      <Icon name="trash" size={14} /> {t('theoryDelete')}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 p-5 sm:p-6">
                <TheoryBody body={card.body} />
              </div>

              {card.diagrams.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryDiagrams')}</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {card.diagrams.map((diagram, i) => (
                      <div
                        className={`flex items-center justify-center rounded-xl border border-border bg-panel-2 p-3 ${
                          WIDE_DIAGRAMS.has(diagram.type) ? 'sm:col-span-2' : ''
                        }`}
                        key={i}
                      >
                        <div className="w-full max-w-[420px]">
                          <Diagram diagram={diagram} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {card.formulas.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryFormulas')}</div>
                  <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
                    {card.formulas.map((formula, i) => (
                      <div className="rounded-xl border border-border bg-panel-2 px-4 py-3 text-center font-display text-[16px] font-bold text-text" key={i}>{formula}</div>
                    ))}
                  </div>
                </div>
              )}

              {card.examples.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryExamples')}</div>
                  <div className="flex flex-col gap-3">
                    {card.examples.map((example, i) => (
                      <div className="rounded-xl border border-border bg-panel-2 p-4" key={i}>
                        {example.title && <div className="mb-2 text-sm font-semibold">{example.title}</div>}
                        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13.5px] leading-relaxed text-text-2 marker:text-muted">
                          {(example.steps || []).map((step, j) => (
                            <li key={j}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}

          {data.editable && !edit && (
            <div>
              <button type="button" className="btn btn-primary" onClick={startCreate}>
                <Icon name="plus" size={16} /> {t('theoryAdd')}
              </button>
            </div>
          )}

          {edit && (
            <section className="card p-5">
              <h2 className="card-title">
                {edit.id === null ? t('theoryAdd') : t('theoryEdit')}
              </h2>
              <div className="form mt-4">
                <label className="field">
                  <span>{t('theoryCardTitle')}</span>
                  <input
                    className="input"
                    value={edit.title}
                    maxLength={200}
                    onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t('theoryCardBody')}</span>
                  <textarea
                    className="input textarea min-h-36"
                    rows={6}
                    value={edit.body}
                    onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t('theoryCardFormulas')}</span>
                  <textarea
                    className="input textarea min-h-24"
                    rows={3}
                    value={edit.formulas}
                    onChange={(e) => setEdit({ ...edit, formulas: e.target.value })}
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
                  {t('save')}
                </button>
                <button type="button" className="btn btn-soft" onClick={() => setEdit(null)} disabled={busy}>
                  {t('cancel')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
