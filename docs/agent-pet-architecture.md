# Agent 桌宠技术方案

## 1. 项目定位

这个项目不是“给某一个 Agent 做一个专属桌宠”，而是做一个跨 Agent 的桌面状态伴侣。

它的核心价值是：把 Agent 的运行状态从终端、日志、聊天窗口里抽出来，变成一个常驻桌面的可视化角色。Agent 只需要发出标准事件，桌宠负责根据事件切换动作、表情、气泡、音效和交互状态。

整体关系是：

```text
Agent / Skill / Hook / Script
        ↓
本地事件协议
        ↓
桌宠运行时
        ↓
序列帧动画 / 气泡 / 音效 / 桌面交互
```

桌宠本身不应该理解某个 Agent 的内部逻辑。它只理解统一事件，例如“任务开始”“正在思考”“正在写代码”“等待用户”“任务完成”“任务失败”。

因此这个项目更准确的定位是：

```text
Agent Runtime Companion
Agent 状态可视化运行时
跨 Agent 的桌宠事件层
```

它可以先从 Codex 接入开始，但不要把架构绑死在 Codex 上。未来它应该能够接入 Claude Code、Cursor、OpenCode、本地脚本、自动化任务、MCP Agent，甚至非编码类长任务。

## 2. 产品目标

第一阶段的目标不是做一个复杂的 AI 伴侣，而是验证一个最小闭环：

```text
Agent 发事件 → 桌宠收到事件 → 桌宠切换状态 → 用户感知到 Agent 正在工作
```

这个闭环成立后，项目才值得继续扩展皮肤、动作包、更多 Agent 适配、WebSocket 进度流、Live2D 或 Rive 高级动画。

首版体验应该做到：

- 桌宠常驻桌面。
- 支持透明背景和无边框窗口。
- 支持置顶、拖动、显示、隐藏和退出。
- 通过本地 HTTP 接收 Agent 事件。
- 根据事件切换序列帧动画。
- 显示简短气泡消息。
- Agent 不发事件时保持 idle。
- Agent 发送失败时不影响原本任务。

## 3. 推荐技术栈

推荐技术栈如下：

```text
桌面壳：Tauri v2
原生后端：Rust
前端 UI：Svelte 优先，React 可选
动画渲染：PixiJS 优先
首版素材格式：Codex pet format
底层素材：PNG / WebP Sprite Atlas
通信方式：本地 HTTP 优先，WebSocket 后续加入
打包分发：Tauri 跨平台安装包
```

### 3.1 为什么选择 Tauri v2

桌宠是一个长期常驻的小工具。相比 Electron，Tauri 更适合作为正式产品底座：

- 内存占用更低。
- 安装包更小。
- Rust 后端更适合做本地服务和系统集成。
- 跨平台窗口、托盘、自动更新、打包分发能力比较完整。
- 适合长期挂在桌面上运行。

Electron 适合快速做 Demo，但如果目标是做一个用户愿意每天打开的桌宠，Tauri 更合适。

### 3.2 为什么后端用 Rust

Rust 后端应该负责稳定性和系统能力：

- 本地事件服务。
- WebSocket 服务。
- Token 校验。
- 事件 schema 校验。
- 速率限制。
- 配置文件读写。
- 托盘菜单。
- 窗口控制。
- 开机自启。
- 自动更新。
- macOS / Windows 平台差异封装。

前端只负责可视化和交互，不承担本地权限、网络监听、系统配置这类职责。

### 3.3 Svelte 和 React 怎么选

两者都可以。

更推荐首版使用：

```text
Svelte + PixiJS
```

原因是桌宠 UI 的状态不复杂，主要是动画状态、气泡文本、少量设置界面。Svelte 轻量、直观，做这种小型交互界面很舒服。

React 适合未来项目变大以后再考虑，例如：

- 皮肤商城。
- 插件管理。
- 多 Agent 面板。
- 账号系统。
- 大型设置页。

如果第一版只做桌宠本体，Svelte 更自然。

## 4. 动画方案：优先序列帧

Live2D 不适合作为第一阶段目标。

Live2D 最大的问题不在代码，而在素材生产：

- 需要分层立绘。
- 需要拆件。
- 需要绑定。
- 需要参数设计。
- 需要表情制作。
- 需要物理调试。
- 需要动作调试。
- 需要美术和动画经验。

