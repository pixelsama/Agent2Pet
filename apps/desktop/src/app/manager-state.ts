export const MANAGER_STATE_STORAGE_KEY = 'agent2pet:state'

export type AgentConnectionStatus = 'pending' | 'connected' | 'offline' | 'error'
export type PetDisplayStatus = 'awake' | 'sleeping'
export type PetBindingStatus = 'bound' | 'idle'
export type PetVisibilityStatus = 'visible' | 'hidden'

export type AgentRecord = {
  id: string
  name: string
  type: string
  source: string
  connectionStatus: AgentConnectionStatus
  boundPetId: string | null
  petDisplayStatus: PetDisplayStatus
  lastActivity: string
  permissions: string[]
}

export type PetRecord = {
  id: string
  name: string
  type: string
  boundAgentId: string | null
  status: PetBindingStatus
  displayStatus: PetVisibilityStatus
  avatar: string
  note: string
}

export type ManagerSettings = {
  autoWakeOnTaskStart: boolean
  showBubbleMessage: boolean
  startOnLogin: boolean
  developerMode: boolean
}

export type ManagerState = {
  agents: AgentRecord[]
  pets: PetRecord[]
  settings: ManagerSettings
}

export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

type BindResult = {
  state: ManagerState
  agentName: string
  petName: string
}

const DEFAULT_LAST_ACTIVITY = '刚刚'

export function createDefaultManagerState(): ManagerState {
  return {
    agents: [
      {
        id: 'codex-pending',
        name: 'Codex',
        type: 'Coding Agent',
        source: '本机 CLI',
        connectionStatus: 'pending',
        boundPetId: null,
        petDisplayStatus: 'sleeping',
        lastActivity: DEFAULT_LAST_ACTIVITY,
        permissions: ['发送状态事件', '显示气泡消息', '触发桌宠动作'],
      },
      {
        id: 'codex',
        name: 'Codex',
        type: 'Coding Agent',
        source: '本机 CLI',
        connectionStatus: 'connected',
        boundPetId: 'robot-cat',
        petDisplayStatus: 'awake',
        lastActivity: DEFAULT_LAST_ACTIVITY,
        permissions: ['发送状态事件', '显示气泡消息', '触发桌宠动作'],
      },
      {
        id: 'claude',
        name: 'Claude',
        type: 'Coding Agent',
        source: '本机 CLI',
        connectionStatus: 'connected',
        boundPetId: 'kitsune',
        petDisplayStatus: 'sleeping',
        lastActivity: DEFAULT_LAST_ACTIVITY,
        permissions: ['发送状态事件', '显示气泡消息', '触发桌宠动作'],
      },
      {
        id: 'gemini',
        name: 'Gemini CLI',
        type: 'Coding Agent',
        source: '本机 CLI',
        connectionStatus: 'connected',
        boundPetId: 'snow',
        petDisplayStatus: 'sleeping',
        lastActivity: DEFAULT_LAST_ACTIVITY,
        permissions: ['发送状态事件', '显示气泡消息', '触发桌宠动作'],
      },
    ],
    pets: [
      {
        id: 'robot-cat',
        name: '机器人猫',
        type: '像素桌宠',
        boundAgentId: 'codex',
        status: 'bound',
        displayStatus: 'visible',
        avatar: 'feibi',
        note: '正在桌面显示中',
      },
      {
        id: 'kitsune',
        name: '白狐狸',
        type: '像素桌宠',
        boundAgentId: 'claude',
        status: 'bound',
        displayStatus: 'hidden',
        avatar: 'orange',
        note: '当前处于休眠中',
      },
      {
        id: 'snow',
        name: '小雪兽',
        type: '像素桌宠',
        boundAgentId: 'gemini',
        status: 'bound',
        displayStatus: 'hidden',
        avatar: 'blue',
        note: '当前处于休眠中',
      },
      {
        id: 'rabbit',
        name: '粉兔',
        type: '像素桌宠',
        boundAgentId: null,
        status: 'idle',
        displayStatus: 'hidden',
        avatar: 'pink',
        note: '可分配给新的 Agent',
      },
    ],
    settings: {
      autoWakeOnTaskStart: true,
      showBubbleMessage: true,
      startOnLogin: false,
      developerMode: false,
    },
  }
}

export function loadManagerState(storage: StorageLike | null | undefined): ManagerState {
  if (!storage) {
    return createDefaultManagerState()
  }

  const rawState = storage.getItem(MANAGER_STATE_STORAGE_KEY)
  if (!rawState) {
    return createDefaultManagerState()
  }

  try {
    return normalizeState(JSON.parse(rawState) as Partial<ManagerState>)
  } catch {
    return createDefaultManagerState()
  }
}

