/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { SkillRow } from '../SkillRow'

describe('SkillRow', () => {
  it('renders without crashing', () => {
    const t = (k: any) => k
    const skill = {
      id: 1,
      title: 'Skill',
      verified_questions: 1,
      own_questions: 0,
      state: { attempts_count: 0, mastery: null, status: 'UNASSESSED', correct_count: 0, evidence_mass: 0, uncertainty: 0, model_version: 'v1', sufficiency: 'low' },
      is_blind_spot: false,
    } as any
    render(
      <I18nProvider>
        <SkillRow skill={skill} editable={true} t={t} openSkill={() => {}} askRename={() => {}} askDelete={() => {}} />
      </I18nProvider>,
    )
    expect(document.body).toBeTruthy()
  })
})