这会严重拖慢 MVP。当前最重要的是验证“Agent 事件驱动桌宠状态”是否成立，而不是先攻克 Live2D 资产流水线。

所以第一版应该使用：

```text
Codex-compatible Sprite Atlas
也就是 pet.json + spritesheet.webp
```

序列帧的优势：

- 素材更容易做。
- AI 生成更容易。
- 像素风、Q版、chibi 风都很适合。
- 调试简单，换图即可。
- PixiJS 支持成熟。
- 皮肤系统容易设计。
- 用户也更容易自制皮肤。

### 4.1 首版动画状态

首版内部状态不要做太多，但素材格式可以直接兼容 Codex 桌宠格式。

桌宠运行时内部建议只保留 6 个核心状态：

```text
idle
thinking
working
waiting_user
success
error
```

如果加载的是 Codex pet format，则把内部状态映射到 Codex 已有动画行：

```text
idle         -> idle
thinking     -> review
working      -> running
waiting_user -> waiting
success      -> jumping
error        -> failed
```

Agent 阶段再映射到内部状态：

```text
planning      -> thinking
searching     -> thinking
reading       -> thinking
reviewing     -> thinking
coding        -> working
writing       -> working
testing       -> working
building      -> working
waiting_user  -> waiting_user
task_finished -> success
success       -> success
error         -> error
```

这样可以让首版状态机保持简单，同时复用 Codex 已有的 9 行动画资产。

### 4.2 后续动画扩展

等核心闭环成立后，再考虑更多表现层：

- Rive：适合矢量动画和状态机。
- Lottie：适合轻量 UI 风动画。
- Live2D：适合高级角色皮肤。
- Godot sidecar：适合更像小游戏的桌宠行为。

但这些都应该是后续 renderer，而不是第一版核心依赖。

## 5. 渲染抽象

不要让协议层和 PixiJS 绑定。

前端应该设计一个简单的 renderer 接口：

```ts
export interface PetRenderer {
  loadSkin(skinId: string): Promise<void>;
  play(state: PetAnimationState): void;
  speak(message: string): void;
  setMood(mood: PetMood): void;
  setProgress(progress: number | null): void;
  dispose(): void;
}
```

第一版只实现：

```text
PixiSpriteRenderer
```

后续可以新增：

```text
RiveRenderer
Live2DRenderer
LottieRenderer
GodotSidecarRenderer
```

这样项目的地基是“事件协议 + 状态机 + 皮肤格式”，而不是某个动画库。

## 6. 皮肤包格式

首版皮肤格式应该优先兼容 Codex 桌宠格式。

原因：

- Codex pet format 已经是一个可用的序列帧桌宠标准。
- `hatch-pet` skill 已经能生成、校验、预览并打包这种格式。
- 用户生成的 Codex 宠物可以被本项目直接复用。
- 本项目的默认皮肤可以同时兼容 Codex 和自己的桌宠客户端。
- 首版可以省掉大量自定义素材规范、校验器和打包工具。

因此第一版 MVP 应该实现：

```text
CodexPetLoader
CodexPetRenderer
Codex state -> app state mapping
```

未来再加入更自由的 native skin format。

### 6.1 Codex pet format

Codex 自定义宠物包结构：

```text
${CODEX_HOME:-$HOME/.codex}/pets/<pet-name>/
  pet.json
  spritesheet.webp
```

`pet.json` 结构：

```json
{
  "id": "pet-name",
  "displayName": "Pet Name",
  "description": "One short sentence.",
  "spritesheetPath": "spritesheet.webp"
}
```

`spritesheet.webp` 是固定 atlas：

```text
尺寸：1536x1872
网格：8 列 x 9 行
单元格：192x208
背景：透明
未使用 cell：完全透明
```

Codex 动画行：

```text
Row 0: idle          columns 0-5   durations 280, 110, 110, 140, 140, 320 ms
Row 1: running-right columns 0-7   durations 120 ms each, final 220 ms
Row 2: running-left  columns 0-7   durations 120 ms each, final 220 ms
Row 3: waving        columns 0-3   durations 140 ms each, final 280 ms
Row 4: jumping       columns 0-4   durations 140 ms each, final 280 ms
Row 5: failed        columns 0-7   durations 140 ms each, final 240 ms
Row 6: waiting       columns 0-5   durations 150 ms each, final 260 ms
Row 7: running       columns 0-5   durations 120 ms each, final 220 ms
Row 8: review        columns 0-5   durations 150 ms each, final 280 ms
```

