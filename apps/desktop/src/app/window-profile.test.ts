/// <reference types="node" />

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type TauriWindowConfig = {
  acceptFirstMouse?: boolean
  alwaysOnTop?: boolean
  decorations?: boolean
  label: string
  resizable?: boolean
  shadow?: boolean
  transparent?: boolean
}

type TauriConfig = {
  app: {
    windows: TauriWindowConfig[]
  }
}

function readTauriConfig(): TauriConfig {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8'),
  ) as TauriConfig
}

describe('Tauri window profile', () => {
  it('lets the pet receive the first click while the window is inactive', () => {
    const mainWindow = readTauriConfig().app.windows.find((window) => window.label === 'main')

    expect(mainWindow?.acceptFirstMouse).toBe(true)
  })

  it('keeps the desktop pet window transparent and non-resizable', () => {
    const mainWindow = readTauriConfig().app.windows.find((window) => window.label === 'main')

    expect(mainWindow).toMatchObject({
      alwaysOnTop: true,
      decorations: false,
      resizable: false,
      shadow: false,
      transparent: true,
    })
  })
})
