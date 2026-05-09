import { z } from 'zod'

export const MAX_BODY_BYTES = 32 * 1024
export const MAX_MESSAGE_LENGTH = 500
export const MAX_METADATA_BYTES = 8 * 1024

export const EVENT_TYPES = [
  'idle',
  'task_started',
  'task_progress',
  'waiting_user',
  'task_finished',
  'success',
  'error',
  'heartbeat',
] as const

export const STAGE_VALUES = [
  'planning',
  'thinking',
  'searching',
  'reading',
  'coding',
  'writing',
  'reviewing',
  'testing',
  'building',
  'waiting',
  'done',
  'failed',
] as const

export const MOOD_VALUES = [
  'calm',
  'focused',
  'happy',
  'urgent',
  'concerned',
] as const

export type AgentEventType = (typeof EVENT_TYPES)[number]
export type AgentStage = (typeof STAGE_VALUES)[number]
export type AgentMood = (typeof MOOD_VALUES)[number]

export type AgentEventEnvelope = {
  version: '1.0'
  source: string
  event: AgentEventType
  session_id?: string
  task_id?: string
  stage?: string
  message?: string
  mood?: string
  progress?: number
  requires_user?: boolean
  priority?: 'low' | 'normal' | 'high'
  timestamp?: string
  metadata?: Record<string, unknown>
}

export type EventValidationResult =
  | { success: true; data: AgentEventEnvelope }
  | { success: false; error: { code: string; message: string } }

const metadataSchema = z.record(z.string(), z.unknown())

const baseEventSchema = z.object({
  version: z.literal('1.0'),
  source: z.string().trim().min(1, 'source must be a non-empty string'),
  event: z.enum(EVENT_TYPES, {
    error: () => ({
      message: `event must be one of: ${EVENT_TYPES.join(', ')}`,
    }),
  }),
  session_id: z.string().trim().min(1).optional(),
  task_id: z.string().trim().min(1).optional(),
  stage: z.string().trim().min(1).optional(),
  message: z
    .string()
    .max(MAX_MESSAGE_LENGTH, `message must be at most ${MAX_MESSAGE_LENGTH} characters`)
    .optional(),
  mood: z.string().trim().min(1).optional(),
  progress: z.number().min(0).max(1).optional(),
  requires_user: z.boolean().optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  timestamp: z.string().datetime({ offset: true }).optional(),
  metadata: metadataSchema.optional(),
})

export const agentEventSchema = baseEventSchema.superRefine((value, context) => {
  if (value.stage && !STAGE_VALUES.includes(value.stage as AgentStage)) {
    return
  }

  if (value.mood && !MOOD_VALUES.includes(value.mood as AgentMood)) {
    return
  }

  if (value.metadata) {
    const bytes = new TextEncoder().encode(JSON.stringify(value.metadata)).byteLength
    if (bytes > MAX_METADATA_BYTES) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `metadata must be at most ${MAX_METADATA_BYTES} bytes`,
        path: ['metadata'],
      })
    }
  }
})

export function validateEventPayload(payload: unknown): EventValidationResult {
  const parsed = agentEventSchema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]

    return {
      success: false,
      error: {
        code: 'invalid_event',
        message: issue?.message ?? 'invalid event payload',
      },
    }
  }

  return {
    success: true,
    data: parsed.data,
  }
}
