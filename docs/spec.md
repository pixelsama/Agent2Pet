# Agent Desktop Pet MVP Spec

## 1. Purpose

This document is the implementation specification for the first usable version of the Agent Desktop Pet.

The architecture document explains the product direction and long-term design. This spec defines the MVP contract that an implementation agent should follow when building the first version.

Related implementation notes:

- [Feibi Integration Troubleshooting](/Users/pixelsama/Dev/Github/desktop_pet/docs/feibi-integration-troubleshooting.md)

The MVP goal is:

```text
A desktop pet app that loads a Codex-compatible pet skin and changes animation when it receives local Agent status events.
```

## 2. Product Scope

### 2.1 In Scope

The MVP MUST include:

- A Tauri v2 desktop application.
- A transparent, frameless desktop pet window.
- A PixiJS-based sprite atlas renderer.
- A Codex-compatible pet loader.
- A local HTTP event endpoint on `127.0.0.1`.
- Event schema validation.
- Event-to-state mapping.
- State-to-Codex-animation mapping.
- A simple speech bubble for event messages.
- A tray menu with show, hide, and quit.
- A curl-based demo.

### 2.2 Out of Scope

The MVP MUST NOT include:

- Live2D support.
- Rive support.
- Lottie support.
- Voice chat.
- Screen perception.
- Skin marketplace.
- Cloud sync.
- User accounts.
- Remote network control.
- Complex MCP integration.
- Multi-Agent task queue UI.
- Native custom skin format beyond Codex compatibility.

These can be added later only after the MVP loop feels good.

## 3. Target Stack

The MVP SHOULD use:

```text
Desktop runtime: Tauri v2
Native backend: Rust
Frontend: Svelte
Renderer: PixiJS
Skin format: Codex pet format
Event transport: local HTTP
```

React MAY be used instead of Svelte if the project scaffold already strongly favors React.

## 4. Application Structure

Recommended first implementation structure:

```text
desktop_pet/
  docs/
    agent-pet-architecture.md
    spec.md
  apps/
    desktop/
      package.json
      src/
        app/
        pet/
        protocol/
        renderer/
      src-tauri/
        Cargo.toml
        src/
          main.rs
          event_server.rs
          protocol.rs
          platform/
            mod.rs
            macos.rs
            windows.rs
  skins/
    codex-compatible/
      default/
        pet.json
        spritesheet.webp
  examples/
    curl/
      task-started.sh
      coding.sh
      waiting.sh
      success.sh
      error.sh
```

The exact file layout MAY change to match the chosen scaffold, but these boundaries SHOULD remain:

- Rust owns local server, validation, window/tray integration, and system behavior.
- Frontend owns rendering, animation state, and user-facing display.
- Protocol types are shared or mirrored clearly between Rust and TypeScript.

## 5. Codex Pet Format

The MVP MUST load Codex-compatible pets.

### 5.1 Package Layout

The loader MUST support this layout:

```text
<pet-folder>/
  pet.json
  spritesheet.webp
```

The loader SHOULD also support `spritesheet.png` if present, but `spritesheet.webp` is the required MVP target.

### 5.2 Manifest Shape

`pet.json` MUST support:

```json
{
  "id": "pet-name",
  "displayName": "Pet Name",
  "description": "One short sentence.",
  "spritesheetPath": "spritesheet.webp"
}
```

Required fields:

```text
id
displayName
spritesheetPath
```

Optional fields:

```text
description
```

### 5.3 Atlas Contract

The renderer MUST assume the Codex atlas contract:

```text
atlas width: 1536
atlas height: 1872
columns: 8
rows: 9
cell width: 192
cell height: 208
background: transparent
```

The loader SHOULD validate image dimensions before playback. If validation fails, the app MUST show a readable error and continue running.

### 5.4 Animation Rows

The MVP MUST implement these Codex row definitions:

| Row | Animation | Used Columns | Durations |
| --- | --- | ---: | --- |
| 0 | `idle` | 0-5 | `280, 110, 110, 140, 140, 320` ms |
| 1 | `running-right` | 0-7 | `120` ms each, final `220` ms |
| 2 | `running-left` | 0-7 | `120` ms each, final `220` ms |
| 3 | `waving` | 0-3 | `140` ms each, final `280` ms |
| 4 | `jumping` | 0-4 | `140` ms each, final `280` ms |
| 5 | `failed` | 0-7 | `140` ms each, final `240` ms |
| 6 | `waiting` | 0-5 | `150` ms each, final `260` ms |
| 7 | `running` | 0-5 | `120` ms each, final `220` ms |
| 8 | `review` | 0-5 | `150` ms each, final `280` ms |

