import {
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

describe('manager state', () => {
  it('loads default demo data when localStorage is empty', () => {
    const state = loadManagerState(createStorage())

    expect(state.agents.some((agent) => agent.connectionStatus === 'pending')).toBe(true)
    expect(state.pets).toHaveLength(4)
    expect(state.settings.showBubbleMessage).toBe(true)
  })

  it('persists and restores state from localStorage', () => {
    const storage = createStorage()
    const state = updateSetting(createDefaultManagerState(), 'developerMode', true)

    saveManagerState(storage, state)

    expect(loadManagerState(storage).settings.developerMode).toBe(true)
  })

  it('rejects a pending Agent without removing connected Agents', () => {
    const state = rejectPendingAgent(createDefaultManagerState(), 'codex-pending')

    expect(state.agents.find((agent) => agent.id === 'codex-pending')).toBeUndefined()
    expect(state.agents.find((agent) => agent.id === 'codex')).toBeDefined()
  })

  it('allows a pending Agent and binds an idle pet', () => {
    const result = allowPendingAgentWithPet(createDefaultManagerState(), 'codex-pending', 'rabbit')
    const agent = result.state.agents.find((item) => item.id === 'codex-pending')
    const pet = result.state.pets.find((item) => item.id === 'rabbit')

    expect(agent?.connectionStatus).toBe('connected')
    expect(agent?.boundPetId).toBe('rabbit')
    expect(agent?.petDisplayStatus).toBe('sleeping')
    expect(pet?.boundAgentId).toBe('codex-pending')
    expect(pet?.displayStatus).toBe('hidden')
  })

  it('wakes and rests an Agent pet without disconnecting the Agent', () => {
    const sleeping = restAgentPet(createDefaultManagerState(), 'codex').state
    const awake = wakeAgentPet(sleeping, 'codex').state

    expect(awake.agents.find((agent) => agent.id === 'codex')?.connectionStatus).toBe('connected')
    expect(awake.agents.find((agent) => agent.id === 'codex')?.petDisplayStatus).toBe('awake')
    expect(awake.pets.find((pet) => pet.id === 'robot-cat')?.displayStatus).toBe('visible')

    const resting = restAgentPet(awake, 'codex').state
    expect(resting.agents.find((agent) => agent.id === 'codex')?.connectionStatus).toBe('connected')
    expect(resting.pets.find((pet) => pet.id === 'robot-cat')?.displayStatus).toBe('hidden')
  })

  it('changes Agent pet binding and releases the previous pet', () => {
    const state = changeAgentPet(createDefaultManagerState(), 'codex', 'rabbit').state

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
