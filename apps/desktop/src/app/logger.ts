export type DesktopPetLogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug' | 'trace'
export type DesktopPetLogChannel = 'app' | 'zoom' | 'layout' | 'renderer' | 'window'

type LoggerEnv = Record<string, unknown> & {
  VITE_DESKTOP_PET_LOG_LEVEL?: string | boolean
  VITE_DESKTOP_PET_LOG_CHANNELS?: string | boolean
}

type LoggerSink = Pick<Console, 'debug' | 'error' | 'info' | 'trace' | 'warn'>

type LoggerOptions = {
  env: LoggerEnv
  search: string
  sink?: LoggerSink
}

type LoggerConfig = {
  level: DesktopPetLogLevel
  channels: ReadonlySet<DesktopPetLogChannel | 'all'>
}

const LOG_LEVEL_WEIGHT: Record<DesktopPetLogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
  trace: 5,
}

const LOG_CHANNELS = new Set<DesktopPetLogChannel>([
  'app',
  'zoom',
  'layout',
  'renderer',
  'window',
])

export function parseLogConfig(env: LoggerEnv, search: string): LoggerConfig {
  const params = new URLSearchParams(search)
  const channels = parseChannels(
    firstConfiguredValue(
      env.VITE_DESKTOP_PET_LOG_CHANNELS,
      params.get('desktopPetLogs'),
      params.get('logs'),
    ),
  )
  const requestedLevel = parseLevel(
    firstConfiguredValue(
      env.VITE_DESKTOP_PET_LOG_LEVEL,
      params.get('desktopPetLogLevel'),
      params.get('logLevel'),
    ),
  )

  return {
    level: requestedLevel ?? (channels.size > 0 ? 'debug' : 'warn'),
    channels,
  }
}

export function isLogEnabled(
  config: LoggerConfig,
  level: Exclude<DesktopPetLogLevel, 'silent'>,
  channel: DesktopPetLogChannel,
): boolean {
  if (LOG_LEVEL_WEIGHT[level] > LOG_LEVEL_WEIGHT[config.level]) {
    return false
  }

  if (level === 'error' || level === 'warn') {
    return true
  }

  return config.channels.has('all') || config.channels.has(channel)
}

export function createDesktopPetLogger({ env, search, sink = console }: LoggerOptions) {
  const config = parseLogConfig(env, search)

  function write(
    level: Exclude<DesktopPetLogLevel, 'silent'>,
    channel: DesktopPetLogChannel,
    message: string,
    details?: unknown,
  ): void {
    if (!isLogEnabled(config, level, channel)) {
      return
    }

    const prefix = `[desktop-pet:${channel}] ${message}`
    if (details === undefined) {
      sink[level](prefix)
      return
    }

    sink[level](prefix, details)
  }

  return {
    config,
    isEnabled: (level: Exclude<DesktopPetLogLevel, 'silent'>, channel: DesktopPetLogChannel) => (
      isLogEnabled(config, level, channel)
    ),
    isAnyEnabled: (
      level: Exclude<DesktopPetLogLevel, 'silent'>,
      channels: DesktopPetLogChannel[],
    ) => channels.some((channel) => isLogEnabled(config, level, channel)),
    error: (channel: DesktopPetLogChannel, message: string, details?: unknown) => (
      write('error', channel, message, details)
    ),
    warn: (channel: DesktopPetLogChannel, message: string, details?: unknown) => (
      write('warn', channel, message, details)
    ),
    info: (channel: DesktopPetLogChannel, message: string, details?: unknown) => (
      write('info', channel, message, details)
    ),
    debug: (channel: DesktopPetLogChannel, message: string, details?: unknown) => (
      write('debug', channel, message, details)
    ),
    trace: (channel: DesktopPetLogChannel, message: string, details?: unknown) => (
      write('trace', channel, message, details)
    ),
  }
}

function firstConfiguredValue(
  ...values: Array<string | boolean | null | undefined>
): string | boolean | null {
  return values.find((value) => {
    if (typeof value === 'boolean') {
      return true
    }

    return value != null && value.trim() !== ''
  }) ?? null
}

function parseLevel(value: string | boolean | null): DesktopPetLogLevel | null {
  if (typeof value === 'boolean') {
    return value ? 'debug' : 'silent'
  }

  const normalized = value?.trim().toLowerCase()
  if (
    normalized === 'silent'
    || normalized === 'error'
    || normalized === 'warn'
    || normalized === 'info'
    || normalized === 'debug'
    || normalized === 'trace'
  ) {
    return normalized
  }

  return null
}

function parseChannels(value: string | boolean | null): ReadonlySet<DesktopPetLogChannel | 'all'> {
  if (typeof value === 'boolean') {
    return value ? new Set(['all']) : new Set()
  }

  const channels = new Set<DesktopPetLogChannel | 'all'>()
  for (const rawChannel of value?.split(',') ?? []) {
    const channel = rawChannel.trim().toLowerCase()
    if (channel === 'all') {
      channels.add('all')
    } else if (LOG_CHANNELS.has(channel as DesktopPetLogChannel)) {
      channels.add(channel as DesktopPetLogChannel)
    }
  }

  return channels
}

export type DesktopPetLogger = ReturnType<typeof createDesktopPetLogger>