首版渲染器可以把 Codex atlas 当成一个固定规格的 sprite sheet 加载，不需要用户额外填写 frame width、frame height、fps 等字段。帧时长应该内置在 `CodexPetRenderer` 中，而不是从 `pet.json` 读取。

### 6.2 Codex 动画行和 Agent 状态映射

建议映射：

```text
idle            -> idle
task_started    -> waving
thinking        -> review
planning        -> review
searching       -> review
reading         -> review
reviewing       -> review
coding          -> running
writing         -> running
testing         -> running
building        -> running
waiting_user    -> waiting
success         -> jumping
task_finished   -> jumping
error           -> failed
```

`running-right` 和 `running-left` 可以留给桌宠在桌面移动时使用：

```text
向右移动 -> running-right
向左移动 -> running-left
原地工作 -> running
```

这样 Codex 格式里的 9 行动画都能被自然利用。

### 6.3 Codex 格式的意义

兼容 Codex pet format 不是为了把项目变成 Codex 的附属功能，而是为了复用一个已经存在的资产生态。

本项目的核心仍然是：

```text
Agent 事件协议 + 桌面运行时 + 多 Agent 状态可视化
```

Codex format 只是首版最划算的皮肤格式。

建议策略：

```text
第一版：只支持 Codex-compatible skin
第二版：支持导入 ~/.codex/pets/*
第三版：支持 native skin format
第四版：支持 Rive / Live2D 等高级 renderer
```

### 6.4 Native skin format，后续再做

未来如果需要更自由的皮肤系统，可以再设计 native skin format。

native format 应该使用文件夹结构，方便用户查看、编辑、打包和分享。

建议结构：

```text
skins/
  moria-clerk/
    pet.json
    preview.png
    sprites/
      idle.png
      thinking.png
      working.png
      waiting_user.png
      success.png
      error.png
    audio/
      success.wav
      error.wav
```

native `pet.json` 示例：

```json
{
  "schema_version": "1.0",
  "id": "moria-clerk",
  "name": "Moria Clerk",
  "author": "pixelsama",
  "renderer": "pixi-sprite",
  "canvas": {
    "width": 256,
    "height": 256,
    "scale": 2
  },
  "animations": {
    "idle": {
      "file": "sprites/idle.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 8,
      "fps": 8,
      "loop": true
    },
    "thinking": {
      "file": "sprites/thinking.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 10,
      "fps": 10,
      "loop": true
    },
    "working": {
      "file": "sprites/working.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 12,
      "fps": 12,
      "loop": true
    },
    "waiting_user": {
      "file": "sprites/waiting_user.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 8,
      "fps": 8,
      "loop": true
    },
    "success": {
      "file": "sprites/success.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 12,
      "fps": 12,
      "loop": false,
      "fallback": "idle"
    },
    "error": {
      "file": "sprites/error.png",
      "frame_width": 128,
      "frame_height": 128,
      "frames": 10,
      "fps": 10,
      "loop": false,
      "fallback": "idle"
    }
  }
}
```

### 6.5 皮肤格式原则

皮肤格式要遵守几个原则：

- 必须易懂，用户能手动改。
- 必须可校验，避免运行时崩溃。
- 必须允许缺省，缺少某个动画时可以 fallback。
- 必须和事件协议解耦。
- 必须支持未来加入 Rive / Live2D renderer。
- 首版必须优先兼容 Codex pet format。

native format 后续只要求皮肤提供：

```text
idle
thinking
working
waiting_user
success
error
```

如果缺少某个状态，可以 fallback 到：

```text
working -> idle
thinking -> idle
waiting_user -> idle
success -> idle
error -> idle
```

## 7. 本地事件协议

协议是这个项目最重要的部分。

桌宠不应该理解 Codex、Claude Code、Cursor 或 OpenCode 的内部事件。不同 Agent 的适配层应该把自己的状态转成统一事件。

