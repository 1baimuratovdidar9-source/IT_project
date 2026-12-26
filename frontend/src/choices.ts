import type { Question } from './types'

/** Choice buttons for a question: real options or generated numeric choices. */
export function choiceOptions(question: Question) {
  return question.type === 'single_choice'
    ? question.options
    : (question.choices ?? []).map((text, i) => ({ id: `c${i}`, text }))
}

/** Text of the chosen option for the answer summary. */
export function choiceText(question: Question, raw: string): string | null {
  if (question.type === 'single_choice') return question.options.find((opt) => opt.id === raw)?.text ?? null
  if (raw.startsWith('c')) {
    const index = Number(raw.slice(1))
    if (Number.isInteger(index) && question.choices && question.choices[index] !== undefined) {
      return question.choices[index]
    }
  }
  return null
}
