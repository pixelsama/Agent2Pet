// @ts-nocheck

const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_PORT = '7788'
const DEFAULT_SOURCE = 'agent-pet-cli'
const DEFAULT_TIMEOUT_MS = 5000

const COMMAND_EVENTS = new Map([
  ['idle', 'idle'],
  ['start', 'task_started'],
  ['task-started', 'task_started'],
  ['progress', 'task_progress'],
  ['task-progress', 'task_progress'],
  ['wait', 'waiting_user'],
  ['waiting', 'waiting_user'],
  ['waiting-user', 'waiting_user'],
  ['finish', 'task_finished'],
  ['task-finished', 'task_finished'],
  ['success', 'success'],
  ['error', 'error'],
  ['heartbeat', 'heartbeat'],
])

/** Commands that talk to /register or /register/status instead of /event. */
const REGISTER_COMMANDS = new Set(['register', 'register-status'])

const VALUE_OPTIONS = new Set([
  '--agent-type',
  '--event',
  '--host',
  '--metadata',
  '--message',
  '--mood',
  '--name',
  '--permissions',
  '--port',
  '--priority',
  '--progress',
  '--session-id',
  '--source',
  '--stage',
  '--task-id',
  '--timeout-ms',
  '--token',
  '--url',
])

const FLAG_OPTIONS = new Set(['--dry-run', '--help', '--no-timestamp', '--requires-user', '--version'])

export function parseCliArgs(argv) {
  if (argv.length === 0) {
    return { command: 'help', options: { help: true } }
  }

  const [command, ...rest] = argv
  if (command === '--help' || command === '-h') {
    return { command: 'help', options: { help: true } }
  }
  if (command === '--version') {
    return { command: 'version', options: { version: true } }
  }

  const options = {}

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]

    if (arg === '-h') {
      options.help = true
      continue
    }

    if (arg === '-m') {
      options.message = readOptionValue(rest, (index += 1), '-m')
      continue
    }

    if (FLAG_OPTIONS.has(arg)) {
      options[toOptionKey(arg)] = true
      continue
    }

    if (VALUE_OPTIONS.has(arg)) {
      options[toOptionKey(arg)] = readOptionValue(rest, (index += 1), arg)
      continue
    }

    throw new Error(`unknown option: ${arg}`)
  }

  validateParsedOptions(command, options)

  return { command, options }
}

export function buildEventPayload(parsed, runtime = {}) {
  const event = eventForCommand(parsed.command, parsed.options)
  const options = parsed.options
  const source = options.source ?? runtime.env?.AGENT_PET_SOURCE ?? DEFAULT_SOURCE
  const payload = {
    version: '1.0',
    source,
    event,
  }

  assignIfPresent(payload, 'session_id', options.sessionId)
  assignIfPresent(payload, 'task_id', options.taskId)
  assignIfPresent(payload, 'stage', options.stage)
  assignIfPresent(payload, 'message', options.message)
  assignIfPresent(payload, 'mood', options.mood)
  assignIfPresent(payload, 'progress', options.progress)
  assignIfPresent(payload, 'requires_user', options.requiresUser)
  assignIfPresent(payload, 'priority', options.priority)

  if (!options.noTimestamp) {
    payload.timestamp = runtime.now?.() ?? new Date().toISOString()
  }

  if (options.metadata !== undefined) {
    payload.metadata = options.metadata
  }

  return payload
}

export function buildRegisterPayload(parsed, runtime = {}) {
  const options = parsed.options
  const source = options.source ?? runtime.env?.AGENT_PET_SOURCE ?? DEFAULT_SOURCE
  const payload = { source }

  if (options.name) payload.name = options.name
  if (options.agentType) payload.agent_type = options.agentType
  if (options.permissions) {
    payload.permissions = options.permissions
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
  }

  return payload
}