### 7.1 第一版传输方式

第一版使用本地 HTTP：

```text
POST http://127.0.0.1:7788/event
```

优点：

- 所有语言都能调用。
- Agent skill 容易接入。
- `curl` 就能调试。
- macOS 和 Windows 行为一致。
- 不需要复杂 IPC。

示例：

```sh
curl -X POST "http://127.0.0.1:7788/event" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer local-dev-token" \
  -d '{
    "version": "1.0",
    "source": "codex",
    "event": "task_started",
    "stage": "planning",
    "message": "开始分析项目结构",
    "mood": "focused"
  }'
```

### 7.2 第二版传输方式

第二版加入 WebSocket：

```text
ws://127.0.0.1:7788/events
```

WebSocket 适合：

- 连续进度。
- 高频状态更新。
- 多 Agent 会话。
- 实时 debug 面板。

但它不应该取代 HTTP。HTTP 仍然是最简单、最通用的接入方式。

### 7.3 事件 Envelope

标准事件结构：

```json
{
  "version": "1.0",
  "source": "codex",
  "session_id": "session-20260509-001",
  "task_id": "task-001",
  "event": "task_progress",
  "stage": "coding",
  "message": "正在实现本地事件服务",
  "mood": "focused",
  "progress": 0.42,
  "requires_user": false,
  "priority": "normal",
  "timestamp": "2026-05-09T20:30:00+08:00"
}
```

### 7.4 必填字段

```text
version
source
event
```

### 7.5 可选字段

```text
session_id
task_id
stage
message
mood
progress
requires_user
priority
timestamp
metadata
```

### 7.6 事件类型

第一版事件类型：

```text
idle
task_started
task_progress
waiting_user
task_finished
success
error
heartbeat
```

### 7.7 阶段类型

推荐 stage：

```text
planning
thinking
searching
reading
coding
writing
reviewing
testing
building
waiting
done
failed
```

### 7.8 情绪类型

推荐 mood：

```text
neutral
focused
happy
confused
worried
tired
celebrating
```

mood 不应该影响协议兼容性。没有 mood 时，桌宠照样能工作。

## 8. 桌宠状态机

桌宠内部需要把事件转成有限状态机。

建议内部状态：

```text
Idle
Thinking
Working
WaitingUser
Success
Error
Offline
```

典型流转：

```text
Idle
  ↓ task_started
Thinking
  ↓ stage=coding
Working
  ↓ requires_user=true
WaitingUser
  ↓ task_progress
Working
  ↓ task_finished
Success
  ↓ timeout
Idle
```

### 8.1 状态超时

建议：

```text
Success -> 5 秒后回到 Idle
Error -> 8 秒后回到 Idle，除非有新事件
WaitingUser -> 一直保持，直到收到新事件
Working -> 有 heartbeat 或 progress 时保持
Thinking -> 超时后可以进入 tired 或 idle 变体
```

### 8.2 heartbeat

长任务应该发送 heartbeat。

如果任务开始后长时间没有新事件，桌宠可以进入低强度状态：

```text
60 秒无事件 -> tired working
5 分钟无事件 -> offline / unknown
```

这样用户能区分“Agent 还在干活”和“可能已经卡住了”。

## 9. 安全设计

本地事件服务必须默认安全。

要求：

- 只监听 `127.0.0.1`。
- 默认不要监听 `0.0.0.0`。
- 正式版必须使用本地 token。
- 所有事件必须 schema 校验。
- 限制 message 长度。
- 限制 metadata 大小。
- 对事件入口做速率限制。
- 不允许通过事件执行任意命令。
- 不允许通过事件读取本地文件。
- 不把 metadata 当成可信数据。

建议限制：

```text
message 最大长度：500 字符
metadata 最大大小：8 KB
请求体最大大小：32 KB
速率限制：每个 source 每秒 30 个事件
```

这个 API 只应该是 display-only input，也就是“显示输入”。它不能演变成远程控制电脑的入口。

## 10. macOS / Windows 跨平台策略

macOS 和 Windows 都能实现，但平台差异要尽早隔离。

建议 Rust 目录结构：

```text
src-tauri/src/platform/
  mod.rs
  macos.rs
  windows.rs
```

公共能力：

