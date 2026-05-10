import {
  createDesktopPetLogger,
  isLogEnabled,
  parseLogConfig,
  type DesktopPetLogChannel,
} from './logger'

describe('desktop pet logger config', () => {
  it('keeps observation logs off by default while preserving warnings', () => {
    const config = parseLogConfig({}, '')

    expect(isLogEnabled(config, 'debug', 'zoom')).toBe(false)
    expect(isLogEnabled(config, 'info', 'layout')).toBe(false)
    expect(isLogEnabled(config, 'warn', 'app')).toBe(true)
    expect(isLogEnabled(config, 'error', 'renderer')).toBe(true)
  })

  it('enables selected channels from explicit environment config', () => {
    const config = parseLogConfig({
      VITE_DESKTOP_PET_LOG_LEVEL: 'debug',
      VITE_DESKTOP_PET_LOG_CHANNELS: 'zoom, renderer',
    }, '')

    expect(isLogEnabled(config, 'debug', 'zoom')).toBe(true)
    expect(isLogEnabled(config, 'debug', 'renderer')).toBe(true)
    expect(isLogEnabled(config, 'debug', 'layout')).toBe(false)
  })

  it('allows query parameters to enable focused observation without code edits', () => {
    const config = parseLogConfig({}, '?desktopPetLogs=layout,window')

    expect(config.level).toBe('debug')
    expect(isLogEnabled(config, 'debug', 'layout')).toBe(true)
    expect(isLogEnabled(config, 'debug', 'window')).toBe(true)
    expect(isLogEnabled(config, 'debug', 'renderer')).toBe(false)
  })

  it('supports an all-channel trace mode for short debugging runs', () => {
    const config = parseLogConfig({}, '?desktopPetLogLevel=trace&desktopPetLogs=all')
    const levels = ['error', 'warn', 'info', 'debug', 'trace'] as const
    const channels: DesktopPetLogChannel[] = ['app', 'zoom', 'layout', 'renderer', 'window']

    expect(levels.every((level) => channels.every((channel) => isLogEnabled(config, level, channel)))).toBe(true)
  })

  it('can suppress existing warning logs through configuration', () => {
    const sink = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      trace: vi.fn(),
      warn: vi.fn(),
    }
    const logger = createDesktopPetLogger({
      env: { VITE_DESKTOP_PET_LOG_LEVEL: 'silent' },
      search: '',
      sink,
    })

    logger.warn('app', 'hidden warning')
    logger.error('app', 'hidden error')

    expect(sink.warn).not.toHaveBeenCalled()
    expect(sink.error).not.toHaveBeenCalled()
  })

  it('writes structured messages only for enabled channels and levels', () => {
    const sink = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      trace: vi.fn(),
      warn: vi.fn(),
    }
    const logger = createDesktopPetLogger({
      env: {
        VITE_DESKTOP_PET_LOG_LEVEL: 'trace',
        VITE_DESKTOP_PET_LOG_CHANNELS: 'zoom',
      },
      search: '',
      sink,
    })

    logger.debug('zoom', 'zoom sample', { scale: 0.75 })
    logger.info('layout', 'layout sample')
    logger.trace('zoom', 'trace sample')

    expect(logger.isEnabled('debug', 'zoom')).toBe(true)
    expect(logger.isAnyEnabled('debug', ['layout', 'renderer'])).toBe(false)
    expect(sink.debug).toHaveBeenCalledWith('[desktop-pet:zoom] zoom sample', { scale: 0.75 })
    expect(sink.info).not.toHaveBeenCalled()
    expect(sink.trace).toHaveBeenCalledWith('[desktop-pet:zoom] trace sample')
  })

  it('treats boolean config as an explicit on/off switch', () => {
    expect(parseLogConfig({ VITE_DESKTOP_PET_LOG_LEVEL: true }, '').level).toBe('debug')
    expect(parseLogConfig({ VITE_DESKTOP_PET_LOG_CHANNELS: true }, '').channels.has('all')).toBe(true)
    expect(parseLogConfig({ VITE_DESKTOP_PET_LOG_CHANNELS: false }, '').channels.size).toBe(0)
  })

  it('ignores unknown levels and channels instead of enabling accidental logs', () => {
    const config = parseLogConfig({
      VITE_DESKTOP_PET_LOG_LEVEL: 'verbose',
      VITE_DESKTOP_PET_LOG_CHANNELS: 'unknown,zoom',
    }, '')

    expect(config.level).toBe('debug')
    expect(isLogEnabled(config, 'debug', 'zoom')).toBe(true)
    expect(isLogEnabled(config, 'debug', 'layout')).toBe(false)
  })
})
