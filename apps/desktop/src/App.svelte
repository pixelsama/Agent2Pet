<script lang="ts">
  import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi'
  import { getCurrentWindow, Window as TauriWindow } from '@tauri-apps/api/window'
  import { onMount } from 'svelte'
  import { isDebugOverlayEnabled } from './app/display-mode'
  import { createDesktopPetLogger, type DesktopPetLogChannel } from './app/logger'
  import { createTauriLogSink } from './app/tauri-log-sink'
  import { resolveAppViewMode } from './app/view-mode'
  import {
    calculateAnchoredWindowPosition,
    petZoomSizeForScale,
    scaleFromGesture,
    scaleFromWheel,
  } from './app/pet-zoom'
  import { PetController, type ViewState } from './app/pet-controller'
  import ManagerWindow from './ui/ManagerWindow.svelte'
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

  type RectSnapshot = {
    width: number
    height: number
    left: number
    top: number
    clientWidth: number
    clientHeight: number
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
  const locationSearch = typeof window === 'undefined' ? '' : window.location.search
  const appViewMode = resolveAppViewMode(locationSearch)
  const logger = createDesktopPetLogger({
    env: import.meta.env,
    search: locationSearch,
    sink: createTauriLogSink(),
  })
  const zoomObservationChannels: DesktopPetLogChannel[] = ['zoom', 'layout', 'renderer', 'window']
  const showDebugOverlay = isDebugOverlayEnabled(
    import.meta.env,
    locationSearch,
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
    if (appViewMode === 'manager') {
      return
    }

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
        logSettledZoomObservation('init')
      })
      .catch((error: unknown) => {
        logger.error('app', 'failed to initialize desktop pet', error)
        state = {
          ...state,
          error: error instanceof Error ? error.message : 'failed to initialize desktop pet',
        }
      })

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
      logger.warn('app', 'failed to start desktop pet window drag', error)
    }
  }

  async function openManagerWindow(event: MouseEvent): Promise<void> {
    if (!isTauriEnvironment()) {
      return
    }

    event.preventDefault()

    try {
      const managerWindow = await TauriWindow.getByLabel('manager')
      if (!managerWindow) {
        logger.warn('window', 'manager window is not available')
        return
      }

      await managerWindow.show()
      await managerWindow.setFocus()
    } catch (error) {
      logger.warn('window', 'failed to open manager window', error)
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
    logger.debug('zoom', 'zoom input accepted', {
      anchor,
      nextScale,
      nextWindowSize,
      previousScale,
    })
    logSettledZoomObservation('zoom-input', { anchor, nextScale, previousScale })

    if (!isTauriEnvironment()) {
      return
    }

    nativeWindowStateTask = (nativeWindowStateTask ?? Promise.resolve())
      .then(() => scheduleAnchoredNativeZoom(previousScale, nextScale, nextWindowSize, anchor))
      .catch((error) => {
        logger.warn('window', 'failed to resize desktop pet window', error)
      })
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
    logSettledZoomObservation('visual-flush', { nextScale })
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

    logger.debug('window', 'anchored native zoom calculated', {
      anchor,
      nextPosition,
      nextScale,
      nextWindowSize,
      previousScale,
    })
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
    logger.debug('window', 'native window state initialized', nativeWindowState)
  }

  function scheduleNativeZoomCommit(target: NativeZoomTarget): void {
    pendingNativeZoomTarget = target
    logger.debug('window', 'native zoom commit scheduled', target)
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
        logger.warn('window', 'failed to commit desktop pet zoom', error)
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
    logger.debug('window', 'native zoom commit starting', target)
    await currentWindow.setSize(new LogicalSize(target.windowSize, target.windowSize))
    await currentWindow.setPosition(new PhysicalPosition(target.position.x, target.position.y))
    await logNativeWindowObservation('native-commit', { target })
    logSettledZoomObservation('native-commit', { target })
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
      `--pet-visual-scale: ${zoomScale}`,
    ].join('; ')
  }

  function logSettledZoomObservation(phase: string, extra: Record<string, unknown> = {}): void {
    if (!logger.isAnyEnabled('debug', zoomObservationChannels)) {
      return
    }

    requestAnimationFrame(() => {
      const snapshot = buildZoomObservation(phase, extra)

      logger.debug('zoom', `${phase}: zoom state`, snapshot.zoom)
      logger.debug('layout', `${phase}: layout state`, snapshot.layout)
      logger.debug('renderer', `${phase}: renderer state`, snapshot.renderer)
      logger.debug('window', `${phase}: cached window state`, snapshot.window)
    })
  }

  async function logNativeWindowObservation(
    phase: string,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    if (!logger.isEnabled('debug', 'window') || !isTauriEnvironment()) {
      return
    }

    try {
      const currentWindow = getCurrentWindow()
      const [outerSize, innerSize, outerPosition, scaleFactor] = await Promise.all([
        currentWindow.outerSize(),
        currentWindow.innerSize(),
        currentWindow.outerPosition(),
        currentWindow.scaleFactor(),
      ])

      logger.debug('window', `${phase}: native window state`, {
        ...extra,
        innerSize,
        outerPosition,
        outerSize,
        scaleFactor,
      })
    } catch (error) {
      logger.warn('window', `${phase}: failed to read native window state`, error)
    }
  }

  function buildZoomObservation(phase: string, extra: Record<string, unknown>) {
    return {
      phase,
      timestampMs: Math.round(performance.now() * 100) / 100,
      extra,
      zoom: {
        targetZoomScale,
        zoomDimensions,
        zoomScale,
        pendingVisualZoomScale,
      },
      layout: {
        shell: snapshotElement(shell),
        stage: snapshotElement(stage),
        canvas: {
          ...snapshotElement(canvas),
          attributeHeight: canvas?.height ?? null,
          attributeWidth: canvas?.width ?? null,
        },
      },
      renderer: controller?.getDebugSnapshot() ?? null,
      window: {
        nativeWindowState,
        pendingNativeZoomTarget,
        nativeZoomCommitInFlight,
      },
    }
  }

  function snapshotElement(element: HTMLElement | HTMLCanvasElement | undefined): RectSnapshot | null {
    if (!element) {
      return null
    }

    const rect = element.getBoundingClientRect()
    return {
      width: rect.width,
      height: rect.height,
      left: rect.left,
      top: rect.top,
      clientWidth: element.clientWidth,
      clientHeight: element.clientHeight,
    }
  }
</script>

{#if appViewMode === 'manager'}
  <ManagerWindow />
{:else}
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
      ondblclick={openManagerWindow}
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
        {#if state.error}
          <p>{state.error}</p>
        {/if}
      </aside>
    {/if}
  </main>
{/if}
