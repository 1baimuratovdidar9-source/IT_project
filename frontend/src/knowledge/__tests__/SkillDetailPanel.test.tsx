/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { I18nProvider } from '../../i18n'
import { MemoryRouter } from 'react-router-dom'
import { SkillDetailPanel } from '../SkillDetailPanel'

describe('SkillDetailPanel', () => {
  it('renders without crashing when loading', () => {
    const t = (k: any) => k
    render(
      <MemoryRouter>
        <I18nProvider>
          <SkillDetailPanel detail={null} detailLoading={true} closeDetail={() => {}} t={t} locale="ru" skillFiles={[]} setError={() => {}} openSkill={() => {}} />
        </I18nProvider>
      </MemoryRouter>,
    )
    expect(document.body).toBeTruthy()
  })
})