The renderer MUST only play used columns. It MUST NOT display unused transparent cells as frames.

## 6. Event API

### 6.1 Endpoint

The MVP MUST expose:

```text
POST http://127.0.0.1:7788/event
```

The server MUST bind only to `127.0.0.1`.

The server MUST NOT bind to `0.0.0.0` in the MVP.

### 6.2 Request Headers

The endpoint MUST accept:

```text
Content-Type: application/json
```

Token auth MAY be disabled in local development. If enabled, it SHOULD use:

```text
Authorization: Bearer <token>
```

The implementation SHOULD make token auth easy to enable before public distribution.

### 6.3 Request Body

The endpoint MUST accept this event envelope:

```json
{
  "version": "1.0",
  "source": "codex",
  "event": "task_progress",
  "stage": "coding",
  "message": "正在写代码",
  "mood": "focused",
  "progress": 0.42,
  "requires_user": false,
  "timestamp": "2026-05-09T20:30:00+08:00"
}
```

Required fields:

```text
version
source
event
```

Optional fields:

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

### 6.4 Validation

The server MUST validate:

- `version` is supported.
- `source` is a non-empty string.
- `event` is a known event type.
- `stage`, if present, is a known stage or safely ignored.
- `mood`, if present, is a known mood or safely ignored.
- `progress`, if present, is between `0` and `1`.
- `message`, if present, is not too long.

Suggested limits:

```text
max body size: 32 KB
max message length: 500 characters
max metadata size: 8 KB
```

Invalid events MUST return a `4xx` response with a readable JSON error body.

Valid events MUST return `200 OK` or `202 Accepted`.

### 6.5 Response Body

Successful response:

```json
{
  "success": true,
  "state": "working",
  "animation": "running"
}
```

Error response:

```json
{
  "success": false,
  "error": {
    "code": "invalid_event",
    "message": "event must be one of: idle, task_started, task_progress, waiting_user, task_finished, success, error, heartbeat"
  }
}
```

## 7. Event Types

The MVP MUST support:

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

Unknown event types MUST NOT crash the app.

The default behavior for unknown event types SHOULD be a validation error.

## 8. Stage Values

The MVP SHOULD recognize:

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

Unknown stage values SHOULD fall back to event-level behavior.

## 9. Internal States

The MVP MUST maintain these internal states:

```text
idle
thinking
working
waiting_user
success
error
offline
```

The frontend SHOULD own current visual state.

The backend MAY return resolved state in the event response, but the frontend MUST be able to update from received event data.

## 10. Event To Internal State Mapping

The MVP MUST use this default mapping:

| Event | Stage / Flag | Internal State |
| --- | --- | --- |
| `idle` | any | `idle` |
| `task_started` | any | `thinking` |
| `task_progress` | `planning` | `thinking` |
| `task_progress` | `thinking` | `thinking` |
| `task_progress` | `searching` | `thinking` |
| `task_progress` | `reading` | `thinking` |
| `task_progress` | `reviewing` | `thinking` |
| `task_progress` | `coding` | `working` |
| `task_progress` | `writing` | `working` |
| `task_progress` | `testing` | `working` |
| `task_progress` | `building` | `working` |
| `waiting_user` | any | `waiting_user` |
| `task_progress` | `requires_user=true` | `waiting_user` |
| `task_finished` | any | `success` |
| `success` | any | `success` |
| `error` | any | `error` |
| `heartbeat` | during active task | keep current non-terminal state |

If no mapping matches, the app SHOULD use:

```text
task_progress -> working
```

## 11. Internal State To Codex Animation Mapping

The MVP MUST map internal states to Codex animations:

| Internal State | Codex Animation |
| --- | --- |
| `idle` | `idle` |
| `thinking` | `review` |
| `working` | `running` |
| `waiting_user` | `waiting` |
| `success` | `jumping` |
| `error` | `failed` |
| `offline` | `idle` |

The MVP SHOULD use:

```text
task_started -> waving
```

as a short transitional animation before entering `thinking`.

If the pet later supports walking around the desktop:

