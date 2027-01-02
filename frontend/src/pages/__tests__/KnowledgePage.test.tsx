/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { I18nProvider } from '../../i18n'
import { ToastProvider } from '../../ui'

vi.mock('../../api', () => ({
  api: vi.fn().mockResolvedValue({ subjects: [], summary: {} }),
  apiDownload: vi.fn(),
}))

describe('KnowledgePage', () => {
  it('renders without crashing', async () => {
    const { default: KnowledgePage } = await import('../KnowledgePage')
    render(
      <MemoryRouter>
        <I18nProvider>
          <ToastProvider>
            <KnowledgePage />
          </ToastProvider>
        </I18nProvider>
      </MemoryRouter>,
    )
    expect(document.body).toBeTruthy()
  })
})
