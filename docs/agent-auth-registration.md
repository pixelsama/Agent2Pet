# Agent 认证与注册系统

> 实现于 2026-05-10 · 对应 commit `d860841`

---

## 概述

本文档描述 Agent2Pet 的 Agent 认证注册系统的设计、数据流、各层实现与使用方式。

在此功能之前，任何进程只要知道本地端口（默认 `7788`）就可以向桌宠发送事件。
注册系统的目标是：

- **明确身份**：每个 Agent 先声明自己是谁，用户才能知道谁在控制桌宠。
- **用户授权**：用户在管理界面审批后，Agent 才能正常发送事件。
- **可审计**：注册表持久化，重启不丢失，用户随时可以查看已接入的 Agent。

---

## 整体数据流

```text
Agent（CLI 或其他进程）
    │
    │  POST /register  { source, name, agent_type, permissions }
    ▼
Rust Axum 事件服务器
    │  ├─ 写入内存注册表（状态: pending）
    │  ├─ 持久化到 agent-registry.json
    │  └─ emit Tauri 事件 "agent-register" → 前端
    │
    ▼
ManagerWindow.svelte（onMount 监听 "agent-register"）
    │  ├─ addPendingAgent() 插入 state
    │  ├─ 切换到 Agent 标签页
    │  └─ 显示 toast "新的 Agent 注册请求：xxx"
    │
用户点击「允许并选择桌宠」
    │
    ▼
ManagerWindow 调用 invoke('approve_agent', { source })
    │
    ▼
Rust tauri command approve_agent
    │  ├─ 注册表状态 pending → connected
    │  └─ 持久化更新
    │
    ▼
Agent 后续 POST /event { source: "codex", event: "task_started", ... }
    │
Rust handle_event
    │  ├─ is_source_connected("codex") → true → 正常处理
    │  └─ is_source_connected("unknown") → false → 403
```

---

## 实现层级

### 1. Rust — `agent_registry.rs`

#### 数据结构

```rust
pub struct AgentRegistration {
    pub id: String,           // 等同于 source，唯一标识
    pub name: String,         // Agent 自报名称，如 "Codex"
    pub agent_type: String,   // 如 "Coding Agent"
    pub source: String,       // 主键，如 "codex-cli"
    pub status: AgentStatus,  // pending / connected / rejected
    pub permissions: Vec<String>,
    pub registered_at: String, // RFC 3339 时间戳
}

pub enum AgentStatus { Pending, Connected, Rejected }
```

#### 关键方法

| 方法 | 说明 |
|------|------|
| `register(name, agent_type, source, permissions)` | 插入新 Agent（若 source 已存在则直接返回现有记录） |
| `approve(source)` | pending → connected |
| `reject(source)` | 任意状态 → rejected |
| `is_source_connected(source)` | `/event` 端点鉴权用 |
| `find_by_source(source)` | `/register/status` 查询用 |

#### 持久化

注册表保存为 JSON 文件，路径：

```
~/Library/Application Support/com.pixelsama.agent2pet/agent-registry.json
```

每次调用 `register` / `approve` / `reject` 后自动写入。启动时从文件加载，文件不存在或解析失败则以空注册表启动（不会 panic）。

---

### 2. Rust — `event_server.rs` 新增路由

#### `POST /register`

**请求体：**

```json
{
  "source": "codex-cli",
  "name": "Codex",
  "agent_type": "Coding Agent",
  "permissions": ["发送状态事件", "显示气泡消息"]
}
```

> `name`、`agent_type`、`permissions` 均为可选字段。`source` 是唯一必填项。

**响应（首次注册，201）：**

```json
{
  "success": true,
  "agent_id": "codex-cli",
  "status": "pending",
  "message": "注册请求已提交，等待用户审批"
}
```

**响应（已存在，200）：**

```json
{
  "success": true,
  "agent_id": "codex-cli",
  "status": "connected",
  "message": "该 Agent 已注册并通过审批"
}
```

---

#### `GET /register/status?source=codex-cli`

**响应（200）：**

```json
{
  "success": true,
  "agent_id": "codex-cli",
  "status": "pending",
  "message": "等待用户审批"
}
```

**响应（404，未注册）：**

```json
{
  "success": false,
  "error": {
    "code": "agent_not_found",
    "message": "no agent registered with this source"
  }
}
```

---

#### `POST /event` — source 鉴权

在事件校验通过后、处理前新增检查：

```rust
if !context.config.open_mode {
    let registry = context.agent_registry.lock().await;
    if !registry.is_source_connected(&event.source) {
        return error_response(
            StatusCode::FORBIDDEN,
            "agent_not_registered",
            "this agent source is not registered or not yet approved",
        );
    }
}
```

未注册或仅 pending 的 Agent 会收到 `403 agent_not_registered`。

---

### 3. Rust — `lib.rs` Tauri Commands

| Command | 参数 | 返回 | 说明 |
|---------|------|------|------|
| `approve_agent` | `source: String` | `bool` | pending → connected |
| `reject_agent` | `source: String` | `bool` | 任意 → rejected |
| `list_agents` | — | `Vec<AgentRegistration>` | 列出所有已注册 Agent |

前端通过 `invoke('approve_agent', { source })` 调用。

---

### 4. TypeScript — `manager-state.ts`

#### `addPendingAgent(state, registration)`

将 Rust 通过 `agent-register` 事件推送来的注册数据插入本地 state，返回新 state。
若同 source 已存在则直接返回原 state，保证幂等。

