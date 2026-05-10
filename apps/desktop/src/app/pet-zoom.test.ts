import {
  calculateAnchoredWindowPosition,
  clampPetScale,
  petZoomSizeForScale,
  scaleFromGesture,
  scaleFromWheel,
} from './pet-zoom'

describe('pet zoom geometry', () => {
  it('maps high precision wheel deltas to continuous scale changes', () => {
    const first = scaleFromWheel(1, { deltaY: -0.5, deltaMode: 0 })
    const second = scaleFromWheel(first, { deltaY: -0.5, deltaMode: 0 })

    expect(first).toBeGreaterThan(1)
    expect(second).toBeGreaterThan(first)
    expect(second - first).toBeLessThan(0.01)
  })

  it('uses normal browser wheel direction without inverting macOS natural scrolling', () => {
    expect(scaleFromWheel(1, { deltaY: -60, deltaMode: 0 })).toBeGreaterThan(1)
    expect(scaleFromWheel(1, { deltaY: 60, deltaMode: 0 })).toBeLessThan(1)
  })

  it('normalizes line and page wheel delta modes before scaling', () => {
    expect(scaleFromWheel(1, { deltaY: -1, deltaMode: 1 })).toBeCloseTo(
      scaleFromWheel(1, { deltaY: -16, deltaMode: 0 }),
    )
    expect(scaleFromWheel(1, { deltaY: -1, deltaMode: 2 })).toBeCloseTo(
      scaleFromWheel(1, { deltaY: -340, deltaMode: 0 }),
    )
  })

  it('clamps wheel and gesture scale to the supported range', () => {
    expect(scaleFromWheel(1, { deltaY: -100_000, deltaMode: 0 })).toBe(clampPetScale(Number.POSITIVE_INFINITY))
    expect(scaleFromWheel(1, { deltaY: 100_000, deltaMode: 0 })).toBe(clampPetScale(0))
    expect(scaleFromGesture(1, 100)).toBe(clampPetScale(Number.POSITIVE_INFINITY))
    expect(scaleFromGesture(1, 0.001)).toBe(clampPetScale(0))
  })

  it('keeps the renderer backing canvas stable while the visible window scales', () => {
    expect(petZoomSizeForScale(1)).toEqual({
      canvasSize: 320,
      padding: 10,
      stageSize: 320,
      windowSize: 340,
    })

    expect(petZoomSizeForScale(1.5)).toEqual({
      canvasSize: 320,
      padding: 15,
      stageSize: 480,
      windowSize: 510,
    })
  })

  it('repositions the window so the hovered pet point stays under the cursor', () => {
    expect(
      calculateAnchoredWindowPosition({
        anchor: { x: 170, y: 120 },
        currentScale: 1,
        nextScale: 1.5,
        windowPosition: { x: 500, y: 250 },
      }),
    ).toEqual({ x: 415, y: 190 })

    expect(
      calculateAnchoredWindowPosition({
        anchor: { x: 170, y: 120 },
        currentScale: 1,
        nextScale: 0.75,
        windowPosition: { x: 500, y: 250 },
      }),
    ).toEqual({ x: 543, y: 280 })
  })

  it('leaves the window position alone if the current scale is invalid', () => {
    expect(
      calculateAnchoredWindowPosition({
        anchor: { x: 170, y: 120 },
        currentScale: 0,
        nextScale: 1.5,
        windowPosition: { x: 500, y: 250 },
      }),
    ).toEqual({ x: 500, y: 250 })
  })
})
