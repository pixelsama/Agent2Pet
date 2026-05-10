import { createTauriLogSink, serializeLogDetails } from './tauri-log-sink'

describe('serializeLogDetails', () => {
  it('keeps undefined details absent', () => {
    expect(serializeLogDetails(undefined)).toBeUndefined()
  })

  it('serializes structured details for file logs', () => {
    expect(serializeLogDetails({ scale: 0.65, channel: 'zoom' })).toBe(
      '{"scale":0.65,"channel":"zoom"}',
    )
  })

  it('falls back safely for circular data', () => {
    const value: { self?: unknown } = {}
    value.self = value

    expect(serializeLogDetails(value)).toBe('[unserializable log details]')
  })

  it('forwards every level to the provided base sink outside Tauri', () => {
    const baseSink = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      trace: vi.fn(),
      warn: vi.fn(),
    }
    const sink = createTauriLogSink(baseSink)

    sink.debug('debug message')
    sink.error('error message')
    sink.info('info message')
    sink.trace('trace message')
    sink.warn('warn message')

    expect(baseSink.debug).toHaveBeenCalledWith('debug message')
    expect(baseSink.error).toHaveBeenCalledWith('error message')
    expect(baseSink.info).toHaveBeenCalledWith('info message')
    expect(baseSink.trace).toHaveBeenCalledWith('trace message')
    expect(baseSink.warn).toHaveBeenCalledWith('warn message')
  })
})
