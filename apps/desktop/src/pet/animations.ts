export const ATLAS_COLUMNS = 8
export const ATLAS_ROWS = 9
export const ATLAS_WIDTH = 1536
export const ATLAS_HEIGHT = 1872
export const CELL_WIDTH = 192
export const CELL_HEIGHT = 208

export const CODEX_ANIMATION_ROWS = {
  idle: { row: 0, columns: [0, 1, 2, 3, 4, 5], durations: [280, 110, 110, 140, 140, 320] },
  'running-right': { row: 1, columns: [0, 1, 2, 3, 4, 5, 6, 7], durations: [120, 120, 120, 120, 120, 120, 120, 220] },
  'running-left': { row: 2, columns: [0, 1, 2, 3, 4, 5, 6, 7], durations: [120, 120, 120, 120, 120, 120, 120, 220] },
  waving: { row: 3, columns: [0, 1, 2, 3], durations: [140, 140, 140, 280] },
  jumping: { row: 4, columns: [0, 1, 2, 3, 4], durations: [140, 140, 140, 140, 280] },
  failed: { row: 5, columns: [0, 1, 2, 3, 4, 5, 6, 7], durations: [140, 140, 140, 140, 140, 140, 140, 240] },
  waiting: { row: 6, columns: [0, 1, 2, 3, 4, 5], durations: [150, 150, 150, 150, 150, 260] },
  running: { row: 7, columns: [0, 1, 2, 3, 4, 5], durations: [120, 120, 120, 120, 120, 220] },
  review: { row: 8, columns: [0, 1, 2, 3, 4, 5], durations: [150, 150, 150, 150, 150, 280] },
} as const

export type CodexAnimation = keyof typeof CODEX_ANIMATION_ROWS

export function validateAtlasDimensions(width: number, height: number): boolean {
  return width === ATLAS_WIDTH && height === ATLAS_HEIGHT
}
