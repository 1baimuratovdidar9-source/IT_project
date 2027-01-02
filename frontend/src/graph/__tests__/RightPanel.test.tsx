/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { I18nProvider } from '../../i18n'
import { RightPanel } from '../RightPanel'

describe('RightPanel', () => {
  it('renders without crashing', () => {
    const t = (k: any) => k
    render(
      <I18nProvider>
        <RightPanel
          state={{ mode: 'graph', guided: { scenarioId: null, completed: [], answers: {} }, expressions: [], viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 } } as any}
          t={t}
          lang="ru"
          guidedOpen={false}
          scenario={null}
          guidedDone={0}
          exitScenario={() => {}}
          startScenario={() => {}}
          applyGuidedStep={() => {}}
          answerQuestion={() => {}}
          analysis={null}
          analysisTarget={null}
          analysisOpen={false}
          setAnalysisOpen={() => {}}
          markStep={() => {}}
        />
      </I18nProvider>,
    )
    expect(document.body).toBeTruthy()
  })
})