export function saveManagerState(storage: StorageLike | null | undefined, state: ManagerState): void {
  storage?.setItem(MANAGER_STATE_STORAGE_KEY, JSON.stringify(normalizeState(state)))
}

export function clearManagerState(storage: StorageLike | null | undefined): void {
  storage?.removeItem(MANAGER_STATE_STORAGE_KEY)
}

export function rejectPendingAgent(state: ManagerState, agentId: string): ManagerState {
  return normalizeState({
    ...state,
    agents: state.agents.filter((agent) => agent.id !== agentId || agent.connectionStatus !== 'pending'),
  })
}

export function allowPendingAgentWithPet(
  state: ManagerState,
  agentId: string,
  petId: string,
): BindResult {
  const pendingAgent = state.agents.find(
    (agent) => agent.id === agentId && agent.connectionStatus === 'pending',
  )
  const targetPet = state.pets.find((pet) => pet.id === petId && pet.boundAgentId === null)
  if (!pendingAgent || !targetPet) {
    throw new Error('无法完成接入，请选择一个未绑定桌宠。')
  }

  const connectedAgent: AgentRecord = {
    ...pendingAgent,
    connectionStatus: 'connected',
    boundPetId: petId,
    petDisplayStatus: 'sleeping',
    lastActivity: DEFAULT_LAST_ACTIVITY,
  }

  const nextState = normalizeState({
    ...state,
    agents: state.agents.map((agent) => (agent.id === agentId ? connectedAgent : agent)),
    pets: state.pets.map((pet) => (
      pet.id === petId
        ? {
            ...pet,
            boundAgentId: agentId,
            status: 'bound',
            displayStatus: 'hidden',
          }
        : pet
    )),
  })

  return {
    state: nextState,
    agentName: connectedAgent.name,
    petName: targetPet.name,
  }
}

export function wakeAgentPet(state: ManagerState, agentId: string): BindResult {
  const agent = findConnectedAgent(state, agentId)
  const pet = findBoundPet(state, agent)

  return {
    state: normalizeState({
      ...state,
      agents: state.agents.map((item) => (
        item.id === agentId ? { ...item, petDisplayStatus: 'awake', lastActivity: DEFAULT_LAST_ACTIVITY } : item
      )),
      pets: state.pets.map((item) => (
        item.id === pet.id ? { ...item, displayStatus: 'visible' } : item
      )),
    }),
    agentName: agent.name,
    petName: pet.name,
  }
}

export function restAgentPet(state: ManagerState, agentId: string): BindResult {
  const agent = findConnectedAgent(state, agentId)
  const pet = findBoundPet(state, agent)

  return {
    state: normalizeState({
      ...state,
      agents: state.agents.map((item) => (
        item.id === agentId ? { ...item, petDisplayStatus: 'sleeping', lastActivity: DEFAULT_LAST_ACTIVITY } : item
      )),
      pets: state.pets.map((item) => (
        item.id === pet.id ? { ...item, displayStatus: 'hidden' } : item
      )),
    }),
    agentName: agent.name,
    petName: pet.name,
  }
}

export function changeAgentPet(state: ManagerState, agentId: string, nextPetId: string): BindResult {
  const agent = findConnectedAgent(state, agentId)
  const currentPetId = agent.boundPetId
  const nextPet = state.pets.find((pet) => pet.id === nextPetId)

  if (!nextPet || (nextPet.boundAgentId !== null && nextPet.id !== currentPetId)) {
    throw new Error('请选择当前桌宠或未绑定桌宠。')
  }

  const nextState = normalizeState({
    ...state,
    agents: state.agents.map((item) => (
      item.id === agentId ? { ...item, boundPetId: nextPetId, lastActivity: DEFAULT_LAST_ACTIVITY } : item
    )),
    pets: state.pets.map((pet) => {
      if (pet.id === currentPetId && pet.id !== nextPetId) {
        return {
          ...pet,
          boundAgentId: null,
          status: 'idle',
          displayStatus: 'hidden',
        }
      }

      if (pet.id === nextPetId) {
        return {
          ...pet,
          boundAgentId: agentId,
          status: 'bound',
          displayStatus: agent.petDisplayStatus === 'awake' ? 'visible' : 'hidden',
        }
      }

      return pet
    }),
  })

  return {
    state: nextState,
    agentName: agent.name,
    petName: nextPet.name,
  }
}

export function addPet(state: ManagerState, input: { name: string; type: string; avatar: string }): ManagerState {
  const name = input.name.trim()
  if (!name) {
    throw new Error('请输入桌宠名称。')
  }

  return normalizeState({
    ...state,
    pets: [
      ...state.pets,
      {
        id: createId(name),
        name,
        type: input.type,
        boundAgentId: null,
        status: 'idle',
        displayStatus: 'hidden',
        avatar: input.avatar,
        note: '可分配给新的 Agent',
      },
    ],
  })
}