export function createEventRequest(parsed, runtime = {}) {
  const payload = buildEventPayload(parsed, runtime)
  const token = parsed.options.token ?? runtime.env?.DESKTOP_PET_EVENT_TOKEN
  const headers = {
    'Content-Type': 'application/json',
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  return {
    url: eventUrl(parsed.options),
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  }
}

export function createRegisterRequest(parsed, runtime = {}) {
  const payload = buildRegisterPayload(parsed, runtime)
  const token = parsed.options.token ?? runtime.env?.DESKTOP_PET_EVENT_TOKEN
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  return {
    url: registerUrl(parsed.options),
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  }
}

export function createRegisterStatusRequest(parsed, runtime = {}) {
  const options = parsed.options
  const source = options.source ?? runtime.env?.AGENT_PET_SOURCE ?? DEFAULT_SOURCE
  const base = registerUrl(options)
  // Replace /register with /register/status
  const url = base.replace(/\/register$/, '/register/status') + `?source=${encodeURIComponent(source)}`
  const token = options.token ?? runtime.env?.DESKTOP_PET_EVENT_TOKEN
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`

  return {
    url,
    init: {
      method: 'GET',
      headers,
    },
  }
}

export async function runAgentPetCli(argv, runtime = {}) {
  const stdout = runtime.stdout ?? console.log
  const stderr = runtime.stderr ?? console.error

  try {
    const parsed = parseCliArgs(argv)

    if (parsed.options.version) {
      stdout('agent-pet-cli 1.0.0')
      return 0
    }

    if (parsed.options.help || parsed.command === 'help') {
      stdout(helpText())
      return 0
    }

    // ── register ──────────────────────────────────────────────────────────────
    if (parsed.command === 'register') {
      const payload = buildRegisterPayload(parsed, runtime)

      if (parsed.options.dryRun) {
        stdout(JSON.stringify(payload, null, 2))
        return 0
      }

      const request = createRegisterRequest(parsed, runtime)
      const response = await fetchWithTimeout(request.url, request.init, parsed.options.timeoutMs, runtime)
      const body = await safeJson(response)

      if (!response.ok || body?.success === false) {
        stderr(formatError(response.status, body))
        return 1
      }

      stdout(formatRegisterSuccess(body))
      return 0
    }

    // ── register-status ───────────────────────────────────────────────────────
    if (parsed.command === 'register-status') {
      const request = createRegisterStatusRequest(parsed, runtime)
      const response = await fetchWithTimeout(request.url, request.init, parsed.options.timeoutMs, runtime)
      const body = await safeJson(response)

      if (!response.ok || body?.success === false) {
        stderr(formatError(response.status, body))
        return 1
      }

      stdout(formatRegisterStatusSuccess(body))
      return 0
    }

    // ── regular event commands ────────────────────────────────────────────────
    const payload = buildEventPayload(parsed, runtime)

    if (parsed.options.dryRun) {
      stdout(JSON.stringify(payload, null, 2))
      return 0
    }

    const request = createEventRequest(parsed, runtime)
    const response = await fetchWithTimeout(request.url, request.init, parsed.options.timeoutMs, runtime)
    const body = await safeJson(response)

    if (!response.ok || body?.success === false) {
      stderr(formatError(response.status, body))
      return 1
    }

    stdout(formatSuccess(body))
    return 0
  } catch (error) {
    stderr(error instanceof Error ? error.message : String(error))
    return 1
  }
}

export function helpText() {
  return `Usage: agent-pet <command> [options]

Commands:
  register             Register this agent with the pet (awaits approval)
  register-status      Query registration status for a source
  idle                 Set pet to idle
  start                Send task_started
  progress             Send task_progress
  wait | waiting       Send waiting_user
  finish               Send task_finished
  success              Send success
  error                Send error
  heartbeat            Keep the current active state fresh
  send --event <type>  Send a protocol event directly

Aliases:
  task-started, task-progress, waiting-user, task-finished

Options:
  --source <name>        Agent source / unique ID (default AGENT_PET_SOURCE or agent-pet-cli)
  --name <name>          Agent display name (register only)
  --agent-type <type>    Agent type, e.g. "Coding Agent" (register only)
  --permissions <list>   Comma-separated permission list (register only)
  --session-id <id>      Session identifier
  --task-id <id>         Task identifier
  -m, --message <text>   Speech bubble message
  --stage <stage>        planning/thinking/searching/reading/coding/writing/reviewing/testing/building/waiting/done/failed
  --mood <mood>          calm/focused/happy/urgent/concerned
  --progress <0..1>      Progress value
  --requires-user        Mark the event as needing user input
  --priority <level>     low/normal/high
  --metadata <json>      JSON object metadata
  --token <token>        Bearer token, default DESKTOP_PET_EVENT_TOKEN
  --host <host>          Event host, default 127.0.0.1
  --port <port>          Event port, default 7788
  --url <url>            Full endpoint URL (overrides host/port for /event; for register commands the path is replaced automatically)
  --timeout-ms <ms>      Request timeout, default 5000
  --dry-run              Print payload without sending
  --no-timestamp         Do not add timestamp
  -h, --help             Show help`
}

function eventForCommand(command, options) {
  if (command === 'send') {
    if (!options.event) {
      throw new Error('send requires --event <event>')
    }

    return options.event
  }

  const event = COMMAND_EVENTS.get(command)
  if (!event) {
    throw new Error(`unknown command: ${command}`)
  }

  return event
}

function validateParsedOptions(command, options) {
  if (options.progress !== undefined) {
    const progress = Number(options.progress)
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new Error('progress must be a number between 0 and 1')
    }
    options.progress = progress
  }

  if (options.metadata !== undefined) {
    options.metadata = parseMetadata(options.metadata)
  }

  if (options.timeoutMs !== undefined) {
    const timeoutMs = Number(options.timeoutMs)
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
      throw new Error('timeout-ms must be a positive integer')
    }
    options.timeoutMs = timeoutMs
  }

  if (options.port !== undefined && !/^\d+$/.test(options.port)) {
    throw new Error('port must be a numeric TCP port')
  }

  if (command === 'send' && !options.event) {
    throw new Error('send requires --event <event>')
  }

  // register / register-status require a source
  if (REGISTER_COMMANDS.has(command) && options.source !== undefined && options.source.trim() === '') {
    throw new Error('--source must not be empty')
  }
}

function parseMetadata(value) {
  let parsed

  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('metadata must be valid JSON')
  }

  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('metadata must be a JSON object')
  }

  return parsed
}

function readOptionValue(args, index, option) {
  const value = args[index]

  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${option} requires a value`)
  }

  return value
}

