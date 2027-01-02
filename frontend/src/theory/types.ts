import type { MessageKey } from '../i18n/ru'
import type { TheoryDiagram } from './Diagram'

export interface TheoryExample {
  title?: string
  steps: string[]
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

export interface TheoryResponse {
  topic: { id: number; title: string; description: string; grade: number | null } | null
  skill: { id: number; title: string } | null
  editable: boolean
  cards: TheoryCard[]
}

export interface EditState {
  id: number | null
  title: string
  body: string
  formulas: string
}

export type TFunction = (key: MessageKey, params?: Record<string, string | number>) => string
