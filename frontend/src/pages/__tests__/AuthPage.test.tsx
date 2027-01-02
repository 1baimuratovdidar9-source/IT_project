/* eslint-disable @typescript-eslint/no-explicit-any */
import { render } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { I18nProvider } from '../../i18n'
import { AuthProvider } from '../../auth'

vi.mock('../../api', () => ({
  api: vi.fn().mockRejectedValue(new Error('unauth')),
  apiDownload: vi.fn(),
}))

describe('AuthPage', () => {
  it('renders without crashing', async () => {
    const { default: AuthPage } = await import('../AuthPage')
    render(
      <MemoryRouter>
        <I18nProvider>
          <AuthProvider>
            <AuthPage />
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>,
    )
    expect(document.body).toBeTruthy()
  })
})
