import { invoke } from '@tauri-apps/api/core'

type ForwardedLogLevel = 'debug' | 'error' | 'info' | 'trace' | 'warn'
type LogSink = Pick<Console, ForwardedLogLevel>

export function createTauriLogSink(baseSink: LogSink = console): LogSink {
  return {
    debug: (...args: unknown[]) => write('debug', baseSink, args),
    error: (...args: unknown[]) => write('error', baseSink, args),
    info: (...args: unknown[]) => write('info', baseSink, args),
    trace: (...args: unknown[]) => write('trace', baseSink, args),
    warn: (...args: unknown[]) => write('warn', baseSink, args),
  }
}

export function serializeLogDetails(details: unknown): string | undefined {
  if (details === undefined) {
    return undefined
  }

  try {
    return JSON.stringify(details)
  } catch {
    return '[unserializable log details]'
  }
}

function write(level: ForwardedLogLevel, baseSink: LogSink, args: unknown[]): void {
  baseSink[level](...args)

  if (!isTauriEnvironment()) {
    return
  }

  const [message, details] = args
  void invoke('write_frontend_log', {
    details: serializeLogDetails(details),
    level,
    message: String(message),
  }).catch((error) => {
    baseSink.warn('[desktop-pet:app] failed to forward frontend log', error)
  })
}

function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}
