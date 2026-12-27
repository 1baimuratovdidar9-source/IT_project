import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, ModalPortal, apiErrorText } from '../ui'
import type { Lang, Question } from '../types'

export interface SkillOption {
  id: number
  label: string
}

interface Props {
  skills: SkillOption[]
  initialSkillId?: number | null
  defaultLanguage: Lang
  onClose: () => void
  onSaved: (question: Question) => void
}

type QuestionKind = 'single_choice' | 'number' | 'text'

export default function QuestionForm({ skills, initialSkillId, defaultLanguage, onClose, onSaved }: Props) {
  const { t } = useI18n()
  const [prompt, setPrompt] = useState('')
  const [kind, setKind] = useState<QuestionKind>('single_choice')
  const [options, setOptions] = useState<{ text: string; correct: boolean }[]>([
    { text: '', correct: true },
    { text: '', correct: false },
  ])
  const [numberAnswer, setNumberAnswer] = useState('')
  const [acceptedText, setAcceptedText] = useState('')
  const [explanation, setExplanation] = useState('')
  const [hint, setHint] = useState('')
  const [difficulty, setDifficulty] = useState(2)
  const [skillId, setSkillId] = useState<number>(initialSkillId ?? skills[0]?.id ?? 0)
  const [language, setLanguage] = useState<Lang>(defaultLanguage)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const setOptionText = (index: number, value: string) =>
    setOptions((prev) => prev.map((opt, i) => (i === index ? { ...opt, text: value } : opt)))
  const setCorrect = (index: number) =>
    setOptions((prev) => prev.map((opt, i) => ({ ...opt, correct: i === index })))
  const addOption = () => setOptions((prev) => (prev.length >= 8 ? prev : [...prev, { text: '', correct: false }]))
  const removeOption = (index: number) =>
    setOptions((prev) => {
      if (prev.length <= 2) return prev
      const next = prev.filter((_, i) => i !== index)
      if (!next.some((o) => o.correct)) next[0] = { ...next[0], correct: true }
      return next
    })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!prompt.trim()) {
      setError(t('err_validation'))
      return
    }
    if (!skillId) {
      setError(t('err_validation'))
      return
    }

    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const payload: Record<string, unknown> = {
      prompt: prompt.trim(),
      explanation: explanation.trim(),
      hint: hint.trim(),
      difficulty: Number(difficulty),
      language,
      skills: [{ skill_id: Number(skillId), weight: 1.0, is_primary: true }],
    }
    if (kind === 'single_choice') {
      payload.type = 'single_choice'
      payload.options = options.map((opt, i) => ({ id: ids[i], text: opt.text.trim() }))
      const correctIndex = options.findIndex((o) => o.correct)
      payload.answer_spec = { correct_option_id: ids[Math.max(0, correctIndex)] }
    } else if (kind === 'number') {
      payload.type = 'short_answer'
      payload.options = null
      payload.answer_spec = { mode: 'number', value: numberAnswer.trim().replace(',', '.') }
    } else {
      payload.type = 'short_answer'
      payload.options = null
      payload.answer_spec = {
        mode: 'text',
        accepted: acceptedText
          .split(';')
          .map((v) => v.trim())
          .filter(Boolean),
      }
    }

    setBusy(true)
    try {
      const res = await api<{ question: Question }>('/questions', { method: 'POST', body: payload })
      onSaved(res.question)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalPortal>
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('formTitle')} onClick={(e) => e.stopPropagation()}>
        <div>
          <div className="modal-title">{t('formTitle')}</div>
          <div className="card-sub">{t('formSub')}</div>
        </div>

        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>{t('formPrompt')}</span>
            <textarea
              className="input textarea"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t('formPromptPlaceholder')}
            />
          </label>

          <div className="field">
            <span>{t('formType')}</span>
            <div className="seg" role="group" aria-label={t('formType')}>
              {(
                [
                  ['single_choice', 'formTypeChoice'],
                  ['number', 'formTypeNumber'],
                  ['text', 'formTypeText'],
                ] as const
              ).map(([value, key]) => (
                <button
                  key={value}
                  type="button"
                  className={`seg-btn${kind === value ? ' active' : ''}`}
                  onClick={() => setKind(value)}
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </div>

          {kind === 'single_choice' && (
            <div className="field">
              <span>{t('formTypeChoice')}</span>
              <div className="flex flex-col gap-3">
                {options.map((opt, i) => (
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2" key={i}>
                    <input
                      type="radio"
                      name="correct-option"
                      className="size-4 accent-[var(--accent)]"
                      checked={opt.correct}
                      onChange={() => setCorrect(i)}
                      aria-label={`${t('formCorrect')} ${i + 1}`}
                      title={t('formCorrect')}
                    />
                    <input
                      className="input"
                      value={opt.text}
                      onChange={(e) => setOptionText(i, e.target.value)}
                      placeholder={t('formOption', { n: i + 1 })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeOption(i)}
                      disabled={options.length <= 2}
                      aria-label={t('delete')}
                      title={t('delete')}
                    >
                      <Icon name="x" size={16} />
                    </button>
                  </div>
                ))}
                <div>
                  <button type="button" className="btn btn-soft btn-sm" onClick={addOption} disabled={options.length >= 8}>
                    <Icon name="plus" size={14} />
                    {t('add')}
                  </button>
                </div>
                <div className="thinking">{t('formCorrect')}: {'\u25CF'}</div>
              </div>
            </div>
          )}

          {kind === 'number' && (
            <label className="field">
              <span>{t('formNumberAnswer')}</span>
              <input
                className="input"
                value={numberAnswer}
                onChange={(e) => setNumberAnswer(e.target.value)}
                inputMode="decimal"
                placeholder={t('answerPlaceholderNumber')}
              />
            </label>
          )}

          {kind === 'text' && (
            <label className="field">
              <span>{t('formTextAnswer')}</span>
              <input className="input" value={acceptedText} onChange={(e) => setAcceptedText(e.target.value)} placeholder={t('formAcceptedPlaceholder')} />
              <span className="thinking">{t('formAcceptedHint')}</span>
            </label>
          )}

          <label className="field">
            <span>{t('hintFormLabel')}</span>
            <textarea
              className="input textarea"
              rows={2}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder={t('hintFormPlaceholder')}
              maxLength={1000}
            />
          </label>

          <label className="field">
            <span>{t('formExplanation')}</span>
            <textarea
              className="input textarea"
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder={t('formExplanationPlaceholder')}
            />
          </label>

          <div className="form-grid">
            <label className="field">
              <span>{t('formSkill')}</span>
              <select className="input" value={skillId} onChange={(e) => setSkillId(Number(e.target.value))}>
                {skills.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('formDifficulty')}</span>
              <select className="input" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {t('difficultyN', { n })}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('formLanguage')}</span>
              <select className="input" value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
                <option value="ru">Русский</option>
                <option value="en">English</option>
                <option value="kk">Қазақша</option>
              </select>
            </label>
          </div>

          {error && <ErrorBox>{error}</ErrorBox>}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Icon name="check" size={16} />
              {t('formSave')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
