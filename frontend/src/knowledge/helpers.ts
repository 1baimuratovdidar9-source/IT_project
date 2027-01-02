import { useState, useEffect } from 'react'
import type { Status } from '../types'

export function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 901px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 901px)')
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return wide
}

export const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

export type NodeKind = 'subject' | 'topic' | 'concept' | 'group' | 'skill'

export const ENDPOINT: Record<NodeKind, string> = {
  subject: 'subjects',
  topic: 'topics',
  concept: 'concepts',
  group: 'skill-groups',
  skill: 'skills',
}

export function chipClass(active: boolean): string {
  return `chip chip-sm cursor-pointer transition max-[900px]:min-h-[40px] ${active ? 'border-accent-text bg-accent-soft text-accent-text' : 'hover:border-border-strong hover:text-text'}`
}
