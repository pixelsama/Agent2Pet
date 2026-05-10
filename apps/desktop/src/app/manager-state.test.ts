import {
  addPendingAgent,
  addPet,
  allowPendingAgentWithPet,
  changeAgentPet,
  createDefaultManagerState,
  editPet,
  getAvailablePets,
  loadManagerState,
  MANAGER_STATE_STORAGE_KEY,
  rejectPendingAgent,
  restAgentPet,
  saveManagerState,
  updateSetting,
  wakeAgentPet,
  type ManagerState,
  type StorageLike,
} from './manager-state'

function createStorage(seed: Record<string, string> = {}): StorageLike {
  const store = new Map(Object.entries(seed))

  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
    removeItem: (key) => {
      store.delete(key)
    },
  }
}

/**
 * Returns a state fixture with a pending agent and a connected agent
 * pre-populated, so the tests that exercise agent transitions have realistic
 * data without depending on the hardcoded default demo data.
 */
function createStateWithAgents(): ManagerState {
  let state = createDefaultManagerState()

  // Add a pending agent.
  state = addPendingAgent(state, {
    id: 'codex-pending',
    name: 'Codex',
    agent_type: 'Coding Agent',
    source: 'codex-cli-pending',
    permissions: ['发送状态事件', '显示气泡消息'],
  })

  // Add a connected agent bound to robot-cat by going through the approval flow.
  state = addPendingAgent(state, {
    id: 'codex',
    name: 'Codex',
    agent_type: 'Coding Agent',
    source: 'codex-cli',
    permissions: ['发送状态事件', '显示气泡消息', '触发桌宠动作'],
  })
  const approved = allowPendingAgentWithPet(state, 'codex', 'robot-cat')
  state = approved.state
  // Wake the connected agent so it has an awake pet for downstream tests.
  state = {
    ...state,
    agents: state.agents.map((a) =>
      a.id === 'codex' ? { ...a, petDisplayStatus: 'awake' } : a,
    ),
    pets: state.pets.map((p) =>
      p.id === 'robot-cat' ? { ...p, displayStatus: 'visible' } : p,
    ),
  }

  return state
}

describe('manager state', () => {
  it('loads a clean default state (no demo agents) when localStorage is empty', () => {
    const state = loadManagerState(createStorage())

    expect(state.agents).toHaveLength(0)
    expect(state.pets).toHaveLength(4)
    expect(state.settings.showBubbleMessage).toBe(true)
  })

  it('persists and restores state from localStorage', () => {
    const storage = createStorage()
    const state = updateSetting(createDefaultManagerState(), 'developerMode', true)

    saveManagerState(storage, state)

    expect(loadManagerState(storage).settings.developerMode).toBe(true)
  })

  it('addPendingAgent inserts a new pending agent', () => {
    const state = createDefaultManagerState()
    const next = addPendingAgent(state, {
      id: 'my-agent',
      name: 'My Agent',
      agent_type: 'Test Agent',
      source: 'my-agent-source',
      permissions: ['发送状态事件'],
    })

    expect(next.agents).toHaveLength(1)
    expect(next.agents[0].connectionStatus).toBe('pending')
    expect(next.agents[0].source).toBe('my-agent-source')
  })

  it('addPendingAgent ignores duplicate sources', () => {
    let state = createDefaultManagerState()
    state = addPendingAgent(state, {
      id: 'dup',
      name: 'Dup',
      agent_type: 'Test',
      source: 'same-source',
      permissions: [],
    })
    state = addPendingAgent(state, {
      id: 'dup2',
      name: 'Dup2',
      agent_type: 'Test',
      source: 'same-source',
      permissions: [],
    })

    expect(state.agents).toHaveLength(1)
  })

  it('rejects a pending Agent without removing connected Agents', () => {
    const state = rejectPendingAgent(createStateWithAgents(), 'codex-pending')

    expect(state.agents.find((agent) => agent.id === 'codex-pending')).toBeUndefined()
    expect(state.agents.find((agent) => agent.id === 'codex')).toBeDefined()
  })

  it('allows a pending Agent and binds an idle pet', () => {
    const base = createStateWithAgents()
    const result = allowPendingAgentWithPet(base, 'codex-pending', 'rabbit')
    const agent = result.state.agents.find((item) => item.id === 'codex-pending')
    const pet = result.state.pets.find((item) => item.id === 'rabbit')

    expect(agent?.connectionStatus).toBe('connected')
    expect(agent?.boundPetId).toBe('rabbit')
    expect(agent?.petDisplayStatus).toBe('sleeping')
    expect(pet?.boundAgentId).toBe('codex-pending')
    expect(pet?.displayStatus).toBe('hidden')
  })

  it('wakes and rests an Agent pet without disconnecting the Agent', () => {
    const base = createStateWithAgents()
    const sleeping = restAgentPet(base, 'codex').state
    const awake = wakeAgentPet(sleeping, 'codex').state

    expect(awake.agents.find((agent) => agent.id === 'codex')?.connectionStatus).toBe('connected')
    expect(awake.agents.find((agent) => agent.id === 'codex')?.petDisplayStatus).toBe('awake')
    expect(awake.pets.find((pet) => pet.id === 'robot-cat')?.displayStatus).toBe('visible')

    const resting = restAgentPet(awake, 'codex').state
    expect(resting.agents.find((agent) => agent.id === 'codex')?.connectionStatus).toBe('connected')
    expect(resting.pets.find((pet) => pet.id === 'robot-cat')?.displayStatus).toBe('hidden')
  })

  it('changes Agent pet binding and releases the previous pet', () => {
    const base = createStateWithAgents()
    const state = changeAgentPet(base, 'codex', 'rabbit').state

    expect(state.agents.find((agent) => agent.id === 'codex')?.boundPetId).toBe('rabbit')
    expect(state.pets.find((pet) => pet.id === 'robot-cat')?.boundAgentId).toBeNull()
    expect(state.pets.find((pet) => pet.id === 'robot-cat')?.status).toBe('idle')
    expect(state.pets.find((pet) => pet.id === 'rabbit')?.displayStatus).toBe('visible')
  })

  it('adds and edits pets', () => {
    const withPet = addPet(createDefaultManagerState(), {
      name: '新桌宠',
      type: 'GIF 桌宠',
      avatar: 'blue',
    })
    const added = withPet.pets.find((pet) => pet.name === '新桌宠')

    expect(added?.status).toBe('idle')
    expect(getAvailablePets(withPet).some((pet) => pet.name === '新桌宠')).toBe(true)

    const edited = editPet(withPet, added!.id, {
      name: '新名字',
      type: '自定义',
    })

    expect(edited.pets.find((pet) => pet.id === added!.id)?.name).toBe('新名字')
  })

  it('falls back to defaults when stored data is invalid', () => {
    const storage = createStorage({
      [MANAGER_STATE_STORAGE_KEY]: '{bad json',
    })

    expect(loadManagerState(storage).pets).toHaveLength(4)
  })
})
