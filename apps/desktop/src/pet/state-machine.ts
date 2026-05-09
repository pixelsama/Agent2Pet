import type { AgentEventEnvelope } from '../protocol/events'
import type { CodexAnimation } from './animations'

export type PetInternalState =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting_user'
  | 'success'
  | 'error'
  | 'offline'

export const INTERNAL_STATE_TO_ANIMATION: Record<PetInternalState, CodexAnimation> = {
  idle: 'idle',
  thinking: 'review',
  working: 'running',
  waiting_user: 'waiting',
  success: 'jumping',
  error: 'failed',
  offline: 'idle',
}

export type ResolvedState = {
  state: PetInternalState
  animation: CodexAnimation
  transientAnimation?: CodexAnimation
  message: string | null
  resetAfterMs?: number
}

const THINKING_STAGES = new Set(['planning', 'thinking', 'searching', 'reading', 'reviewing'])
const WORKING_STAGES = new Set(['coding', 'writing', 'testing', 'building'])

export function resolveEventState(
  currentState: PetInternalState,
  event: AgentEventEnvelope,
): ResolvedState {
  if (event.event === 'idle') {
    return toResolvedState('idle', event.message)
  }

  if (event.event === 'task_started') {
    return {
      ...toResolvedState('thinking', event.message),
      transientAnimation: 'waving',
    }
  }

  if (event.event === 'task_progress') {
    if (event.requires_user) {
      return toResolvedState('waiting_user', event.message)
    }

    if (event.stage && THINKING_STAGES.has(event.stage)) {
      return toResolvedState('thinking', event.message)
    }

    if (event.stage && WORKING_STAGES.has(event.stage)) {
      return toResolvedState('working', event.message)
    }

    return toResolvedState('working', event.message)
  }

  if (event.event === 'waiting_user') {
    return toResolvedState('waiting_user', event.message)
  }

  if (event.event === 'task_finished' || event.event === 'success') {
    return {
      ...toResolvedState('success', event.message),
      resetAfterMs: 5000,
    }
  }

  if (event.event === 'error') {
    return {
      ...toResolvedState('error', event.message),
      resetAfterMs: 8000,
    }
  }

  if (event.event === 'heartbeat') {
    return toResolvedState(currentState, event.message)
  }

  return toResolvedState('working', event.message)
}

function toResolvedState(state: PetInternalState, message?: string): ResolvedState {
  return {
    state,
    animation: INTERNAL_STATE_TO_ANIMATION[state],
    message: message?.trim() ? message : null,
  }
}