function toOptionKey(option) {
  return option
    .replace(/^--/, '')
    .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
}

function assignIfPresent(target, key, value) {
  if (value !== undefined) {
    target[key] = value
  }
}

function baseUrl(options) {
  if (options.url) {
    return options.url
  }
  const host = options.host ?? DEFAULT_HOST
  const port = options.port ?? DEFAULT_PORT
  return `http://${host}:${port}`
}

function eventUrl(options) {
  if (options.url) {
    return options.url
  }
  return `${baseUrl(options)}/event`
}

function registerUrl(options) {
  if (options.url) {
    // Strip any trailing path from a custom URL so we can append /register.
    const base = options.url.replace(/\/[^/]*$/, '')
    return `${base}/register`
  }
  return `${baseUrl(options)}/register`
}

async function fetchWithTimeout(url, init, timeoutMs = DEFAULT_TIMEOUT_MS, runtime = {}) {
  const fetchImpl = runtime.fetch ?? globalThis.fetch

  if (!fetchImpl) {
    throw new Error('fetch is not available in this Node.js runtime')
  }

  const AbortControllerImpl = runtime.AbortController ?? globalThis.AbortController
  const controller = AbortControllerImpl ? new AbortControllerImpl() : undefined
  const timeout = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : undefined

  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller?.signal,
    })
  } finally {
    if (timeout) {
      clearTimeout(timeout)
    }
  }
}

async function safeJson(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

function formatSuccess(body) {
  if (body?.state && body?.animation) {
    return `sent: ${body.state}/${body.animation}`
  }

  return 'sent'
}

function formatRegisterSuccess(body) {
  if (body?.status && body?.agent_id) {
    return `register: ${body.agent_id} → ${body.status} (${body.message ?? ''})`
  }
  return 'registered'
}

function formatRegisterStatusSuccess(body) {
  if (body?.status && body?.agent_id) {
    return `status: ${body.agent_id} → ${body.status} (${body.message ?? ''})`
  }
  return 'ok'
}

function formatError(status, body) {
  const message = body?.error?.message ?? body?.message ?? 'request failed'

  return `event rejected (${status}): ${message}`
}
