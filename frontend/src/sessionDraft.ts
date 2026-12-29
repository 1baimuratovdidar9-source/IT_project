import type { SessionItem } from './types'

/** Unfinished daily session, kept per learner so the learner can resume it later. */
export interface SessionDraft {
  items: SessionItem[]
  index: number
  attempted: number
  correct: number
}

const keyFor = (userId: number | undefined) => `astra_session_draft_v1:${userId ?? 'guest'}`

export function loadSessionDraft(userId: number | undefined): SessionDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(userId))
    if (!raw) return null
    const draft = JSON.parse(raw) as Partial<SessionDraft>
    if (!Array.isArray(draft.items) || draft.items.length === 0) return null
    if (typeof draft.index !== 'number' || draft.index < 0 || draft.index >= draft.items.length) return null
    return {
      items: draft.items,
      index: draft.index,
      attempted: Number(draft.attempted) || 0,
      correct: Number(draft.correct) || 0,
    }
  } catch {
    return null
  }
}

export function saveSessionDraft(userId: number | undefined, draft: SessionDraft): void {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(draft))
  } catch {
    /* ignore */
  }
}

export function clearSessionDraft(userId: number | undefined): void {
  try {
    localStorage.removeItem(keyFor(userId))
  } catch {
    /* ignore */
  }
}
