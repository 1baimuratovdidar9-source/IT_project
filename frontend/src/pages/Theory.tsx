import { useState } from 'react'
import { ErrorBox, Icon, Loader } from '../ui'
import TutorPanel, { useTutorStatus } from '../TutorPanel'
import { TheoryCardView } from '../theory/TheoryCardView'
import { TheoryEditor } from '../theory/TheoryEditor'
import { useTheory } from '../theory/useTheory'

export default function TheoryView({
  topicId,
  skillId,
  onBack,
}: {
  topicId: number
  skillId: number | null
  onBack: () => void
}) {
  const { data, error, edit, setEdit, actionError, note, busy, startCreate, startEdit, save, remove, t } = useTheory(topicId, skillId)
  const [tutorOpen, setTutorOpen] = useState(false)
  const tutorStatus = useTutorStatus()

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
            <TheoryCardView
              key={card.id}
              card={card}
              editOpen={!!edit}
              busy={busy}
              t={t}
              onEdit={() => startEdit(card)}
              onRemove={() => void remove(card)}
            />
          ))}

          {data.editable && !edit && (
            <div>
              <button type="button" className="btn btn-primary" onClick={startCreate}>
                <Icon name="plus" size={16} /> {t('theoryAdd')}
              </button>
            </div>
          )}

          {edit && (
            <TheoryEditor
              edit={edit}
              busy={busy}
              t={t}
              onChange={setEdit}
              onSave={() => void save()}
              onCancel={() => setEdit(null)}
            />
          )}
        </div>
      )}
    </div>
  )
}