- 透明窗口。
- 无边框窗口。
- 窗口置顶。
- 拖动移动。
- 托盘菜单。
- 显示 / 隐藏。
- 锁定位置。
- 点击穿透。
- 多显示器位置保存。
- 开机自启。

### 10.1 macOS 注意点

macOS 可以做，但会更讲系统规则。

主要风险：

- 透明窗口细节。
- Spaces 和全屏应用。
- 置顶窗口在不同桌面之间的表现。
- 代码签名。
- 公证 notarization。
- Login Item 权限。
- 某些高级窗口行为可能涉及辅助功能权限。

早期建议先做官网分发，不要一开始追求 Mac App Store。

### 10.2 Windows 注意点

Windows 通常更好实现桌宠类应用。

主要风险：

- 点击穿透窗口。
- DPI 缩放。
- 多显示器不同缩放比例。
- 开机自启。
- 安装包签名。
- Windows Defender 误报。

Windows 很适合作为早期 MVP 测试平台，但 macOS 也要尽早跑通，不要等功能复杂后再补平台适配。

## 11. Agent 接入策略

Agent 适配层要薄。

适配层只负责把 Agent 行为转成标准事件，不应该关心：

- 当前皮肤是什么。
- 用的是 PixiJS 还是 Rive。
- 哪个动画文件会播放。
- 桌宠窗口在哪里。

可能的接入方式：

```text
Codex skill
Claude Code hook / skill
Cursor extension
OpenCode hook
Shell helper
Node SDK
Python SDK
MCP tool
```

### 11.1 接入失败不能影响 Agent

这是硬规则：

```text
桌宠没启动 -> Agent 正常工作
事件发送失败 -> Agent 正常工作
token 不存在 -> Agent 正常工作
本地端口被占用 -> Agent 正常工作
```

桌宠只能增强体验，不能成为 Agent 的运行依赖。

### 11.2 最小 CLI

可以提供一个很小的 CLI：

```text
pet task-started --message "开始分析项目"
pet progress --stage coding --message "正在修改文件"
pet waiting --message "需要用户确认"
pet success --message "任务完成"
pet error --message "遇到错误"
```

CLI 内部只是向本地事件服务发送 HTTP 请求。

## 12. 推荐项目结构

长期结构：

```text
desktop_pet/
  docs/
    agent-pet-architecture.md
    event-protocol.md
    skin-format.md
  apps/
    desktop/
      src/
      src-tauri/
  packages/
    protocol/
    pet-client-js/
    pet-client-python/
  skins/
    codex-compatible/
    native/
  integrations/
    codex/
    claude-code/
    cursor/
  examples/
    curl/
    node/
    python/
```

早期可以简化为：

```text
desktop_pet/
  docs/
  apps/desktop/
  skins/codex-compatible/
  examples/curl/
```

## 13. 开发路线

### Phase 1：本地视觉 MVP

目标：证明事件可以驱动桌宠状态。

范围：

- Tauri v2 桌面应用。
- 透明无边框窗口。
- PixiJS sprite renderer。
- Codex-compatible skin loader。
- 一个默认 Codex 格式皮肤，包含 `pet.json` 和 `spritesheet.webp`。
- 本地 `POST /event` 接口。
- 6 个内部状态：idle、thinking、working、waiting_user、success、error。
- 托盘菜单：显示、隐藏、退出。
- curl demo。

验收标准：

- 桌宠能显示在桌面上。
- 发送本地 HTTP 事件后能切换动画。
- 能加载 Codex pet format 的 `1536x1872` atlas。
- success 和 error 会在超时后回到 idle。
- 不发事件时应用稳定 idle。

### Phase 2：第一个 Agent Adapter

目标：接入一个真实 Agent 工作流。

范围：

- Codex skill 或本地 CLI wrapper。
- token 配置。
- schema 校验。
- 基础配置文件。
- 气泡消息。
- 简单 debug 日志。

验收标准：

- Agent 能发任务生命周期事件。
- 真实任务过程中桌宠状态会变化。
- 桌宠不可用时不影响 Agent 工作。

### Phase 3：可日常使用的桌面运行时

目标：让用户愿意每天开着。

范围：

