type WheelDeltaInput = {
  deltaMode: number
  deltaY: number
}

type Point = {
  x: number
  y: number
}

type AnchoredWindowPositionInput = {
  anchor: Point
  currentScale: number
  nextScale: number
  windowPosition: Point
}

const DOM_DELTA_LINE = 1
const DOM_DELTA_PAGE = 2

export const PET_ZOOM = {
  baseCanvasSize: 320,
  basePadding: 10,
  baseWindowSize: 340,
  lineDeltaPixels: 16,
  maxScale: 2.2,
  minScale: 0.65,
  pageDeltaPixels: 340,
  wheelSensitivity: 0.002,
} as const

export function clampPetScale(scale: number): number {
  if (!Number.isFinite(scale)) {
    return scale > 0 ? PET_ZOOM.maxScale : PET_ZOOM.minScale
  }

  return Math.min(PET_ZOOM.maxScale, Math.max(PET_ZOOM.minScale, scale))
}

export function scaleFromWheel(currentScale: number, input: WheelDeltaInput): number {
  const pixelDelta = normalizeWheelDelta(input)
  const nextScale = currentScale * Math.exp(-pixelDelta * PET_ZOOM.wheelSensitivity)

  return clampPetScale(nextScale)
}

export function scaleFromGesture(startScale: number, gestureScale: number): number {
  return clampPetScale(startScale * gestureScale)
}

export function petZoomSizeForScale(scale: number): {
  canvasSize: number
  padding: number
  stageSize: number
  windowSize: number
} {
  const clampedScale = clampPetScale(scale)
  const stageSize = Math.round(PET_ZOOM.baseCanvasSize * clampedScale)

  return {
    canvasSize: PET_ZOOM.baseCanvasSize,
    padding: Math.round(PET_ZOOM.basePadding * clampedScale),
    stageSize,
    windowSize: Math.round(PET_ZOOM.baseWindowSize * clampedScale),
  }
}

export function calculateAnchoredWindowPosition({
  anchor,
  currentScale,
  nextScale,
  windowPosition,
}: AnchoredWindowPositionInput): Point {
  if (currentScale <= 0) {
    return windowPosition
  }

  const scaleRatio = nextScale / currentScale

  return {
    x: Math.round(windowPosition.x + anchor.x * (1 - scaleRatio)),
    y: Math.round(windowPosition.y + anchor.y * (1 - scaleRatio)),
  }
}

function normalizeWheelDelta({ deltaMode, deltaY }: WheelDeltaInput): number {
  if (deltaMode === DOM_DELTA_LINE) {
    return deltaY * PET_ZOOM.lineDeltaPixels
  }

  if (deltaMode === DOM_DELTA_PAGE) {
    return deltaY * PET_ZOOM.pageDeltaPixels
  }

  return deltaY
}
