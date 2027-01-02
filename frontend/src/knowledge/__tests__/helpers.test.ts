import { describe, it, expect } from 'vitest'
import { chipClass } from '../helpers'

describe('chipClass', () => {
  it('returns active classes when active', () => {
    expect(chipClass(true)).toContain('border-accent-text')
  })
  it('returns hover classes when inactive', () => {
    expect(chipClass(false)).toContain('hover:border-border-strong')
  })
})
