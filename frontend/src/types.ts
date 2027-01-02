export type Lang = 'ru' | 'en' | 'kk'
export type Theme = 'light' | 'dark' | 'ocean' | 'sunset' | 'indigo' | 'indigoLight'
export type Status = 'UNASSESSED' | 'PROVISIONAL' | 'DEVELOPING' | 'ESTABLISHED' | 'REQUIRES_REASSESSMENT'
export type Sufficiency = 'insufficient' | 'limited' | 'sufficient'
export type ActionCode = 'review' | 'practice' | 'diagnostic' | 'recheck'

export interface User {
  id: number
  email: string
  name: string
  ui_language: Lang
  content_language: Lang
  theme: Theme
  consent_aggregate: boolean
  email_verified: boolean
  placement_done?: boolean
  placement_done_at?: string | null
  created_at: string
}

export interface SkillState {
  skill_id: number
  mastery: number | null
  evidence_mass: number
  sufficiency: Sufficiency
  uncertainty: number
  status: Status
  attempts_count: number
  correct_count: number
  independent_attempts: number
  last_attempt_at: string | null
  last_independent_at: string | null
  model_version: string
}

export interface TreeSkill {
  id: number
  title: string
  description: string
  parent_skill_id: number | null
  verified_questions: number
  own_questions: number
  is_blind_spot?: boolean
  state: SkillState
}

export interface TreeGroup {
  id: number
  title: string
  skills: TreeSkill[]
}

export interface TreeConcept {
  id: number
  title: string
  description: string
  skill_groups: TreeGroup[]
}

export interface TreeTopic {
  id: number
  title: string
  description: string
  grade: number | null
  concepts: TreeConcept[]
}

export interface TreeSubject {
  id: number
  title: string
  description: string
  language: Lang
  is_builtin: boolean
  editable: boolean
  topics: TreeTopic[]
}

export interface TreeResponse {
  subjects: TreeSubject[]
  model_version: string
  generated_at: string
}

export interface Explanation {
  short: string
  detailed: string[]
  technical: {
    model_version: string
    formula: string
    weights: Record<string, number>
    score: number
    action: ActionCode
    factors: Record<string, string | number | boolean | null>
  }
}

export interface Recommendation {
  skill_id: number
  skill_title: string
  subject_id: number
  subject_title: string
  topic_id: number
  topic_title: string
  action: ActionCode
  question_count: number
  score: number
  state: SkillState
  review_due: boolean
  review_due_at: string | null
  goal_title: string | null
  explanation: Explanation
}

export interface QuestionOption {
  id: string
  text: string
}

export interface QuestionSkillRef {
  skill_id: number
  skill_title: string
  weight: number
  is_primary: boolean
}

export interface Question {
  id: number
  owner_id: number | null
  status: 'verified' | 'user_submitted'
  type: 'single_choice' | 'short_answer' | string
  prompt: string
  hint?: string
  options: QuestionOption[]
  choices?: string[]
  difficulty: number
  language: Lang
  skills: QuestionSkillRef[]
  created_at?: string
  explanation?: string
  answer_spec?: Record<string, unknown>
}

export const ERROR_TYPE_CODES = ['inattention', 'concept', 'calculation', 'formula', 'knowledge_gap', 'other'] as const

export interface AttemptResult {
  attempt: {
    id: number
    question_id: number
    submitted_answer: string
    is_correct: boolean
    validation_code: string
    hints_used: boolean
    solution_seen: boolean
    confidence: string | null
    time_spent_seconds: number | null
    suggested_error_type?: string | null
    error_type?: string | null
    error_note?: string | null
    created_at: string
  }
  validation: { code: string; is_correct: boolean }
  correct_answer: string
  explanation: string
  skill_updates: SkillState[]
  needs_reason?: boolean
}

export interface AttemptHistoryItem {
  id: number
  question_id: number
  submitted_answer: string
  is_correct: boolean
  validation_code: string
  hints_used: boolean
  solution_seen: boolean
  confidence: string | null
  time_spent_seconds: number | null
  suggested_error_type?: string | null
  error_type?: string | null
  error_note?: string | null
  created_at: string
  prompt: string
  question_type: string
  skill_title: string
  correct_answer: string
}

export interface ReviewView {
  stage: number
  interval_days: number
  due_at: string
  is_due: boolean
  overdue_days: number
  last_reviewed_at: string | null
}

