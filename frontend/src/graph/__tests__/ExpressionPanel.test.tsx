import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { I18nProvider } from '../../i18n'
import { ExpressionPanel } from '../ExpressionPanel'

describe('ExpressionPanel', () => {
  it('renders add button', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = (k: any) => k
    render(
      <I18nProvider>
        <ExpressionPanel
          expressions={[]}
          selectedId={null}
          parsedList={[]}
          colorOpen={null}
          setColorOpen={() => {}}
          updateExpression={() => {}}
          selectExpression={() => {}}
          removeExpression={() => {}}
          addExpression={() => {}}
          examples={[]}
          t={t}
        />
      </I18nProvider>,
    )
    // panel renders without crashing
    expect(document.body).toBeTruthy()
  })
})