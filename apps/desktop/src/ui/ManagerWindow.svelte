<script lang="ts">
  type NavItem = {
    id: 'pets' | 'agents' | 'settings'
    label: string
    icon: string
  }

  type PetCard = {
    id: string
    name: string
    kind: string
    agent: string
    state: string
    note: string
    selected?: boolean
    available?: boolean
    tone: string
  }

  type AgentCard = {
    id: string
    name: string
    kind: string
    source: string
    pet: string
    petState: string
    action: string
    selected?: boolean
  }

  const navItems: NavItem[] = [
    { id: 'pets', label: '桌宠', icon: 'pet' },
    { id: 'agents', label: 'Agent', icon: 'agent' },
    { id: 'settings', label: '设置', icon: 'settings' },
  ]

  const pets: PetCard[] = [
    {
      id: 'feibi',
      name: 'feibi',
      kind: 'Codex 像素桌宠',
      agent: 'Codex',
      state: '已绑定',
      note: '正在桌面显示中',
      selected: true,
      available: true,
      tone: 'cyan',
    },
    {
      id: 'kitsune',
      name: '白狐狸',
      kind: '像素桌宠',
      agent: 'Claude',
      state: '已绑定',
      note: '当前处于休眠中',
      available: false,
      tone: 'orange',
    },
    {
      id: 'snow',
      name: '小雪兽',
      kind: '像素桌宠',
      agent: 'Gemini CLI',
      state: '已绑定',
      note: '当前处于休眠中',
      available: false,
      tone: 'blue',
    },
    {
      id: 'rabbit',
      name: '粉兔',
      kind: '像素桌宠',
      agent: '未绑定',
      state: '空闲',
      note: '可分配给新的 Agent',
      available: false,
      tone: 'pink',
    },
  ]

  const pendingAgent = {
    name: 'Codex',
    kind: 'Coding Agent',
    source: '本机 CLI',
    permissions: '发送状态事件、显示气泡消息、触发桌宠动作',
  }

  const agents: AgentCard[] = [
    {
      id: 'codex',
      name: 'Codex',
      kind: 'Coding Agent',
      source: '本机 CLI',
      pet: 'feibi',
      petState: '已唤醒',
      action: '让它休息',
      selected: true,
    },
    {
      id: 'claude',
      name: 'Claude',
      kind: 'Coding Agent',
      source: '本机 CLI',
      pet: '白狐狸',
      petState: '休眠中',
      action: '唤醒桌宠',
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      kind: 'Coding Agent',
      source: '本机 CLI',
      pet: '小雪兽',
      petState: '休眠中',
      action: '唤醒桌宠',
    },
  ]

  let activeTab: NavItem['id'] = 'pets'
</script>

<main class="manager-shell">
  <aside class="manager-sidebar" aria-label="Agent2Pet 管理导航">
    <div class="window-controls" aria-hidden="true" data-tauri-drag-region>
      <span class="control red"></span>
      <span class="control yellow"></span>
      <span class="control green"></span>
    </div>

    <p class="manager-title" data-tauri-drag-region>Agent2Pet</p>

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

    <section class="service-status" aria-label="本地服务状态">
      <span class="status-dot online"></span>
      <div>
        <strong>本地服务正常</strong>
        <span>v0.1.0</span>
      </div>
    </section>
  </aside>

  <section class="manager-content">
    {#if activeTab === 'pets'}
      <header class="manager-header">
        <div data-tauri-drag-region>
          <h1>桌宠</h1>
          <p>管理已添加的桌宠模型与绑定情况</p>
        </div>
        <button type="button" class="primary-action">添加桌宠</button>
      </header>

      <section class="content-section" aria-labelledby="pets-heading">
        <h2 id="pets-heading">已添加桌宠</h2>
        <div class="pet-grid">
          {#each pets as pet}
            <article class:selected={pet.selected} class="pet-card">
              <div class={`pet-avatar ${pet.available ? 'feibi' : pet.tone}`} aria-hidden="true"></div>
              <div class="pet-copy">
                <h3>{pet.name}</h3>
                <p>类型：{pet.kind}</p>
                <p>当前绑定：{pet.agent}</p>
                <p>
                  状态：
                  <span class:muted={!pet.available} class="status-dot {pet.available ? 'online' : 'idle'}"></span>
                  {pet.state}
                </p>
                <span>{pet.note}</span>
                <div class="card-actions">
                  <button type="button" class="primary-action compact">预览</button>
                  <button type="button" class="secondary-action compact">编辑</button>
                </div>
              </div>
            </article>
          {/each}
        </div>
      </section>

      <p class="manager-footnote">一个 Agent 可绑定一个桌宠；未绑定的桌宠可在 Agent 页面分配。</p>
    {:else if activeTab === 'agents'}
      <header class="manager-header">
        <div data-tauri-drag-region>
          <h1>Agent</h1>
          <p>管理已接入的 Agent 与桌宠绑定关系</p>
        </div>
      </header>

      <section class="content-section" aria-labelledby="pending-heading">
        <h2 id="pending-heading">待批准请求</h2>
        <article class="agent-request">
          <div class="pet-avatar feibi small" aria-hidden="true"></div>
          <div>
            <h3>{pendingAgent.name}</h3>
            <p>类型：{pendingAgent.kind}</p>
            <p>来源：{pendingAgent.source}</p>
            <p>请求权限：{pendingAgent.permissions}</p>
          </div>
          <div class="request-actions">
            <button type="button" class="secondary-action">拒绝</button>
            <button type="button" class="primary-action">允许并选择桌宠</button>
          </div>
        </article>
      </section>

      <section class="content-section" aria-labelledby="agents-heading">
        <h2 id="agents-heading">已接入</h2>
        <div class="agent-list">
          {#each agents as agent}
            <article class:selected={agent.selected} class="agent-card">
              <div class="pet-avatar feibi small" aria-hidden="true"></div>
              <div class="agent-copy">
                <h3>{agent.name}</h3>
                <p><span class="status-dot online"></span>连接状态：已接入</p>
                <p>当前桌宠：{agent.pet}</p>
                <p><span class="status-dot idle"></span>桌宠状态：{agent.petState}</p>
              </div>
              <div class="agent-actions">
                <button type="button" class="primary-action compact">{agent.action}</button>
                <button type="button" class="secondary-action compact">更换桌宠</button>
              </div>
            </article>
          {/each}
        </div>
      </section>
    {:else}
      <header class="manager-header">
        <div data-tauri-drag-region>
          <h1>设置</h1>
          <p>桌宠窗口、事件服务与调试能力</p>
        </div>
      </header>

      <section class="settings-list" aria-label="设置">
        <label>
          <span>
            <strong>启动时显示桌宠</strong>
            <small>保持主桌宠窗口开机后可见</small>
          </span>
          <input type="checkbox" checked />
        </label>
        <label>
          <span>
            <strong>只监听本机事件</strong>
            <small>事件服务绑定到 127.0.0.1:7788</small>
          </span>
          <input type="checkbox" checked disabled />
        </label>
        <label>
          <span>
            <strong>开发调试浮层</strong>
            <small>通过 VITE_DESKTOP_PET_DEBUG 或 URL 参数开启</small>
          </span>
          <input type="checkbox" />
        </label>
      </section>
    {/if}
  </section>
</main>
