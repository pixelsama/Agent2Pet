import {
  buildEventPayload,
  buildRegisterPayload,
  createEventRequest,
  createRegisterRequest,
  createRegisterStatusRequest,
  parseCliArgs,
  runAgentPetCli,
} from './agent-pet-cli.mjs'

describe('agent-pet CLI', () => {
  it('builds a task_started payload from the start command', () => {
    const parsed = parseCliArgs([
      'start',
      '--source',
      'codex',
      '--session-id',
      'session-1',
      '--task-id',
      'task-1',
      '--message',
      '收到任务',
      '--metadata',
      '{"branch":"main"}',
    ])

    expect(buildEventPayload(parsed, { now: () => '2026-05-10T10:00:00.000Z' })).toEqual({
      version: '1.0',
      source: 'codex',
      event: 'task_started',
      session_id: 'session-1',
      task_id: 'task-1',
      message: '收到任务',
      timestamp: '2026-05-10T10:00:00.000Z',
      metadata: {
        branch: 'main',
      },
    })
  })

  it('builds progress payloads with stage, progress, mood, and waiting flag', () => {
    const parsed = parseCliArgs([
      'progress',
      '--stage',
      'coding',
      '--progress',
      '0.42',
      '--mood',
      'focused',
      '--requires-user',
      '--no-timestamp',
    ])

    expect(buildEventPayload(parsed)).toEqual({
      version: '1.0',
      source: 'agent-pet-cli',
      event: 'task_progress',
      stage: 'coding',
      mood: 'focused',
      progress: 0.42,
      requires_user: true,
    })
  })

  it('supports protocol-shaped aliases for direct Agent integration', () => {
    expect(buildEventPayload(parseCliArgs(['task-started', '--no-timestamp'])).event).toBe(
      'task_started',
    )
    expect(buildEventPayload(parseCliArgs(['task-progress', '--no-timestamp'])).event).toBe(
      'task_progress',
    )
    expect(buildEventPayload(parseCliArgs(['waiting-user', '--no-timestamp'])).event).toBe(
      'waiting_user',
    )
    expect(buildEventPayload(parseCliArgs(['task-finished', '--no-timestamp'])).event).toBe(
      'task_finished',
    )
    expect(buildEventPayload(parseCliArgs(['wait', '--no-timestamp'])).event).toBe('waiting_user')
    expect(buildEventPayload(parseCliArgs(['finish', '--no-timestamp'])).event).toBe(
      'task_finished',
    )
  })

  it('creates a local event request with bearer token support', () => {
    const parsed = parseCliArgs([
      'success',
      '--message',
      '完成了',
      '--port',
      '7799',
      '--token',
      'cli-token',
    ])

    expect(
      createEventRequest(parsed, {
        env: { DESKTOP_PET_EVENT_TOKEN: 'secret-token' },
        now: () => '2026-05-10T10:00:00.000Z',
      }),
    ).toEqual({
      url: 'http://127.0.0.1:7799/event',
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer cli-token',
        },
        body: JSON.stringify({
          version: '1.0',
          source: 'agent-pet-cli',
          event: 'success',
          message: '完成了',
          timestamp: '2026-05-10T10:00:00.000Z',
        }),
      },
    })
  })

  it('supports direct send events, env source, short message, and custom URLs', () => {
    const parsed = parseCliArgs([
      'send',
      '--event',
      'heartbeat',
      '-m',
      'still alive',
      '--url',
      'http://127.0.0.1:7788/event',
      '--no-timestamp',
    ])

    expect(buildEventPayload(parsed, { env: { AGENT_PET_SOURCE: 'claude' } })).toEqual({
      version: '1.0',
      source: 'claude',
      event: 'heartbeat',
      message: 'still alive',
    })
    expect(createEventRequest(parsed).url).toBe('http://127.0.0.1:7788/event')
  })

  it('rejects invalid progress and metadata before sending', () => {
    expect(() => parseCliArgs(['progress', '--progress', '2'])).toThrow(
      'progress must be a number between 0 and 1',
    )

    expect(() => parseCliArgs(['progress', '--metadata', '[]'])).toThrow(
      'metadata must be a JSON object',
    )

    expect(() => parseCliArgs(['progress', '--metadata', '{bad'])).toThrow(
      'metadata must be valid JSON',
    )

    expect(() => parseCliArgs(['progress', '--timeout-ms', '0'])).toThrow(
      'timeout-ms must be a positive integer',
    )

    expect(() => parseCliArgs(['progress', '--port', 'abc'])).toThrow(
      'port must be a numeric TCP port',
    )
  })

  it('prints dry-run JSON without calling fetch', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn()

    const exitCode = await runAgentPetCli(['idle', '--dry-run', '--no-timestamp'], {
      stdout: (line: string) => stdout.push(line),
      stderr: () => undefined,
      fetch: fetchEvent,
    })

    expect(exitCode).toBe(0)
    expect(fetchEvent).not.toHaveBeenCalled()
    expect(JSON.parse(stdout.join('\n'))).toEqual({
      version: '1.0',
      source: 'agent-pet-cli',
      event: 'idle',
    })
  })

  it('prints help and version output without sending', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn()

    await expect(
      runAgentPetCli(['--help'], {
        stdout: (line: string) => stdout.push(line),
        stderr: () => undefined,
        fetch: fetchEvent,
      }),
    ).resolves.toBe(0)
    await expect(
      runAgentPetCli(['--version'], {
        stdout: (line: string) => stdout.push(line),
        stderr: () => undefined,
        fetch: fetchEvent,
      }),
    ).resolves.toBe(0)

    expect(fetchEvent).not.toHaveBeenCalled()
    expect(stdout[0]).toContain('Usage: agent-pet <command>')
    expect(stdout[1]).toBe('agent-pet-cli 1.0.0')
  })

  it('returns non-zero for invalid arguments before sending', async () => {
    const stderr: string[] = []
    const fetchEvent = vi.fn()

    const exitCode = await runAgentPetCli(['nope'], {
      stdout: () => undefined,
      stderr: (line: string) => stderr.push(line),
      fetch: fetchEvent,
    })

    expect(exitCode).toBe(1)
    expect(fetchEvent).not.toHaveBeenCalled()
    expect(stderr).toEqual(['unknown command: nope'])

    expect(() => parseCliArgs(['progress', '--wat'])).toThrow('unknown option: --wat')
    expect(() => parseCliArgs(['send'])).toThrow('send requires --event <event>')
    expect(() => parseCliArgs(['progress', '--stage'])).toThrow('--stage requires a value')
  })

  it('sends the event and reports the resolved state', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, state: 'working', animation: 'running' }),
    })

    const exitCode = await runAgentPetCli(['progress', '--stage', 'testing', '--no-timestamp'], {
      stdout: (line: string) => stdout.push(line),
      stderr: () => undefined,
      fetch: fetchEvent,
    })

    expect(exitCode).toBe(0)
    expect(fetchEvent).toHaveBeenCalledWith(
      'http://127.0.0.1:7788/event',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          version: '1.0',
          source: 'agent-pet-cli',
          event: 'task_progress',
          stage: 'testing',
        }),
      }),
    )
    expect(stdout).toEqual(['sent: working/running'])
  })

  it('reports server rejections and non-json success bodies', async () => {
    const stdout: string[] = []
    const stderr: string[] = []
    const rejectedFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ success: false, error: { message: 'bad event' } }),
    })

    await expect(
      runAgentPetCli(['error', '--no-timestamp'], {
        stdout: (line: string) => stdout.push(line),
        stderr: (line: string) => stderr.push(line),
        fetch: rejectedFetch,
      }),
    ).resolves.toBe(1)

    const plainFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => {
        throw new Error('not json')
      },
    })

    await expect(
      runAgentPetCli(['heartbeat', '--no-timestamp'], {
        stdout: (line: string) => stdout.push(line),
        stderr: (line: string) => stderr.push(line),
        fetch: plainFetch,
      }),
    ).resolves.toBe(0)

    expect(stderr).toEqual(['event rejected (400): bad event'])
    expect(stdout).toEqual(['sent'])
  })

  // ── register command tests ────────────────────────────────────────────────

  it('builds a register payload with all fields', () => {
    const parsed = parseCliArgs([
      'register',
      '--source',
      'codex-cli',
      '--name',
      'Codex',
      '--agent-type',
      'Coding Agent',
      '--permissions',
      '发送状态事件,显示气泡消息',
    ])

    expect(buildRegisterPayload(parsed)).toEqual({
      source: 'codex-cli',
      name: 'Codex',
      agent_type: 'Coding Agent',
      permissions: ['发送状态事件', '显示气泡消息'],
    })
  })

  it('builds a minimal register payload with source only', () => {
    const parsed = parseCliArgs(['register', '--source', 'my-agent'])

    expect(buildRegisterPayload(parsed)).toEqual({ source: 'my-agent' })
  })

  it('uses env AGENT_PET_SOURCE as default source for register', () => {
    const parsed = parseCliArgs(['register'])
    const payload = buildRegisterPayload(parsed, { env: { AGENT_PET_SOURCE: 'env-agent' } })
    expect(payload.source).toBe('env-agent')
  })

  it('creates a register POST request to /register', () => {
    const parsed = parseCliArgs([
      'register',
      '--source',
      'codex-cli',
      '--port',
      '7788',
    ])

    const req = createRegisterRequest(parsed)
    expect(req.url).toBe('http://127.0.0.1:7788/register')
    expect(req.init.method).toBe('POST')
  })

  it('creates a register-status GET request with source query param', () => {
    const parsed = parseCliArgs(['register-status', '--source', 'codex-cli'])
    const req = createRegisterStatusRequest(parsed)
    expect(req.url).toBe('http://127.0.0.1:7788/register/status?source=codex-cli')
    expect(req.init.method).toBe('GET')
  })

  it('prints dry-run register payload without calling fetch', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn()

    const exitCode = await runAgentPetCli(
      ['register', '--source', 'codex', '--name', 'Codex', '--dry-run'],
      {
        stdout: (line: string) => stdout.push(line),
        stderr: () => undefined,
        fetch: fetchEvent,
      },
    )

    expect(exitCode).toBe(0)
    expect(fetchEvent).not.toHaveBeenCalled()
    expect(JSON.parse(stdout.join('\n'))).toEqual({ source: 'codex', name: 'Codex' })
  })

  it('sends register request and formats the pending response', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        success: true,
        agent_id: 'codex-cli',
        status: 'pending',
        message: '注册请求已提交，等待用户审批',
      }),
    })

    const exitCode = await runAgentPetCli(['register', '--source', 'codex-cli'], {
      stdout: (line: string) => stdout.push(line),
      stderr: () => undefined,
      fetch: fetchEvent,
    })

    expect(exitCode).toBe(0)
    expect(fetchEvent).toHaveBeenCalledWith(
      'http://127.0.0.1:7788/register',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(stdout[0]).toContain('pending')
  })

  it('sends register-status request and formats the connected response', async () => {
    const stdout: string[] = []
    const fetchEvent = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        agent_id: 'codex-cli',
        status: 'connected',
        message: '已通过审批',
      }),
    })

    const exitCode = await runAgentPetCli(['register-status', '--source', 'codex-cli'], {
      stdout: (line: string) => stdout.push(line),
      stderr: () => undefined,
      fetch: fetchEvent,
    })

    expect(exitCode).toBe(0)
    expect(fetchEvent).toHaveBeenCalledWith(
      'http://127.0.0.1:7788/register/status?source=codex-cli',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(stdout[0]).toContain('connected')
  })
})
