import { isDebugOverlayEnabled } from './display-mode'

describe('isDebugOverlayEnabled', () => {
  it('keeps normal mode as the default, even during dev builds', () => {
    expect(isDebugOverlayEnabled({ DEV: true }, '')).toBe(false)
    expect(isDebugOverlayEnabled({}, '')).toBe(false)
  })

  it('enables debug overlay from an explicit environment flag', () => {
    expect(isDebugOverlayEnabled({ VITE_DESKTOP_PET_DEBUG: '1' }, '')).toBe(true)
    expect(isDebugOverlayEnabled({ VITE_DESKTOP_PET_DEBUG: 'true' }, '')).toBe(true)
  })

  it('enables debug overlay from the URL query string', () => {
    expect(isDebugOverlayEnabled({}, '?debug=1')).toBe(true)
    expect(isDebugOverlayEnabled({}, '?desktopPetDebug=true')).toBe(true)
  })
})
