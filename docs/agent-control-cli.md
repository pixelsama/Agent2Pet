# Agent Control CLI

本项目原先已经有本地 HTTP 事件协议：

```text
POST http://127.0.0.1:7788/event
```

但没有统一 CLI。其他 Agent 如果要控制桌宠，只能自己拼 `curl` 请求，字段、token、错误处理和命令命名都不够标准。

本次新增 `agent-pet` CLI，作为其他 Agent 的标准控制入口。CLI 不绕过现有后端，所有命令最终仍会发送到本地事件端点，并继续使用 Rust/TypeScript 两侧已有的事件校验。

## 入口

从 `apps/desktop` 目录运行：

```bash
npm run pet -- <command> [options]
```

也可以直接运行：

```bash
node ./bin/agent-pet.mjs <command> [options]
```

`package.json` 也暴露了 bin：

```bash
agent-pet <command> [options]
```

如果事件服务启用了 token，CLI 会优先读取 `--token`，否则读取环境变量：

```bash
DESKTOP_PET_EVENT_TOKEN=<token>
```

## 通用选项

| 选项 | 作用 |
| --- | --- |
| `--source <name>` | 设置事件来源，默认读取 `AGENT_PET_SOURCE`，否则为 `agent-pet-cli`。 |
| `--session-id <id>` | 设置 Agent 会话 ID。 |
| `--task-id <id>` | 设置任务 ID。 |
| `-m, --message <text>` | 设置桌宠气泡消息。 |
| `--stage <stage>` | 设置任务阶段，例如 `planning`、`coding`、`testing`。 |
| `--mood <mood>` | 设置情绪提示，例如 `calm`、`focused`、`happy`、`urgent`、`concerned`。 |
| `--progress <0..1>` | 设置任务进度，范围为 `0` 到 `1`。 |
| `--requires-user` | 标记当前事件需要用户输入。 |
| `--priority <level>` | 设置优先级：`low`、`normal`、`high`。 |
| `--metadata <json>` | 附加 JSON object 元数据。 |
| `--token <token>` | 显式传入 Bearer token。 |
| `--host <host>` | 设置事件服务 host，默认 `127.0.0.1`。 |
| `--port <port>` | 设置事件服务端口，默认 `7788`。 |
| `--url <url>` | 直接指定完整事件端点 URL。 |
| `--timeout-ms <ms>` | 设置请求超时，默认 `5000`。 |
| `--dry-run` | 只打印将发送的 JSON，不发请求。 |
| `--no-timestamp` | 不自动添加 `timestamp`。 |
| `-h, --help` | 查看帮助。 |

## 新增命令

| CLI 命令 | 发送事件 | 作用 |
| --- | --- | --- |
| `idle` | `idle` | 让桌宠回到空闲状态。 |
| `start` | `task_started` | 通知桌宠 Agent 收到/开始一个任务，通常进入思考状态。 |
| `task-started` | `task_started` | `start` 的协议命名别名，方便 Agent 按事件名调用。 |
| `progress` | `task_progress` | 更新任务进展，可搭配 `--stage`、`--progress`、`--mood`、`--message`。 |
| `task-progress` | `task_progress` | `progress` 的协议命名别名。 |
| `wait` | `waiting_user` | 通知桌宠当前等待用户输入。 |
| `waiting` | `waiting_user` | `wait` 的可读别名。 |
| `waiting-user` | `waiting_user` | `wait` 的协议命名别名。 |
| `finish` | `task_finished` | 通知桌宠任务结束，映射到成功完成状态。 |
| `task-finished` | `task_finished` | `finish` 的协议命名别名。 |
| `success` | `success` | 通知桌宠任务成功，播放成功状态。 |
| `error` | `error` | 通知桌宠任务失败或遇到错误，播放错误状态。 |
| `heartbeat` | `heartbeat` | 刷新当前活跃状态，避免长任务期间视觉状态过期。 |
| `send --event <type>` | 自定义 | 直接发送协议事件，适合新 Agent 在协议范围内做精细控制。 |

## 示例

通知桌宠开始任务：

```bash
npm run pet -- start --source codex --task-id task-123 -m "收到任务"
```

更新编码进度：

```bash
npm run pet -- progress \
  --source codex \
  --task-id task-123 \
  --stage coding \
  --progress 0.42 \
  --mood focused \
  -m "正在写代码"
```

等待用户确认：

```bash
npm run pet -- wait --requires-user -m "需要你确认一下"
```

发送成功状态：

```bash
npm run pet -- success -m "任务完成"
```

发送错误状态：

```bash
npm run pet -- error --priority high -m "遇到错误"
```

只查看 payload，不发送：

```bash
npm run pet -- progress --stage testing --progress 0.8 --dry-run
```

启用 token 时：

```bash
DESKTOP_PET_EVENT_TOKEN=local-secret npm run pet -- heartbeat
```

## 对其他 Agent 的建议

其他 Agent 应优先调用这些标准命令，而不是手写 `curl`：

1. 任务开始时调用 `start`。
2. 长任务中用 `progress` 持续更新 `stage`、`progress` 和 `message`。
3. 需要用户输入时调用 `wait` 或 `waiting-user`。
4. 成功结束调用 `success` 或 `finish`。
5. 失败时调用 `error`，必要时加 `--priority high`。
6. 长时间没有明显进度但任务仍活跃时调用 `heartbeat`。

这样可以让不同 Agent 使用同一套桌宠控制语义，也让未来协议扩展更容易保持兼容。
