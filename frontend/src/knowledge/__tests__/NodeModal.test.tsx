import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { NodeModal } from '../NodeModal'

describe('NodeModal', () => {
  it('renders title and input', () => {
    const state = { title: 'Edit', withDescription: true, initialTitle: 'T', initialDescription: 'D', submit: vi.fn() }
    render(
      <I18nProvider>
        <NodeModal state={state} error="" busy={false} onClose={() => {}} onSubmit={() => {}} />
      </I18nProvider>,
    )
    expect(screen.getByText('Edit')).toBeInTheDocument()
    expect(screen.getByDisplayValue('T')).toBeInTheDocument()
  })
})