export interface SkillDetail {
  skill: { id: number; title: string; description: string; parent_skill_id: number | null }
  path: {
    subject: { id: number; title: string; is_builtin: boolean }
    topic: { id: number; title: string }
    concept: { id: number; title: string }
    skill_group: { id: number; title: string }
  }
  state: SkillState
  review: ReviewView | null
  prerequisites: { skill_id: number; title: string; type: string }[]
  unlocks: { skill_id: number; title: string; type: string }[]
  verified_questions: number
  own_questions: number
  questions: Question[]
  model_version: string
}

export interface LibraryFileItem {
  id: number
  name: string
  content_type: string
  size_bytes: number
  subject_id: number | null
  subject_title: string | null
  topic_id: number | null
  topic_title: string | null
  skill_id: number | null
  skill_title: string | null
  created_at: string
  snippet?: string | null
}

export interface Hypothesis {
  skill_id: number
  skill_title: string
  topic_title: string
  reason: 'weak' | 'unchecked'
  mastery: number | null
  strength: 'high' | 'medium'
  message: string
  diagnostic_question: Question
}

export interface SessionItem {
  step: 'review' | 'weak' | 'new' | 'check'
  reason: string
  skill_id: number
  skill_title: string
  topic_title: string
  question: Question
}

export interface SessionToday {
  date: string
  items: SessionItem[]
  generated_at: string
}

export interface ErrorsReport {
  total_wrong: number
  total_classified: number
  types: { code: string; count: number }[]
  weeks: { week_start: string; total: number; counts: Record<string, number> }[]
  recent: {
    id: number
    question_id: number
    prompt: string
    skill_title: string
    submitted_answer: string
    correct_answer: string
    error_type: string
    error_note: string | null
    created_at: string
  }[]
}

export interface PlanReview {
  skill_id: number
  skill_title: string
  topic_title: string
  action: ActionCode
  due_at: string
  overdue_days: number
  interval_days: number
  stage: number
  question_count: number
}

export interface Goal {
  id: number
  title: string
  subject_id: number | null
  subject_title: string | null
  target_date: string | null
  status: 'active' | 'archived'
}

export interface TodayPlan {
  date: string
  reviews: PlanReview[]
  recommendations: Recommendation[]
  goals: Goal[]
  generated_at: string
}

export interface AnalyticsTopic {
  id: number
  title: string
  subject_id: number
  subject_title: string
  skills_total: number
  skills_assessed: number
  coverage: number
  avg_mastery: number | null
}

export interface AnalyticsOverview {
  observed: {
    attempts_total: number
    correct_total: number
    accuracy: number | null
    active_days: number
    active_streak: number
    active_history: { date: string; active: boolean; attempts: number }[]
    last_attempt_at: string | null
  }
  estimated: {
    model_version: string
    skills_total: number
    skills_assessed: number
    evidence_coverage: number
    status_counts: Partial<Record<Status, number>>
  }
  subjects: AnalyticsTopic[]
  topics: AnalyticsTopic[]
  activity: { date: string; attempts: number; correct: number }[]
  recent_attempts: {
    id: number
    question_id: number
    prompt: string
    skill_title: string
    is_correct: boolean
    hints_used: boolean
    solution_seen: boolean
    difficulty: number
    created_at: string
    submitted_answer: string
  }[]
  needing_attention: {
    skill_id: number
    skill_title: string
    topic_title: string
    action: ActionCode
    mastery: number | null
    status: Status
    evidence_mass: number
    explanation_short: string
  }[]
}

export interface BlindSpot {
  skill_id: number
  skill_title: string
  topic_title: string
  subject_title: string
  reason: 'weak' | 'unchecked'
  mastery: number | null
  status: Status
  evidence_mass: number
  uncertainty: number
  strength: 'high' | 'medium' | 'unknown'
  dependents_count: number
  dependents: { skill_id: number; skill_title: string }[]
  message: string
}

export interface BlindSpotsReport {
  total: number
  weak: number
  unchecked: number
  items: BlindSpot[]
}

export interface SearchResults {
  query: string
  topics: { id: number; title: string; subject_title: string }[]
  skills: { id: number; title: string; topic_id: number; topic_title: string }[]
  theory: {
    id: number
    title: string
    topic_id: number | null
    skill_id: number | null
    topic_title: string | null
    skill_title: string | null
  }[]
  files: { id: number; name: string; topic_title: string | null; skill_title: string | null }[]
  total: number
}

export interface PublicTopic {
  id: number
  slug: string | null
  title: string
  description: string
  grade: number | null
  skills: number
}

export interface PublicOverview {
  topics_total: number
  skills_total: number
  questions_total: number
  topics: PublicTopic[]
}
