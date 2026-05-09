<script lang="ts">
  import { onMount } from 'svelte'
  import { PetController, type ViewState } from './app/pet-controller'
  import SpeechBubble from './ui/SpeechBubble.svelte'

  let canvas: HTMLCanvasElement
  let controller: PetController | null = null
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
    })

    controller.init().catch((error: unknown) => {
      state = {
        ...state,
        error: error instanceof Error ? error.message : 'failed to initialize desktop pet',
      }
    })

    return () => controller?.destroy()
  })
</script>

<main class="pet-shell" data-tauri-drag-region>
  <section class="bubble-layer">
    <SpeechBubble message={state.message} />
  </section>

  <section class="pet-stage" aria-label="Desktop pet stage">
    <div class="glow" aria-hidden="true"></div>
    <canvas bind:this={canvas} width="320" height="320"></canvas>
  </section>

  <footer class="status-card">
    <strong>{state.petName}</strong>
    <span>{state.ready ? `${state.status} · ${state.animation}` : 'booting renderer'}</span>
    {#if state.error}
      <p>{state.error}</p>
    {/if}
  </footer>
</main>