- WebSocket 支持。
- 开机自启。
- 位置保存。
- 多显示器处理。
- 点击穿透。
- 自动更新。
- 签名构建。
- 更完整的托盘菜单。

验收标准：

- 长时间运行 CPU 和内存占用稳定。
- 桌宠记得位置。
- 用户可以方便隐藏、锁定、退出。

### Phase 4：皮肤系统

目标：让桌宠可换皮。

范围：

- 皮肤加载器。
- Codex pet format 导入。
- `pet.json` 校验。
- 皮肤预览。
- 导入本地皮肤文件夹或 zip。
- 后续 native skin format。
- 多个 idle 变体。
- 可选音效。

验收标准：

- 新皮肤不需要重新构建应用。
- `~/.codex/pets/*` 下的合法宠物可以被导入或直接加载。
- 无效皮肤有可读错误。
- 所有合法皮肤都能响应同一套协议事件。

### Phase 5：多 Agent 支持

目标：支持多个 Agent 或自动化任务同时发事件。

范围：

- 多 source。
- session tracking。
- 活跃任务队列。
- 优先级规则。
- 每个 source 的 badge 或颜色。
- Claude Code、Cursor、OpenCode 和脚本适配。

验收标准：

- 多个工具可以同时发事件。
- 桌宠能显示当前活跃 source。
- waiting_user 和 error 事件能获得更高优先级。

## 14. 首版实现顺序

建议严格按这个顺序做：

```text
1. Tauri app shell
2. 透明桌宠窗口
3. 静态 sprite 显示
4. Codex pet format loader
5. PixiJS atlas 动画播放
6. Rust 本地 HTTP event server
7. event -> internal state -> Codex animation row 映射
8. 气泡消息
9. 托盘菜单
10. token 校验
11. 第一个 Agent adapter
```

第一版不要做：

- Live2D。
- 皮肤市场。
- 复杂 MCP 集成。
- 插件生态。
- 语音聊天。
- 屏幕感知。
- 大型设置界面。

这些都很有吸引力，但它们不能帮助验证最核心的产品闭环。

## 15. 主要风险

### 15.1 素材生产风险

即使不用 Live2D，序列帧也需要稳定角色设计。

应对：

- 先用低帧数像素风或 Q 版角色。
- 首版只做 6 个状态。
- 分辨率先控制在 128x128 或 256x256。
- 用 contact sheet 生成后再切帧。
- 允许缺省动画 fallback。

### 15.2 macOS 窗口风险

透明、置顶、点击穿透在 macOS 上会有系统细节。

应对：

- 尽早做平台抽象。
- 尽早在 macOS 和 Windows 都跑一遍。
- 点击穿透做成可选项。
- 提供普通窗口 fallback。

### 15.3 协议膨胀风险

事件 schema 如果太复杂，适配层会变难写。

应对：

- 必填字段保持最少。
- 不常用信息放进 `metadata`。
- 协议加版本号。
- 保持向后兼容。
- 事件状态不要直接绑定 Codex 动画行，中间保留内部状态层。

### 15.4 打扰用户风险

桌宠如果太抢注意力，会从“陪伴”变成“干扰”。

应对：

- 默认静音。
- 提供安静模式。
- 提供动画强度设置。
- 等待用户和错误状态要明显，但不要烦人。

## 16. 产品原则

建议把这些原则写进项目长期方向：

- 协议优先，桌宠其次。
- 本地优先，云端可选。
- 事件入口只做展示，不做控制。
- Agent adapter 必须非阻塞。
- 序列帧优先，Live2D 后置。
- 首版皮肤格式优先兼容 Codex pet format。
- 皮肤和事件协议解耦。
- 任意合法皮肤都应该能响应同一套状态。
- 桌宠要有存在感，但不能抢用户控制权。

## 17. 第一个里程碑

第一个真正有意义的里程碑是：

```text
桌面上有一个会 idle 的宠物。
运行下面这条命令后，它会切换到 working 动画并显示气泡。
```

命令：

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"task_progress","stage":"coding","message":"正在写代码","mood":"focused"}'
```

如果这个体验已经让人觉得“Agent 真的在桌面上有了存在感”，项目就有继续扩展的价值。

如果这个体验还不够好，应该先优化动画节奏、气泡表现、状态映射和默认角色，而不是急着加更多 Agent 接入。