```ts
export function addPendingAgent(
  state: ManagerState,
  registration: {
    id: string
    name: string
    agent_type: string
    source: string
    permissions: string[]
  },
): ManagerState
```

#### `createDefaultManagerState()` 变更

`agents` 数组由原来的 4 条硬编码演示数据改为空数组 `[]`。
宠物列表（4 只）保留，均为未绑定状态，随时可分配给新 Agent。

---

### 5. Svelte — `ManagerWindow.svelte`

#### 监听注册事件

```ts
onMount(() => {
  if (!isTauriEnvironment()) return

  listen<AgentRegisterPayload>('agent-register', (event) => {
    state = addPendingAgent(state, event.payload)
    saveManagerState(storage, state)
    activeTab = 'agents'                        // 自动切换到 Agent 标签
    showToast(`新的 Agent 注册请求：${event.payload.name}`)
  }).then((fn) => { unlisten = fn })

  return () => unlisten?.()
})
```

#### 审批回调

```ts
function allowAgent(): void {
  // ... 本地 state 更新（allowPendingAgentWithPet）
  if (isTauriEnvironment()) {
    invoke('approve_agent', { source: selectedModalAgent.source })
  }
}

function rejectAgent(agent: AgentRecord): void {
  // ... 本地 state 更新（rejectPendingAgent）
  if (isTauriEnvironment()) {
    invoke('reject_agent', { source: agent.source })
  }
}
```

> UI 先于 Rust 更新，`invoke` 为 fire-and-forget，保证操作流畅。

---

### 6. CLI — `agent-pet-cli.mjs`

#### 新增命令

```bash
# 注册 Agent
npm run pet -- register \
  --source codex-cli \
  --name "Codex" \
  --agent-type "Coding Agent" \
  --permissions "发送状态事件,显示气泡消息"

# 查询注册状态
npm run pet -- register-status --source codex-cli
```

#### 新增选项

| 选项 | 说明 |
|------|------|
| `--name <name>` | Agent 显示名称（register 命令专用） |
| `--agent-type <type>` | Agent 类型（register 命令专用） |
| `--permissions <list>` | 逗号分隔的权限列表（register 命令专用） |

#### 新增导出函数

| 函数 | 说明 |
|------|------|
| `buildRegisterPayload(parsed, runtime)` | 构建 `/register` 请求体 |
| `createRegisterRequest(parsed, runtime)` | 构建完整 POST /register 请求对象 |
| `createRegisterStatusRequest(parsed, runtime)` | 构建完整 GET /register/status 请求对象 |

---

## 开发模式：Open Mode

在开发期间，可以绕过注册检查，让所有 source 直接发送事件：

```bash
AGENT_PET_OPEN_MODE=true npx tauri dev
```

原有的 `examples/curl/*.sh` 脚本在 Open Mode 下继续工作，无需修改。

> Open Mode 仅影响 `/event` 端点的 source 校验。`/register` 和 `/register/status` 端点始终可用。

---

## 典型集成流程

```bash
# 步骤 1：Agent 注册自己（首次运行）
npm run pet -- register --source my-agent --name "My Agent" --agent-type "Coding Agent"
# 输出: register: my-agent → pending (注册请求已提交，等待用户审批)

# 步骤 2：用户在管理界面看到通知，点击「允许并选择桌宠」

# 步骤 3：Agent 轮询等待审批（可选）
npm run pet -- register-status --source my-agent
# 输出: status: my-agent → connected (已通过审批)

# 步骤 4：正常发送事件
npm run pet -- start --source my-agent -m "开始新任务"
npm run pet -- progress --source my-agent --stage coding --progress 0.5
npm run pet -- success --source my-agent -m "任务完成"

# 步骤 5：未注册 Agent 尝试发送事件
npm run pet -- start --source unknown -m "我是谁"
# 输出: event rejected (403): this agent source is not registered or not yet approved
```

---

## 配置参考

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `AGENT_PET_OPEN_MODE` | `true` 或 `1` 时跳过 source 注册检查 | `false` |
| `DESKTOP_PET_EVENT_TOKEN` | 全局 Bearer token（独立于注册系统） | 无 |
| `AGENT_PET_SOURCE` | CLI 默认 source（可被 `--source` 覆盖） | `agent-pet-cli` |

---

## 变更文件汇总

| 文件 | 类型 | 说明 |
|------|------|------|
| `src-tauri/src/agent_registry.rs` | 新建 | 注册表核心模块 |
| `src-tauri/src/event_server.rs` | 修改 | 新路由 + source 鉴权 |
| `src-tauri/src/lib.rs` | 修改 | 模块注册 + Tauri commands |
| `src-tauri/src/config.rs` | 修改 | open_mode 开关 |
| `src-tauri/Cargo.toml` | 修改 | 添加 chrono |
| `src/cli/agent-pet-cli.mjs` | 修改 | register/register-status 命令 |
| `src/cli/agent-pet-cli.test.ts` | 修改 | 9 条新测试 |
| `src/app/manager-state.ts` | 修改 | 清空演示数据 + addPendingAgent |
| `src/app/manager-state.test.ts` | 修改 | 适配新默认状态 |
| `src/ui/ManagerWindow.svelte` | 修改 | 事件监听 + Tauri command 调用 |
| `docs/agent-control-cli.md` | 修改 | 注册流程文档 |
