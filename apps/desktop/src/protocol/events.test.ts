import {
  MAX_METADATA_BYTES,
  MAX_MESSAGE_LENGTH,
  validateEventPayload,
} from './events'

describe('validateEventPayload', () => {
  it('accepts the MVP example payload', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'codex',
      event: 'task_progress',
      stage: 'coding',
      message: '正在写代码',
      mood: 'focused',
      progress: 0.42,
      requires_user: false,
      timestamp: '2026-05-09T20:30:00+08:00',
    })

    expect(result.success).toBe(true)
  })

  it('rejects unknown event types', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'demo',
      event: 'unknown',
    })

    expect(result).toEqual({
      success: false,
      error: {
        code: 'invalid_event',
        message:
          'event must be one of: idle, task_started, task_progress, waiting_user, task_finished, success, error, heartbeat',
      },
    })
  })

  it('rejects progress outside the supported range', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'demo',
      event: 'task_progress',
      progress: 1.4,
    })

    expect(result.success).toBe(false)
  })

  it('rejects oversized messages', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'demo',
      event: 'task_progress',
      message: 'a'.repeat(MAX_MESSAGE_LENGTH + 1),
    })

    expect(result).toEqual({
      success: false,
      error: {
        code: 'invalid_event',
        message: `message must be at most ${MAX_MESSAGE_LENGTH} characters`,
      },
    })
  })

  it('accepts unknown stage values so event-level fallback remains possible', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'demo',
      event: 'task_progress',
      stage: 'custom-stage',
    })

    expect(result.success).toBe(true)
  })

  it('rejects empty source values', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: '   ',
      event: 'idle',
    })

    expect(result).toEqual({
      success: false,
      error: {
        code: 'invalid_event',
        message: 'source must be a non-empty string',
      },
    })
  })

  it('rejects oversized metadata payloads', () => {
    const result = validateEventPayload({
      version: '1.0',
      source: 'demo',
      event: 'task_progress',
      metadata: {
        payload: 'x'.repeat(MAX_METADATA_BYTES),
      },
    })

    expect(result).toEqual({
      success: false,
      error: {
        code: 'invalid_event',
        message: `metadata must be at most ${MAX_METADATA_BYTES} bytes`,
      },
    })
  })
})