```text
moving right -> running-right
moving left -> running-left
working in place -> running
```

## 12. State Timeout Rules

The MVP MUST implement:

```text
success -> idle after 5 seconds
error -> idle after 8 seconds
waiting_user -> stay until another event arrives
thinking -> stay until another event arrives or heartbeat timeout
working -> stay until another event arrives or heartbeat timeout
```

The MVP SHOULD implement:

```text
no active-task event for 60 seconds -> keep current state but reduce visual intensity if supported
no active-task event for 5 minutes -> offline
```

If reduced visual intensity is not implemented, the app MAY ignore the 60 second rule.

## 13. Speech Bubble

The MVP SHOULD show a speech bubble when an event includes `message`.

Rules:

- Message bubble SHOULD be limited to 500 characters.
- Bubble SHOULD auto-hide after 6 seconds.
- New messages SHOULD replace old messages.
- Empty messages MUST NOT show an empty bubble.
- Bubble MUST NOT block pet animation.

The bubble style should be simple and readable. It should not contain markdown rendering in the MVP.

## 14. Window Behavior

The MVP MUST provide:

- Transparent background.
- Frameless window.
- Always-on-top mode.
- Basic drag-to-move.
- Show from tray.
- Hide from tray.
- Quit from tray.

The MVP SHOULD persist window position.

Click-through MAY be implemented later. It is not required for the MVP.

## 15. Tray Menu

The MVP tray menu MUST include:

```text
Show Pet
Hide Pet
Quit
```

Optional MVP items:

```text
Reload Skin
Open Logs
```

The app MUST be quit-able from the tray.

## 16. Security Requirements

The MVP MUST:

- Bind the event server to `127.0.0.1` only.
- Reject oversized request bodies.
- Validate JSON before state changes.
- Never execute commands from event payloads.
- Never read arbitrary file paths from event payloads.
- Never expose local files through the event endpoint.
- Keep event handling non-blocking for the UI.

The MVP SHOULD:

- Support local token auth.
- Rate-limit event requests.
- Log validation failures for debugging.

## 17. Demo Commands

The MVP MUST support these manual tests.

Task started:

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"task_started","message":"收到任务"}'
```

Coding:

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"task_progress","stage":"coding","message":"正在写代码","mood":"focused"}'
```

Waiting:

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"waiting_user","message":"需要你确认一下"}'
```

Success:

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"success","message":"任务完成"}'
```

Error:

```sh
curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"error","message":"遇到错误"}'
```

## 18. Acceptance Criteria

The MVP is accepted when all of these are true:

- The app starts on macOS or Windows.
- The pet window is visible, transparent, frameless, and draggable.
- The app loads a Codex-compatible `pet.json` and `spritesheet.webp`.
- The app displays the `idle` animation by default.
- Sending `task_started` plays `waving` briefly, then enters `review`.
- Sending `task_progress` with `stage=coding` plays `running`.
- Sending `waiting_user` plays `waiting`.
- Sending `success` plays `jumping`, then returns to `idle`.
- Sending `error` plays `failed`, then returns to `idle`.
- Sending an event with `message` shows a temporary speech bubble.
- Invalid event JSON returns a readable error and does not crash the app.
- The tray menu can show, hide, and quit the app.
- The app continues running if no events are received.

## 19. Implementation Notes

### 19.1 Suggested Rust Modules

```text
event_server.rs
protocol.rs
state.rs
config.rs
platform/mod.rs
platform/macos.rs
platform/windows.rs
```

### 19.2 Suggested TypeScript Modules

```text
protocol/events.ts
pet/state-machine.ts
pet/codex-animation-map.ts
renderer/CodexPetRenderer.ts
renderer/PixiAtlasPlayer.ts
ui/SpeechBubble.svelte
```

### 19.3 Suggested Renderer Types

```ts
export type CodexAnimation =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running"
  | "review";

export type PetInternalState =
  | "idle"
  | "thinking"
  | "working"
  | "waiting_user"
  | "success"
  | "error"
  | "offline";
```

## 20. Non-Goals For First Implementation

Do not spend MVP time on:

- Perfect character art.
- Custom skin editor.
- Live2D conversion.
- Multi-pet support.
- Desktop walking physics.
- Sound effects.
- Voice.
- Agent memory.
- Cloud integrations.

The first implementation should prove the event-to-animation loop. Everything else is secondary.
