import type { AgentEventEnvelope } from '../protocol/events'
import {
  INTERNAL_STATE_TO_ANIMATION,
  resolveEventState,
} from './state-machine'

function event(overrides: Partial<AgentEventEnvelope>): AgentEventEnvelope {
  return {
    version: '1.0',
    source: 'test',
    event: 'task_progress',
    ...overrides,
  }
}

describe('resolveEventState', () => {
  it('maps coding progress to the working/running state', () => {
    const result = resolveEventState('idle', event({ stage: 'coding' }))

    expect(result.state).toBe('working')
    expect(result.animation).toBe('running')
  })

  it('maps reviewing progress to the thinking/review state', () => {
    const result = resolveEventState('idle', event({ stage: 'reviewing' }))

    expect(result.state).toBe('thinking')
    expect(result.animation).toBe('review')
  })

  it('lets requires_user override task_progress stage handling', () => {
    const result = resolveEventState('working', event({ stage: 'coding', requires_user: true }))

    expect(result.state).toBe('waiting_user')
    expect(result.animation).toBe('waiting')
  })

  it('keeps the current active state on heartbeat', () => {
    const result = resolveEventState('working', event({ event: 'heartbeat' }))

    expect(result.state).toBe('working')
    expect(result.animation).toBe('running')
  })

  it('uses waving as the transitional animation for task_started', () => {
    const result = resolveEventState('idle', event({ event: 'task_started' }))

    expect(result.state).toBe('thinking')
    expect(result.transientAnimation).toBe('waving')
    expect(result.animation).toBe('review')
  })

  it('attaches timeout rules to success and error states', () => {
    expect(resolveEventState('working', event({ event: 'success' })).resetAfterMs).toBe(5000)
    expect(resolveEventState('working', event({ event: 'error' })).resetAfterMs).toBe(8000)
  })

  it('maps every internal state to a codex animation', () => {
    expect(INTERNAL_STATE_TO_ANIMATION).toEqual({
      idle: 'idle',
      thinking: 'review',
      working: 'running',
      waiting_user: 'waiting',
      success: 'jumping',
      error: 'failed',
      offline: 'idle',
    })
  })

  it('maps explicit idle and waiting_user events directly', () => {
    expect(resolveEventState('working', event({ event: 'idle' })).state).toBe('idle')
    expect(resolveEventState('thinking', event({ event: 'waiting_user' })).state).toBe(
      'waiting_user',
    )
  })

  it('falls back to working for unknown progress stages and unsupported events', () => {
    expect(resolveEventState('idle', event({ stage: 'custom-stage' })).state).toBe('working')
    expect(resolveEventState('idle', event({ event: 'task_finished' })).state).toBe('success')
  })
})