export function editPet(state: ManagerState, petId: string, input: { name: string; type: string }): ManagerState {
  const name = input.name.trim()
  if (!name) {
    throw new Error('请输入桌宠名称。')
  }

  return normalizeState({
    ...state,
    pets: state.pets.map((pet) => (
      pet.id === petId ? { ...pet, name, type: input.type } : pet
    )),
  })
}

export function updateSetting<K extends keyof ManagerSettings>(
  state: ManagerState,
  key: K,
  value: ManagerSettings[K],
): ManagerState {
  return {
    ...state,
    settings: {
      ...state.settings,
      [key]: value,
    },
  }
}

export function getPendingAgents(state: ManagerState): AgentRecord[] {
  return state.agents.filter((agent) => agent.connectionStatus === 'pending')
}

export function getConnectedAgents(state: ManagerState): AgentRecord[] {
  return state.agents.filter((agent) => agent.connectionStatus !== 'pending')
}

export function getAvailablePets(state: ManagerState): PetRecord[] {
  return state.pets.filter((pet) => pet.boundAgentId === null)
}

export function getBindablePetsForAgent(state: ManagerState, agentId: string): PetRecord[] {
  const agent = state.agents.find((item) => item.id === agentId)
  return state.pets.filter((pet) => pet.boundAgentId === null || pet.id === agent?.boundPetId)
}

export function getPetById(state: ManagerState, petId: string | null): PetRecord | null {
  if (!petId) {
    return null
  }

  return state.pets.find((pet) => pet.id === petId) ?? null
}

export function getAgentById(state: ManagerState, agentId: string | null): AgentRecord | null {
  if (!agentId) {
    return null
  }

  return state.agents.find((agent) => agent.id === agentId) ?? null
}

export function getBoundAgentName(state: ManagerState, pet: PetRecord): string {
  return getAgentById(state, pet.boundAgentId)?.name ?? '未绑定'
}

export function getPetNote(pet: PetRecord): string {
  if (pet.boundAgentId === null) {
    return '可分配给新的 Agent'
  }

  return pet.displayStatus === 'visible' ? '正在桌面显示中' : '当前处于休眠中'
}

export function getPetStateLabel(pet: PetRecord): string {
  return pet.status === 'bound' ? '已绑定' : '空闲'
}

export function getPetDisplayLabel(agent: AgentRecord): string {
  return agent.petDisplayStatus === 'awake' ? '已唤醒' : '休眠中'
}

export function getAgentDisplayNote(agent: AgentRecord): string {
  return agent.petDisplayStatus === 'awake' ? '桌宠当前在桌面显示中' : '桌宠当前处于休眠中'
}

export function getAwakeAgents(state: ManagerState): AgentRecord[] {
  return getConnectedAgents(state).filter((agent) => (
    agent.boundPetId !== null && agent.petDisplayStatus === 'awake'
  ))
}

function normalizeState(input: Partial<ManagerState>): ManagerState {
  const fallback = createDefaultManagerState()
  const agents = Array.isArray(input.agents) ? input.agents : fallback.agents
  const pets = Array.isArray(input.pets) ? input.pets : fallback.pets
  const settings = {
    ...fallback.settings,
    ...(input.settings ?? {}),
  }

  const normalizedAgents = agents.map((agent) => ({
    ...agent,
    permissions: Array.isArray(agent.permissions) ? agent.permissions : [],
    boundPetId: agent.boundPetId ?? null,
    petDisplayStatus: agent.petDisplayStatus ?? 'sleeping',
  }))

  return {
    agents: normalizedAgents,
    pets: pets.map((pet) => ({
      ...pet,
      boundAgentId: pet.boundAgentId ?? null,
      status: pet.boundAgentId ? 'bound' : 'idle',
      displayStatus: pet.boundAgentId && pet.displayStatus === 'visible' ? 'visible' : 'hidden',
      note: getPetNote({
        ...pet,
        boundAgentId: pet.boundAgentId ?? null,
        status: pet.boundAgentId ? 'bound' : 'idle',
        displayStatus: pet.boundAgentId && pet.displayStatus === 'visible' ? 'visible' : 'hidden',
      }),
    })),
    settings,
  }
}

function findConnectedAgent(state: ManagerState, agentId: string): AgentRecord {
  const agent = state.agents.find((item) => item.id === agentId && item.connectionStatus === 'connected')
  if (!agent) {
    throw new Error('Agent 未接入。')
  }

  return agent
}

function findBoundPet(state: ManagerState, agent: AgentRecord): PetRecord {
  const pet = getPetById(state, agent.boundPetId)
  if (!pet) {
    throw new Error('该 Agent 尚未绑定桌宠。')
  }

  return pet
}

function createId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return `${slug || 'pet'}-${Date.now().toString(36)}`
}
