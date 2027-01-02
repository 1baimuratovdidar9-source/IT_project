import { describe, it, expect } from 'vitest'
import { buildInitialState, applyScenario } from '../state'

describe('graph state', () => {
  it('builds initial state', () => {
    const params = new URLSearchParams()
    const initial = buildInitialState(params, 'ru')
    expect(initial.state.expressions.length).toBeGreaterThan(0)
  })
  it('applies scenario', () => {
    const params = new URLSearchParams()
    const initial = buildInitialState(params, 'ru')
    const next = applyScenario(initial.state, 'linear', 'ru')
    expect(next).toBeTruthy()
  })
})
