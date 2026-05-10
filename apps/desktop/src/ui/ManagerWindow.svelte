<script lang="ts">
  import { onMount } from 'svelte'
  import { listen } from '@tauri-apps/api/event'
  import { invoke } from '@tauri-apps/api/core'
  import { Window as TauriWindow } from '@tauri-apps/api/window'
  import {
    addPendingAgent,
    addPet,
    allowPendingAgentWithPet,
    changeAgentPet,
    clearManagerState,
    createDefaultManagerState,
    editPet,
    getAgentById,
    getAgentDisplayNote,
    getAvailablePets,
    getAwakeAgents,
    getBindablePetsForAgent,
    getBoundAgentName,
    getConnectedAgents,
    getPendingAgents,
    getPetById,
    getPetDisplayLabel,
    getPetNote,
    getPetStateLabel,
    loadManagerState,
    MANAGER_STATE_STORAGE_KEY,
    rejectPendingAgent,
    restAgentPet,
    saveManagerState,
    updateSetting,
    wakeAgentPet,
    type AgentRecord,
    type ManagerSettings,
    type ManagerState,
    type PetRecord,
  } from '../app/manager-state'

  type NavItem = {
    id: 'pets' | 'agents' | 'settings'
    label: string
    icon: string
  }

  type Toast = {
    id: number
    tone: 'success' | 'error'
    message: string
  }

  type ModalState =
    | { type: 'reject-agent'; agentId: string }
    | { type: 'allow-agent'; agentId: string }
    | { type: 'change-pet'; agentId: string }
    | { type: 'add-pet' }
    | { type: 'edit-pet'; petId: string }
    | { type: 'preview-pet'; petId: string }
    | { type: 'reset-demo' }
    | null

  type FloatingPosition = {
    x: number
    y: number
  }

  const navItems: NavItem[] = [
    { id: 'pets', label: '桌宠', icon: 'pet' },
    { id: 'agents', label: 'Agent', icon: 'agent' },
    { id: 'settings', label: '设置', icon: 'settings' },
  ]

  const petTypeOptions = ['像素桌宠', 'Live2D 桌宠', 'GIF 桌宠', '自定义']
  const avatarOptions = [
    { id: 'feibi', label: '机器人猫' },
    { id: 'orange', label: '白狐狸' },
    { id: 'blue', label: '小雪兽' },
    { id: 'pink', label: '粉兔' },
  ]

  const storage = typeof window === 'undefined' ? null : window.localStorage

  let state: ManagerState = loadManagerState(storage)
  let activeTab: NavItem['id'] = 'pets'
  let selectedAgentId = getConnectedAgents(state)[0]?.id ?? null
  let selectedPetId = state.pets[0]?.id ?? null
  let modal: ModalState = null
  let selectedModalPetId = ''
  let petForm = {
    name: '',
    type: '像素桌宠',
    avatar: 'pink',
  }
  let petFormError = ''
  let toasts: Toast[] = []
  let nextToastId = 1
  let floatingPositions: Record<string, FloatingPosition> = {}
  let contextMenu: { agentId: string; x: number; y: number } | null = null
  let draggingAgentId: string | null = null
  let dragOffset: FloatingPosition = { x: 0, y: 0 }

  // Listen for real Agent registration events from Rust.
  onMount(() => {
    if (!isTauriEnvironment()) return

    let unlisten: (() => void) | undefined

    listen<{
      id: string
      name: string
      agent_type: string
      source: string
      permissions: string[]
      status: string
    }>('agent-register', (event) => {
      state = addPendingAgent(state, event.payload)
      saveManagerState(storage, state)
      // Switch to the agents tab so the user notices the pending request.
      activeTab = 'agents'
      showToast(`新的 Agent 注册请求：${event.payload.name}`)
    }).then((fn) => {
      unlisten = fn
    })

    return () => unlisten?.()
  })

  $: pendingAgents = getPendingAgents(state)
  $: connectedAgents = getConnectedAgents(state)
  $: awakeAgents = getAwakeAgents(state)
  $: selectedModalAgent = modal && 'agentId' in modal ? getAgentById(state, modal.agentId) : null
  $: selectedModalPet = modal && 'petId' in modal ? getPetById(state, modal.petId) : null
  $: modalPetChoices = selectedModalAgent ? getBindablePetsForAgent(state, selectedModalAgent.id) : []
  $: availablePets = getAvailablePets(state)

  function setState(nextState: ManagerState): void {
    state = nextState
    saveManagerState(storage, state)
    syncMainPetWindow()
  }

  function showToast(message: string, tone: Toast['tone'] = 'success'): void {
    const toast = {
      id: nextToastId,
      message,
      tone,
    }
    nextToastId += 1
    toasts = [...toasts, toast]
    window.setTimeout(() => {
      toasts = toasts.filter((item) => item.id !== toast.id)
    }, 2600)
  }

  function openModal(nextModal: ModalState): void {
    modal = nextModal
    petFormError = ''
    selectedModalPetId = ''

    if (nextModal?.type === 'allow-agent') {
      selectedModalPetId = availablePets[0]?.id ?? ''
    }

    if (nextModal?.type === 'change-pet') {
      const agent = getAgentById(state, nextModal.agentId)
      selectedModalPetId = agent?.boundPetId ?? getBindablePetsForAgent(state, nextModal.agentId)[0]?.id ?? ''
    }

    if (nextModal?.type === 'add-pet') {
      petForm = {
        name: '',
        type: '像素桌宠',
        avatar: 'pink',
      }
    }

    if (nextModal?.type === 'edit-pet') {
      const pet = getPetById(state, nextModal.petId)
      if (pet) {
        petForm = {
          name: pet.name,
          type: pet.type,
          avatar: pet.avatar,
        }
      }
    }
  }

  function closeModal(): void {
    modal = null
    selectedModalPetId = ''
    petFormError = ''
  }

  function rejectAgent(agent: AgentRecord): void {
    setState(rejectPendingAgent(state, agent.id))

    // Notify Rust so the registry is updated.
    if (isTauriEnvironment()) {
      invoke('reject_agent', { source: agent.source }).catch(() => {
        // Fire-and-forget: the local UI is already updated.
      })
    }

    closeModal()
    showToast(`已拒绝 ${agent.name} 的接入请求。`)
  }

  function allowAgent(): void {
    if (!selectedModalAgent || !selectedModalPetId) {
      showToast('请选择一个可用桌宠。', 'error')
      return
    }

    try {
      const result = allowPendingAgentWithPet(state, selectedModalAgent.id, selectedModalPetId)
      selectedAgentId = selectedModalAgent.id

      // Notify Rust so the registry is updated.
      if (isTauriEnvironment()) {
        invoke('approve_agent', { source: selectedModalAgent.source }).catch(() => {
          // Fire-and-forget: the local UI is already updated.
        })
      }

      setState(result.state)
      closeModal()
      showToast('已允许接入，并绑定桌宠。')
    } catch (error) {
      showToast(errorMessage(error), 'error')
    }
  }

  function wakeAgent(agentId: string): void {
    try {
      const result = wakeAgentPet(state, agentId)
      setState(result.state)
      selectedAgentId = agentId
      showToast(`已唤醒${result.petName}。`)
    } catch (error) {
      showToast(errorMessage(error), 'error')
    }
  }

  function restAgent(agentId: string): void {
    try {
      const result = restAgentPet(state, agentId)
      setState(result.state)
      showToast(`已让${result.petName}休息。`)
    } catch (error) {
      showToast(errorMessage(error), 'error')
    }
  }

  function confirmChangePet(): void {
    if (!selectedModalAgent || !selectedModalPetId) {
      showToast('请选择桌宠。', 'error')
      return
    }

    try {
      const result = changeAgentPet(state, selectedModalAgent.id, selectedModalPetId)
      setState(result.state)
      closeModal()
      showToast('已更换桌宠。')
    } catch (error) {
      showToast(errorMessage(error), 'error')
    }
  }

  function submitAddPet(): void {
    try {
      const nextState = addPet(state, petForm)
      const nextPet = nextState.pets.at(-1)
      if (nextPet) {
        selectedPetId = nextPet.id
      }
      setState(nextState)
      closeModal()
      showToast('已添加桌宠。')
    } catch (error) {
      petFormError = errorMessage(error)
    }
  }

  function submitEditPet(): void {
    if (!selectedModalPet) {
      return
    }

    try {
      setState(editPet(state, selectedModalPet.id, petForm))
      closeModal()
      showToast('已保存修改。')
    } catch (error) {
      petFormError = errorMessage(error)
    }
  }

  function resetDemoData(): void {
    clearManagerState(storage)
    setState(createDefaultManagerState())
    selectedAgentId = getConnectedAgents(state)[0]?.id ?? null
    selectedPetId = state.pets[0]?.id ?? ''
    closeModal()
    showToast('已恢复默认桌宠数据。')
  }

  function toggleSetting(key: keyof ManagerSettings, checked: boolean): void {
    setState(updateSetting(state, key, checked))
  }

  function showServiceStatus(): void {
    showToast(`本地服务：正常 · 数据存储：localStorage · Agent：${connectedAgents.length} · 桌宠：${state.pets.length}`)
  }

  function openAgentFromFloating(agentId: string): void {
    activeTab = 'agents'
    selectedAgentId = agentId
    contextMenu = null
  }

  function selectPetFromKeyboard(event: KeyboardEvent, petId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectedPetId = petId
    }
  }

  function selectAgentFromKeyboard(event: KeyboardEvent, agentId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectedAgentId = agentId
    }
  }

  function openFloatingFromKeyboard(event: KeyboardEvent, agentId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openAgentFromFloating(agentId)
    }
  }

  async function startManagerDrag(event: PointerEvent): Promise<void> {
    if (event.button !== 0 || !isTauriEnvironment()) {
      return
    }

    event.preventDefault()

    try {
      await TauriWindow.getCurrent().startDragging()
    } catch {
      showToast('窗口拖动暂不可用。', 'error')
    }
  }

  async function hideManagerWindow(): Promise<void> {
    if (!isTauriEnvironment()) {
      return
    }

    try {
      await TauriWindow.getCurrent().hide()
    } catch {
      showToast('关闭管理窗口失败。', 'error')
    }
  }

  async function minimizeManagerWindow(): Promise<void> {
    if (!isTauriEnvironment()) {
      return
    }

    try {
      await TauriWindow.getCurrent().minimize()
    } catch {
      showToast('最小化窗口失败。', 'error')
    }
  }

  async function toggleManagerMaximize(): Promise<void> {
    if (!isTauriEnvironment()) {
      return
    }

    try {
      await TauriWindow.getCurrent().toggleMaximize()
    } catch {
      showToast('切换窗口大小失败。', 'error')
    }
  }

  function handleFloatingContextMenu(event: MouseEvent, agentId: string): void {
    event.preventDefault()
    contextMenu = {
      agentId,
      x: event.clientX,
      y: event.clientY,
    }
  }

  function startFloatingDrag(event: PointerEvent, agentId: string): void {
    if (event.button !== 0) {
      return
    }

    const position = getFloatingPosition(agentId)
    draggingAgentId = agentId
    dragOffset = {
      x: event.clientX - position.x,
      y: event.clientY - position.y,
    }
    window.addEventListener('pointermove', handleFloatingDrag)
    window.addEventListener('pointerup', stopFloatingDrag, { once: true })
  }

  function handleFloatingDrag(event: PointerEvent): void {
    if (!draggingAgentId) {
      return
    }

    floatingPositions = {
      ...floatingPositions,
      [draggingAgentId]: {
        x: Math.max(12, event.clientX - dragOffset.x),
        y: Math.max(12, event.clientY - dragOffset.y),
      },
    }
  }

  function stopFloatingDrag(): void {
    draggingAgentId = null
    window.removeEventListener('pointermove', handleFloatingDrag)
  }

  function getFloatingPosition(agentId: string): FloatingPosition {
    const index = awakeAgents.findIndex((agent) => agent.id === agentId)
    return floatingPositions[agentId] ?? {
      x: Math.max(24, window.innerWidth - 190),
      y: Math.max(24, window.innerHeight - 160 - index * 126),
    }
  }

  function floatingStyle(agentId: string): string {
    const position = getFloatingPosition(agentId)
    return `left: ${position.x}px; top: ${position.y}px;`
  }

  function currentPetForAgent(agent: AgentRecord): PetRecord | null {
    return getPetById(state, agent.boundPetId)
  }

  function petAvatarClass(pet: PetRecord | null): string {
    return pet?.avatar ?? 'pink'
  }

  async function syncMainPetWindow(): Promise<void> {
    if (!isTauriEnvironment()) {
      return
    }

    try {
      const mainWindow = await TauriWindow.getByLabel('main')
      if (!mainWindow) {
        return
      }

      if (getAwakeAgents(state).length > 0) {
        await mainWindow.show()
      } else {
        await mainWindow.hide()
      }
    } catch {
      // The manager remains useful even if native window sync is unavailable.
    }
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : '操作失败，请重试。'
  }

  function isTauriEnvironment(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
  }
