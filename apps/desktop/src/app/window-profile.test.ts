/// <reference types="node" />

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type TauriWindowConfig = {
  acceptFirstMouse?: boolean
  alwaysOnTop?: boolean
  decorations?: boolean
  height?: number
  label: string
  title?: string
  maxHeight?: number
  maxWidth?: number
  minHeight?: number
  minWidth?: number
  resizable?: boolean
  shadow?: boolean
  transparent?: boolean
  visible?: boolean
  width?: number
}

type TauriConfig = {
  app: {
    windows: TauriWindowConfig[]
  }
}

type TauriCapability = {
  permissions: string[]
}

function readTauriConfig(): TauriConfig {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8'),
  ) as TauriConfig
}

function readDefaultCapability(): TauriCapability {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), 'src-tauri/capabilities/default.json'), 'utf8'),
  ) as TauriCapability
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
      maxHeight: 760,
      maxWidth: 760,
      minHeight: 220,
      minWidth: 220,
      resizable: false,
      shadow: false,
      transparent: true,
    })
  })

  it('defines a hidden manager window for pet and Agent administration', () => {
    const managerWindow = readTauriConfig().app.windows.find((window) => window.label === 'manager')

    expect(managerWindow).toMatchObject({
      decorations: false,
      height: 760,
      resizable: true,
      title: 'Agent2Pet Manager',
      shadow: false,
      transparent: true,
      visible: false,
      width: 1180,
    })
  })

  it('allows native window operations required for anchored zoom', () => {
    expect(readDefaultCapability().permissions).toEqual(
      expect.arrayContaining([
        'core:window:allow-hide',
        'core:window:allow-minimize',
        'core:window:allow-outer-position',
        'core:window:allow-scale-factor',
        'core:window:allow-get-all-windows',
        'core:window:allow-set-focus',
        'core:window:allow-set-position',
        'core:window:allow-set-size',
        'core:window:allow-show',
        'core:window:allow-start-dragging',
        'core:window:allow-toggle-maximize',
      ]),
    )
  })
})
