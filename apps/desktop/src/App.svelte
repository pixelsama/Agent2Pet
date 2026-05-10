<script lang="ts">
  import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { onMount } from 'svelte'
  import { isDebugOverlayEnabled } from './app/display-mode'
  import {
    calculateAnchoredWindowPosition,
    petZoomSizeForScale,
    scaleFromGesture,
    scaleFromWheel,
  } from './app/pet-zoom'
  import { PetController, type ViewState } from './app/pet-controller'
  import SpeechBubble from './ui/SpeechBubble.svelte'

  type WebKitGestureEvent = Event & {
    clientX?: number
    clientY?: number
    scale?: number
  }

  type ZoomAnchor = {
    x: number
    y: number
  }

  type NativeWindowState = {
    position: ZoomAnchor
    scale: number
    scaleFactor: number
  }

  type NativeZoomTarget = {
    position: ZoomAnchor
    windowSize: number
  }

  let shell: HTMLElement
  let stage: HTMLElement
  let canvas: HTMLCanvasElement
  let controller: PetController | null = null
  let gestureStartScale: number | null = null
  let nativeWindowState: NativeWindowState | null = null
  let nativeWindowStateTask: Promise<void> | null = null
  let pendingNativeZoomFrame: number | null = null
  let pendingNativeZoomTarget: NativeZoomTarget | null = null
  let pendingVisualZoomFrame: number | null = null
  let pendingVisualZoomScale: number | null = null
  let nativeZoomCommitInFlight = false
  let nativeZoomIdleTimer: number | null = null
  let targetZoomScale = 1
  let zoomScale = 1
  let zoomDimensions = petZoomSizeForScale(zoomScale)
  let zoomDebug = ''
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
    const teardownZoom = setupZoomListeners()

    controller = new PetController(canvas, (nextState) => {
      state = nextState
    }, {
      showDebugVisuals: showDebugOverlay,
    })

    controller
      .init()
      .then(() => {
        controller?.resize(zoomDimensions.canvasSize, zoomScale)
        requestAnimationFrame(updateZoomDebugSnapshot)
      })
      .catch((error: unknown) => {
        console.error('failed to initialize desktop pet', error)
        state = {
          ...state,
          error: error instanceof Error ? error.message : 'failed to initialize desktop pet',
        }
      })

    requestAnimationFrame(updateZoomDebugSnapshot)

    return () => {
      teardownZoom()
      controller?.destroy()
    }
  })

  async function startWindowDrag(event: PointerEvent): Promise<void> {
    if (event.button !== 0 || !isTauriEnvironment()) {
      return
    }

    event.preventDefault()
    nativeWindowState = null

    try {
      await getCurrentWindow().startDragging()
    } catch (error) {
      console.warn('failed to start desktop pet window drag', error)
    }
  }

  function isTauriEnvironment(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
  }

  function setupZoomListeners(): () => void {
    shell.addEventListener('wheel', handleWheelZoom, { passive: false })
    shell.addEventListener('gesturestart', handleGestureStart as EventListener, { passive: false })
    shell.addEventListener('gesturechange', handleGestureChange as EventListener, { passive: false })
    shell.addEventListener('gestureend', handleGestureEnd as EventListener)

    return () => {
      if (pendingNativeZoomFrame !== null) {
        cancelAnimationFrame(pendingNativeZoomFrame)
      }
      if (pendingVisualZoomFrame !== null) {
        cancelAnimationFrame(pendingVisualZoomFrame)
      }
      if (nativeZoomIdleTimer !== null) {
        window.clearTimeout(nativeZoomIdleTimer)
      }
      shell.removeEventListener('wheel', handleWheelZoom)
      shell.removeEventListener('gesturestart', handleGestureStart as EventListener)
      shell.removeEventListener('gesturechange', handleGestureChange as EventListener)
      shell.removeEventListener('gestureend', handleGestureEnd as EventListener)
    }
  }

  function handleWheelZoom(event: WheelEvent): void {
    if (event.deltaY === 0) {
      return
    }

    event.preventDefault()
    applyZoom(scaleFromWheel(targetZoomScale, event), anchorFromPoint(event.clientX, event.clientY))
  }

  function handleGestureStart(event: WebKitGestureEvent): void {
    event.preventDefault()
    gestureStartScale = targetZoomScale
  }

  function handleGestureChange(event: WebKitGestureEvent): void {
    if (gestureStartScale === null || typeof event.scale !== 'number') {
      return
    }

    event.preventDefault()
    applyZoom(
      scaleFromGesture(gestureStartScale, event.scale),
      anchorFromPoint(event.clientX, event.clientY),
    )
  }

  function handleGestureEnd(): void {
    gestureStartScale = null
  }

  function applyZoom(nextScale: number, anchor: ZoomAnchor): void {
    if (Math.abs(nextScale - targetZoomScale) < 0.0001) {
      return
    }

    const previousScale = targetZoomScale
    targetZoomScale = nextScale
    scheduleVisualZoom(nextScale)
    const nextWindowSize = petZoomSizeForScale(nextScale).windowSize

    if (!isTauriEnvironment()) {
      return
    }

    nativeWindowStateTask = (nativeWindowStateTask ?? Promise.resolve())
      .then(() => scheduleAnchoredNativeZoom(previousScale, nextScale, nextWindowSize, anchor))
      .catch((error) => {
        console.warn('failed to resize desktop pet window', error)
      })

    requestAnimationFrame(updateZoomDebugSnapshot)
  }

  function scheduleVisualZoom(nextScale: number): void {
    pendingVisualZoomScale = nextScale
    if (pendingVisualZoomFrame !== null) {
      return
    }

    pendingVisualZoomFrame = requestAnimationFrame(flushVisualZoom)
  }

  function flushVisualZoom(): void {
    pendingVisualZoomFrame = null
    if (pendingVisualZoomScale === null) {
      return
    }

    const nextScale = pendingVisualZoomScale
    pendingVisualZoomScale = null
    zoomScale = nextScale
    zoomDimensions = petZoomSizeForScale(zoomScale)
    requestAnimationFrame(updateZoomDebugSnapshot)
  }

  async function scheduleAnchoredNativeZoom(
    previousScale: number,
    nextScale: number,
    nextWindowSize: number,
    anchor: ZoomAnchor,
  ): Promise<void> {
    await ensureNativeWindowState(previousScale)
    if (!nativeWindowState) {
      return
    }

    const nextPosition = calculateAnchoredWindowPosition({
      anchor: {
        x: anchor.x * nativeWindowState.scaleFactor,
        y: anchor.y * nativeWindowState.scaleFactor,
      },
      currentScale: nativeWindowState.scale,
      nextScale,
      windowPosition: nativeWindowState.position,
    })

    nativeWindowState = {
      ...nativeWindowState,
      position: nextPosition,
      scale: nextScale,
    }

    scheduleNativeZoomCommit({
      position: nextPosition,
      windowSize: nextWindowSize,
    })
    resetNativeZoomIdleTimer()
  }

  async function ensureNativeWindowState(currentScale: number): Promise<void> {
    if (nativeWindowState) {
      return
    }

    const currentWindow = getCurrentWindow()
    const [scaleFactor, position] = await Promise.all([
      currentWindow.scaleFactor(),
      currentWindow.outerPosition(),
    ])

    nativeWindowState = {
      position: {
        x: position.x,
        y: position.y,
      },
      scale: currentScale,
      scaleFactor,
    }
  }

  function scheduleNativeZoomCommit(target: NativeZoomTarget): void {
    pendingNativeZoomTarget = target
    if (pendingNativeZoomFrame !== null || nativeZoomCommitInFlight) {
      return
    }

    pendingNativeZoomFrame = requestAnimationFrame(flushNativeZoomCommit)
  }

  function flushNativeZoomCommit(): void {
    pendingNativeZoomFrame = null
    if (!pendingNativeZoomTarget || nativeZoomCommitInFlight) {
      return
    }

    const target = pendingNativeZoomTarget
    pendingNativeZoomTarget = null
    nativeZoomCommitInFlight = true

    commitNativeZoom(target)
      .catch((error) => {
        console.warn('failed to commit desktop pet zoom', error)
      })
      .finally(() => {
        nativeZoomCommitInFlight = false
        if (pendingNativeZoomTarget) {
          pendingNativeZoomFrame = requestAnimationFrame(flushNativeZoomCommit)
        }
      })
  }

  async function commitNativeZoom(target: NativeZoomTarget): Promise<void> {
    const currentWindow = getCurrentWindow()
    await currentWindow.setSize(new LogicalSize(target.windowSize, target.windowSize))
    await currentWindow.setPosition(new PhysicalPosition(target.position.x, target.position.y))
  }

  function resetNativeZoomIdleTimer(): void {
    if (nativeZoomIdleTimer !== null) {
      window.clearTimeout(nativeZoomIdleTimer)
    }

    nativeZoomIdleTimer = window.setTimeout(() => {
      nativeWindowState = null
      nativeWindowStateTask = null
      nativeZoomIdleTimer = null
    }, 250)
  }

  function anchorFromPoint(clientX: number | undefined, clientY: number | undefined): ZoomAnchor {
    if (typeof clientX === 'number' && typeof clientY === 'number') {
      return {
        x: clientX,
        y: clientY,
      }
    }

    return {
      x: petZoomSizeForScale(targetZoomScale).windowSize / 2,
      y: petZoomSizeForScale(targetZoomScale).windowSize / 2,
    }
  }

  function zoomStyle(): string {
    return [
      `--pet-canvas-size: ${zoomDimensions.canvasSize}px`,
      `--pet-shell-padding: ${zoomDimensions.padding}px`,
      `--pet-stage-size: ${zoomDimensions.stageSize}px`,
    ].join('; ')
  }

  function updateZoomDebugSnapshot(): void {
    if (!showDebugOverlay || !shell || !stage || !canvas) {
      return
    }

    const shellRect = shell.getBoundingClientRect()
    const stageRect = stage.getBoundingClientRect()
    const canvasRect = canvas.getBoundingClientRect()
    const rendererDebug = controller?.getDebugSnapshot()

    zoomDebug = [
      `zoom ${zoomScale.toFixed(3)} target ${targetZoomScale.toFixed(3)}`,
      `shell rect ${fmtRect(shellRect)} client ${shell.clientWidth}x${shell.clientHeight}`,
      `stage rect ${fmtRect(stageRect)} client ${stage.clientWidth}x${stage.clientHeight}`,
      `canvas rect ${fmtRect(canvasRect)} client ${canvas.clientWidth}x${canvas.clientHeight} attr ${canvas.width}x${canvas.height}`,
      rendererDebug
        ? `scene pos ${fmtPoint(rendererDebug.scenePosition)} scale ${rendererDebug.sceneScale.toFixed(3)} sprite ${fmtBounds(rendererDebug.spriteBounds)} local ${fmtBounds(rendererDebug.spriteLocalBounds)}`
        : 'scene unavailable',
    ].join('\n')
  }

  function fmtRect(rect: DOMRect): string {
    return `${rect.width.toFixed(1)}x${rect.height.toFixed(1)} @ ${rect.left.toFixed(1)},${rect.top.toFixed(1)}`
  }

  function fmtPoint(point: { x: number; y: number }): string {
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`
  }

  function fmtBounds(bounds: { x: number; y: number; width: number; height: number } | null): string {
    if (!bounds) {
      return 'n/a'
    }

    return `${bounds.width.toFixed(1)}x${bounds.height.toFixed(1)} @ ${bounds.x.toFixed(1)},${bounds.y.toFixed(1)}`
  }
</script>

<main
  bind:this={shell}
  class:debug-mode={showDebugOverlay}
  class="pet-shell"
  data-tauri-drag-region
  style={zoomStyle()}
>
  {#if showDebugOverlay}
    <section class="bubble-layer">
      <SpeechBubble message={state.message} />
    </section>
  {/if}

  <section
    bind:this={stage}
    class="pet-stage"
    aria-label="Desktop pet"
    data-tauri-drag-region
    onpointerdown={startWindowDrag}
  >
    {#if showDebugOverlay}
      <div class="glow" aria-hidden="true"></div>
    {/if}
    <canvas
      bind:this={canvas}
      width={zoomDimensions.canvasSize}
      height={zoomDimensions.canvasSize}
      class="pet-canvas"
      data-tauri-drag-region
    ></canvas>
  </section>

  {#if showDebugOverlay}
    <aside class="debug-overlay" aria-live="polite">
      <strong>{state.petName}</strong>
      <span>{state.ready ? `${state.status} · ${state.animation}` : 'booting renderer'}</span>
      {#if zoomDebug}
        <pre>{zoomDebug}</pre>
      {/if}
      {#if state.error}
        <p>{state.error}</p>
      {/if}
    </aside>
  {/if}
</main>