</script>

<svelte:window on:click={() => (contextMenu = null)} />

<main class="manager-shell">
  <aside class="manager-sidebar" aria-label="Agent2Pet 管理导航">
    <div
      class="manager-titlebar"
      role="presentation"
      data-tauri-drag-region
      on:pointerdown={startManagerDrag}
    >
      <div class="window-controls" aria-label="窗口控制">
        <button
          type="button"
          class="control red"
          aria-label="关闭管理窗口"
          on:pointerdown|stopPropagation
          on:click={hideManagerWindow}
        ></button>
        <button
          type="button"
          class="control yellow"
          aria-label="最小化管理窗口"
          on:pointerdown|stopPropagation
          on:click={minimizeManagerWindow}
        ></button>
        <button
          type="button"
          class="control green"
          aria-label="最大化或还原管理窗口"
          on:pointerdown|stopPropagation
          on:click={toggleManagerMaximize}
        ></button>
      </div>
      <p class="manager-title">Agent2Pet</p>
    </div>

    <nav class="manager-nav">
      {#each navItems as item}
        <button
          type="button"
          class:active={activeTab === item.id}
          aria-pressed={activeTab === item.id}
          on:click={() => (activeTab = item.id)}
        >
          <span class={`nav-icon ${item.icon}`} aria-hidden="true"></span>
          {item.label}
        </button>
      {/each}
    </nav>

    <button type="button" class="service-status" aria-label="本地服务状态" on:click={showServiceStatus}>
      <span class="status-dot online"></span>
      <span>
        <strong>本地服务正常</strong>
        <span>v0.1.0</span>
      </span>
    </button>
  </aside>

  <section class="manager-content">
    <header
      class="manager-topbar"
      role="presentation"
      data-tauri-drag-region
      on:pointerdown={startManagerDrag}
    >
      <h1>
        {#if activeTab === 'pets'}
          桌宠
        {:else if activeTab === 'agents'}
          Agent
        {:else}
          设置
        {/if}
      </h1>
    </header>

    <div class="manager-body">
    {#if activeTab === 'pets'}
      <header class="manager-body-header">
        <p>管理已添加的桌宠模型与绑定情况</p>
        <button type="button" class="primary-action" on:click={() => openModal({ type: 'add-pet' })}>
          添加桌宠
        </button>
      </header>

      <section class="content-section" aria-labelledby="pets-heading">
        <h2 id="pets-heading">已添加桌宠</h2>
        <div class="pet-grid">
          {#each state.pets as pet}
            <div
              class:selected={selectedPetId === pet.id}
              class="pet-card"
              role="button"
              tabindex="0"
              aria-pressed={selectedPetId === pet.id}
              on:click={() => (selectedPetId = pet.id)}
              on:keydown={(event) => selectPetFromKeyboard(event, pet.id)}
            >
              <div class={`pet-avatar ${pet.avatar}`} aria-hidden="true"></div>
              <div class="pet-copy">
                <h3>{pet.name}</h3>
                <p>类型：{pet.type}</p>
                <p>当前绑定：{getBoundAgentName(state, pet)}</p>
                <p>
                  状态：
                  <span class={`status-dot ${pet.status === 'bound' ? 'online' : 'idle'}`}></span>
                  {getPetStateLabel(pet)}
                </p>
                <span>{getPetNote(pet)}</span>
                <div class="card-actions">
                  <button
                    type="button"
                    class="primary-action compact"
                    on:click|stopPropagation={() => openModal({ type: 'preview-pet', petId: pet.id })}
                  >
                    预览
                  </button>
                  <button
                    type="button"
                    class="secondary-action compact"
                    on:click|stopPropagation={() => openModal({ type: 'edit-pet', petId: pet.id })}
                  >
                    编辑
                  </button>
                </div>
              </div>
            </div>
          {/each}
        </div>
      </section>

      <p class="manager-footnote">一个 Agent 可绑定一个桌宠；未绑定的桌宠可在 Agent 页面分配。</p>
    {:else if activeTab === 'agents'}
      <header class="manager-body-header">
        <p>管理已接入的 Agent 与桌宠绑定关系</p>
      </header>

      <section class="content-section" aria-labelledby="pending-heading">
        <h2 id="pending-heading">待批准请求</h2>
        {#if pendingAgents.length === 0}
          <div class="empty-state">暂无待批准请求</div>
        {:else}
          {#each pendingAgents as agent}
            <article class="agent-request">
              <div class="pet-avatar feibi small" aria-hidden="true"></div>
              <div>
                <h3>{agent.name}</h3>
                <p>类型：{agent.type}</p>
                <p>来源：{agent.source}</p>
                <p>请求权限：{agent.permissions.join('、')}</p>
              </div>
              <div class="request-actions">
                <button
                  type="button"
                  class="secondary-action"
                  on:click={() => openModal({ type: 'reject-agent', agentId: agent.id })}
                >
                  拒绝
                </button>
                <button
                  type="button"
                  class="primary-action"
                  on:click={() => openModal({ type: 'allow-agent', agentId: agent.id })}
                >
                  允许并选择桌宠
                </button>
              </div>
            </article>
          {/each}
        {/if}
      </section>

      <section class="content-section" aria-labelledby="agents-heading">
        <h2 id="agents-heading">已接入</h2>
        <div class="agent-list">
          {#each connectedAgents as agent}
            {@const pet = currentPetForAgent(agent)}
            <div
              class:selected={selectedAgentId === agent.id}
              class="agent-card"
              role="button"
              tabindex="0"
              aria-pressed={selectedAgentId === agent.id}
              on:click={() => (selectedAgentId = agent.id)}
              on:keydown={(event) => selectAgentFromKeyboard(event, agent.id)}
            >
              <div class={`pet-avatar ${petAvatarClass(pet)} small`} aria-hidden="true"></div>
              <div class="agent-copy">
                <h3>{agent.name}</h3>
                <p><span class="status-dot online"></span>连接状态：已接入</p>
                <p>当前桌宠：{pet?.name ?? '未绑定'}</p>
                <p><span class="status-dot idle"></span>桌宠状态：{getPetDisplayLabel(agent)}</p>
                <p>{getAgentDisplayNote(agent)}</p>
              </div>
              <div class="agent-actions">
                {#if agent.boundPetId}
                  {#if agent.petDisplayStatus === 'awake'}
                    <button
                      type="button"
                      class="primary-action compact"
                      on:click|stopPropagation={() => restAgent(agent.id)}
                    >
                      让它休息
                    </button>
                  {:else}
                    <button
                      type="button"
                      class="primary-action compact"
                      on:click|stopPropagation={() => wakeAgent(agent.id)}
                    >
                      唤醒桌宠
                    </button>
                  {/if}
                {:else}
                  <button type="button" class="primary-action compact" disabled>未绑定</button>
                {/if}
                <button
                  type="button"
                  class="secondary-action compact"
                  on:click|stopPropagation={() => openModal({ type: 'change-pet', agentId: agent.id })}
                >
                  更换桌宠
                </button>
              </div>
            </div>
          {/each}
        </div>
      </section>
    {:else}
      <header class="manager-body-header">
        <p>调整 Agent2Pet 的基础行为</p>
      </header>

      <section class="settings-list" aria-label="设置">
        <label>
          <span>
            <strong>开机启动</strong>
            <small>系统级自启暂未接入，当前仅保存管理界面偏好</small>
          </span>
          <input
            type="checkbox"
            checked={state.settings.startOnLogin}
            on:change={(event) => toggleSetting('startOnLogin', event.currentTarget.checked)}
          />
        </label>
        <label>
          <span>
            <strong>Agent 开始任务时自动唤醒桌宠</strong>
            <small>后续接入真实 Agent 事件后生效</small>
          </span>
          <input
            type="checkbox"
            checked={state.settings.autoWakeOnTaskStart}
            on:change={(event) => toggleSetting('autoWakeOnTaskStart', event.currentTarget.checked)}
          />
        </label>
        <label>
          <span>
            <strong>显示气泡消息</strong>
            <small>控制管理窗口模拟桌宠的提示气泡</small>
          </span>
          <input
            type="checkbox"
            checked={state.settings.showBubbleMessage}
            on:change={(event) => toggleSetting('showBubbleMessage', event.currentTarget.checked)}
          />
        </label>
        <label>
          <span>
            <strong>开发者模式</strong>
            <small>显示本地状态和重置演示数据入口</small>
          </span>
          <input
            type="checkbox"
            checked={state.settings.developerMode}
            on:change={(event) => toggleSetting('developerMode', event.currentTarget.checked)}
          />
        </label>
      </section>

      {#if state.settings.developerMode}
        <section class="developer-panel">
          <h2>调试信息</h2>
          <p>agents 数量：{state.agents.length}</p>
          <p>pets 数量：{state.pets.length}</p>
          <p>localStorage key：{MANAGER_STATE_STORAGE_KEY}</p>
          <button type="button" class="secondary-action" on:click={() => openModal({ type: 'reset-demo' })}>
            重置演示数据
          </button>
        </section>
      {/if}
    {/if}
    </div>
  </section>

  {#each awakeAgents as agent}
    {@const pet = currentPetForAgent(agent)}
    <div
      class="floating-pet"
      style={floatingStyle(agent.id)}
      role="button"
      tabindex="0"
      aria-label={`打开 ${agent.name} 的 Agent 页面`}
      on:click|stopPropagation={() => openAgentFromFloating(agent.id)}
      on:contextmenu={(event) => handleFloatingContextMenu(event, agent.id)}
      on:keydown={(event) => openFloatingFromKeyboard(event, agent.id)}
      on:pointerdown={(event) => startFloatingDrag(event, agent.id)}
    >
      <div class={`pet-avatar ${petAvatarClass(pet)} small`} aria-hidden="true"></div>
      {#if state.settings.showBubbleMessage}
        <span>{agent.name} 正在待命</span>
      {/if}
    </div>
  {/each}

  {#if contextMenu}
    <div class="floating-menu" role="menu" style={`left: ${contextMenu.x}px; top: ${contextMenu.y}px;`}>
      <button type="button" on:click={() => restAgent(contextMenu!.agentId)}>让它休息</button>
      <button type="button" on:click={() => openAgentFromFloating(contextMenu!.agentId)}>打开 Agent 页面</button>
      <button
        type="button"
        on:click={() => {
          openModal({ type: 'change-pet', agentId: contextMenu!.agentId })
          contextMenu = null
        }}
      >
        更换桌宠
      </button>
    </div>
  {/if}

  <div class="toast-stack" aria-live="polite">
    {#each toasts as toast}
      <div class={`toast ${toast.tone}`}>{toast.message}</div>
    {/each}
  </div>

  {#if modal}
    <div class="modal-backdrop" role="presentation">
      <section class="modal-panel" role="dialog" aria-modal="true" tabindex="-1">
        {#if modal.type === 'reject-agent' && selectedModalAgent}
          <h2>拒绝接入请求？</h2>
          <p>拒绝后，该 Agent 将无法向 Agent2Pet 发送状态事件。</p>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="danger-action" on:click={() => rejectAgent(selectedModalAgent)}>
              拒绝
            </button>
          </div>
        {:else if modal.type === 'allow-agent'}
          <h2>选择桌宠</h2>
          {#if availablePets.length === 0}
            <p>暂无可用桌宠，请先添加桌宠或解绑已有桌宠。</p>
          {:else}
            <div class="choice-list">
              {#each availablePets as pet}
                <label class:selected={selectedModalPetId === pet.id}>
                  <input type="radio" bind:group={selectedModalPetId} value={pet.id} />
                  <span class={`pet-avatar ${pet.avatar} tiny`} aria-hidden="true"></span>
                  <span>{pet.name}</span>
                </label>
              {/each}
            </div>
          {/if}
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="primary-action" disabled={!selectedModalPetId} on:click={allowAgent}>
              确认
            </button>
          </div>
        {:else if modal.type === 'change-pet' && selectedModalAgent}
          <h2>更换桌宠</h2>
          {#if modalPetChoices.length <= 1}
            <p>暂无其他可用桌宠。</p>
          {/if}
          <div class="choice-list">
            {#each modalPetChoices as pet}
              <label class:selected={selectedModalPetId === pet.id}>
                <input type="radio" bind:group={selectedModalPetId} value={pet.id} />
                <span class={`pet-avatar ${pet.avatar} tiny`} aria-hidden="true"></span>
                <span>{pet.name}</span>
                {#if pet.id === selectedModalAgent.boundPetId}
                  <em>当前使用中</em>
                {/if}
              </label>
            {/each}
          </div>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="primary-action" disabled={!selectedModalPetId} on:click={confirmChangePet}>
              确认更换
            </button>
          </div>
        {:else if modal.type === 'add-pet'}
          <h2>添加桌宠</h2>
          <div class="form-grid">
            <label>
              桌宠名称
              <input type="text" bind:value={petForm.name} placeholder="请输入桌宠名称" />
            </label>
            <label>
              类型
              <select bind:value={petForm.type}>
                {#each petTypeOptions as option}
                  <option value={option}>{option}</option>
                {/each}
              </select>
            </label>
            <label>
              内置头像
              <select bind:value={petForm.avatar}>
                {#each avatarOptions as option}
                  <option value={option.id}>{option.label}</option>
                {/each}
              </select>
            </label>
            <button type="button" class="secondary-action placeholder-action" disabled>
              上传预览图（占位）
            </button>
            {#if petFormError}
              <p class="form-error">{petFormError}</p>
            {/if}
          </div>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="primary-action" on:click={submitAddPet}>添加</button>
          </div>
        {:else if modal.type === 'edit-pet' && selectedModalPet}
          <h2>编辑桌宠</h2>
          <div class="form-grid">
            <label>
              桌宠名称
              <input type="text" bind:value={petForm.name} />
            </label>
            <label>
              类型
              <select bind:value={petForm.type}>
                {#each petTypeOptions as option}
                  <option value={option}>{option}</option>
                {/each}
              </select>
            </label>
            <p class="modal-hint">绑定关系请在 Agent 页面通过“更换桌宠”处理。</p>
            {#if petFormError}
              <p class="form-error">{petFormError}</p>
            {/if}
          </div>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="primary-action" on:click={submitEditPet}>保存</button>
          </div>
        {:else if modal.type === 'preview-pet' && selectedModalPet}
          {@const boundAgent = getAgentById(state, selectedModalPet.boundAgentId)}
          <h2>{selectedModalPet.name}</h2>
          <div class="preview-layout">
            <div class={`pet-avatar ${selectedModalPet.avatar} preview`} aria-hidden="true"></div>
            <div>
              <p>类型：{selectedModalPet.type}</p>
              <p>绑定情况：{boundAgent?.name ?? '未绑定'}</p>
              <p>显示状态：{selectedModalPet.displayStatus === 'visible' ? '显示中' : '隐藏'}</p>
              {#if !boundAgent}
                <p class="modal-hint">该桌宠尚未绑定 Agent</p>
              {/if}
            </div>
          </div>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>关闭</button>
            {#if boundAgent}
              {#if boundAgent.petDisplayStatus === 'awake'}
                <button type="button" class="primary-action" on:click={() => restAgent(boundAgent.id)}>
                  让它休息
                </button>
              {:else}
                <button type="button" class="primary-action" on:click={() => wakeAgent(boundAgent.id)}>
                  唤醒桌宠
                </button>
              {/if}
            {/if}
          </div>
        {:else if modal.type === 'reset-demo'}
          <h2>重置演示数据？</h2>
          <p>这会清空当前本地配置并恢复默认 Agent 与桌宠数据。</p>
          <div class="modal-actions">
            <button type="button" class="secondary-action" on:click={closeModal}>取消</button>
            <button type="button" class="danger-action" on:click={resetDemoData}>重置</button>
          </div>
        {/if}
      </section>
    </div>
  {/if}
</main>
