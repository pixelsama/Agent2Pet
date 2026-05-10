import { resolveAppViewMode } from './view-mode'

describe('resolveAppViewMode', () => {
  it('uses the pet view by default', () => {
    expect(resolveAppViewMode('')).toBe('pet')
    expect(resolveAppViewMode('?view=pet')).toBe('pet')
  })

  it('uses the manager view when requested explicitly', () => {
    expect(resolveAppViewMode('?view=manager')).toBe('manager')
  })
})
