import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { Katex } from '../katex'

describe('Katex', () => {
  it('renders tex', () => {
    const { container } = render(<Katex tex="x^2" />)
    expect(container.textContent).toContain('x')
  })
})
