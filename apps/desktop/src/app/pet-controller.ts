import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import {
  validateEventPayload,
  type AgentEventEnvelope,
} from '../protocol/events'
import { resolveEventState, type PetInternalState } from '../pet/state-machine'
import { CodexPetRenderer, type RendererDebugSnapshot } from '../renderer/CodexPetRenderer'
import type { CodexAnimation } from '../pet/animations'

type ViewState = {
  status: PetInternalState
  animation: CodexAnimation
  message: string | null
  error: string | null
  petName: string
  ready: boolean
}

type PetControllerOptions = {
  showDebugVisuals?: boolean
}

const INITIAL_VIEW_STATE: ViewState = {
  status: 'idle',
  animation: 'idle',
  message: null,
  error: null,
  petName: 'Loading pet…',
  ready: false,
}

export class PetController {
  private readonly renderer: CodexPetRenderer
  private unlisten: UnlistenFn | null = null
  private viewState: ViewState = INITIAL_VIEW_STATE
  private resetTimer: number | null = null
  private bubbleTimer: number | null = null
  private idleIntensityTimer: number | null = null
  private offlineTimer: number | null = null

  constructor(
    canvas: HTMLCanvasElement,
    private readonly onStateChange: (state: ViewState) => void,
    options: PetControllerOptions = {},
  ) {
    this.renderer = new CodexPetRenderer(canvas, {
      showDebugVisuals: options.showDebugVisuals,
    })
  }

  async init(): Promise<void> {
    await this.renderer.init()

    const manifest = await this.renderer.loadSkin('/skins/feibi/pet.json')
    this.renderer.play('idle')
    this.publish({
      petName: manifest.displayName,
      ready: true,
      animation: 'idle',
      status: 'idle',
      error: null,
    })

    if (isTauriEnvironment()) {
      this.unlisten = await listen<AgentEventEnvelope>('agent-event', (incoming) => {
        this.handleIncomingEvent(incoming.payload)
      })
    }
  }

  destroy(): void {
    this.unlisten?.()
    this.clearTimers()
    this.renderer.dispose()
  }

  resize(canvasSize: number, visualScale: number): void {
    this.renderer.resize(canvasSize, visualScale)
  }

  getDebugSnapshot(): RendererDebugSnapshot {
    return this.renderer.getDebugSnapshot()
  }

  private handleIncomingEvent(payload: AgentEventEnvelope): void {
    const validated = validateEventPayload(payload)
    if (!validated.success) {
      this.publish({ error: validated.error.message })
      return
    }

    const resolved = resolveEventState(this.viewState.status, validated.data)
    this.clearResetTimer()
    this.bumpPresenceTimers()

    this.renderer.setMood(validated.data.mood)
    this.renderer.setProgress(validated.data.progress ?? null)
    this.renderer.play(resolved.animation, resolved.transientAnimation)

    if (resolved.message) {
      this.renderer.speak(resolved.message)
      this.publish({ message: resolved.message })
      this.clearBubbleTimer()
      this.bubbleTimer = window.setTimeout(() => {
        this.publish({ message: null })
      }, 6000)
    }

    this.publish({
      animation: resolved.animation,
      status: resolved.state,
      error: null,
    })

    if (resolved.resetAfterMs) {
      this.resetTimer = window.setTimeout(() => {
        this.renderer.setMood(undefined)
        this.renderer.setProgress(null)
        this.renderer.play('idle')
        this.publish({
          status: 'idle',
          animation: 'idle',
        })
      }, resolved.resetAfterMs)
    }
  }

  private publish(partial: Partial<ViewState>): void {
    this.viewState = {
      ...this.viewState,
      ...partial,
    }
    this.onStateChange(this.viewState)
  }

  private bumpPresenceTimers(): void {
    this.renderer.setDimmed(false)
    if (this.idleIntensityTimer) {
      window.clearTimeout(this.idleIntensityTimer)
    }
    if (this.offlineTimer) {
      window.clearTimeout(this.offlineTimer)
    }

    this.idleIntensityTimer = window.setTimeout(() => {
      this.renderer.setDimmed(true)
    }, 60_000)

    this.offlineTimer = window.setTimeout(() => {
      this.renderer.play('idle')
      this.publish({
        status: 'offline',
        animation: 'idle',
      })
    }, 300_000)
  }

  private clearResetTimer(): void {
    if (this.resetTimer) {
      window.clearTimeout(this.resetTimer)
      this.resetTimer = null
    }
  }

  private clearBubbleTimer(): void {
    if (this.bubbleTimer) {
      window.clearTimeout(this.bubbleTimer)
      this.bubbleTimer = null
    }
  }

  private clearTimers(): void {
    this.clearResetTimer()
    this.clearBubbleTimer()
    if (this.idleIntensityTimer) {
      window.clearTimeout(this.idleIntensityTimer)
    }
    if (this.offlineTimer) {
      window.clearTimeout(this.offlineTimer)
    }
  }
}

function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export type { ViewState }
