/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { GraphSaveModal } from '../GraphSaveModal'

describe('GraphSaveModal', () => {
  it('renders without crashing', () => {
    const t = (k: any) => k
    render(
      <I18nProvider>
        <GraphSaveModal
          t={t}
          saveName="test"
          setSaveName={() => {}}
          state={{ mode: 'graph', guided: { scenarioId: null, completed: [], answers: {} }, expressions: [], viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 } } as any}
          confirmSave={vi.fn()}
          onClose={() => {}}
        />
      </I18nProvider>,
    )
    expect(document.body).toBeTruthy()
  })
})
