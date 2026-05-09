<script lang="ts">
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { onMount } from 'svelte'
  import { isDebugOverlayEnabled } from './app/display-mode'
  import { PetController, type ViewState } from './app/pet-controller'
  import SpeechBubble from './ui/SpeechBubble.svelte'

  let canvas: HTMLCanvasElement
  let controller: PetController | null = null
  const showDebugOverlay = isDebugOverlayEnabled(
    import.meta.env,
    typeof window === 'undefined' ? '' : window.location.search,
  )
  let state: ViewState = {
    status: 'idle',
    animation: 'idle',
    message: null,
    error: null,
    petName: 'Loading pet…',
    ready: false,
  }

  onMount(() => {
    controller = new PetController(canvas, (nextState) => {
      state = nextState
    }, {
      showDebugVisuals: showDebugOverlay,
    })

    controller.init().catch((error: unknown) => {
      console.error('failed to initialize desktop pet', error)
      state = {
        ...state,
        error: error instanceof Error ? error.message : 'failed to initialize desktop pet',
      }
    })

    return () => controller?.destroy()
  })

  async function startWindowDrag(event: PointerEvent): Promise<void> {
    if (event.button !== 0 || !isTauriEnvironment()) {
      return
    }

    event.preventDefault()

    try {
      await getCurrentWindow().startDragging()
    } catch (error) {
      console.warn('failed to start desktop pet window drag', error)
    }
  }

  function isTauriEnvironment(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
  }
</script>

<main class:debug-mode={showDebugOverlay} class="pet-shell" data-tauri-drag-region>
  {#if showDebugOverlay}
    <section class="bubble-layer">
      <SpeechBubble message={state.message} />
    </section>
  {/if}

  <section
    class="pet-stage"
    aria-label="Desktop pet"
    data-tauri-drag-region
    onpointerdown={startWindowDrag}
  >
    {#if showDebugOverlay}
      <div class="glow" aria-hidden="true"></div>
    {/if}
    <canvas bind:this={canvas} width="320" height="320" data-tauri-drag-region></canvas>
  </section>

  {#if showDebugOverlay}
    <aside class="debug-overlay" aria-live="polite">
      <strong>{state.petName}</strong>
      <span>{state.ready ? `${state.status} · ${state.animation}` : 'booting renderer'}</span>
      {#if state.error}
        <p>{state.error}</p>
      {/if}
    </aside>
  {/if}
</main>
