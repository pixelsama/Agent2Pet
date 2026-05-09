# Agent Desktop Pet - Project Instructions

## Project Snapshot

This repository is a Tauri v2 + Svelte desktop pet app. The current MVP loads a Codex-compatible sprite atlas skin, listens for local Agent status events, maps those events to internal pet states, and plays PixiJS animations in a transparent always-on-top window.

Primary product direction:

- Make Agent work visible as a small desktop companion.
- Keep the app Agent-agnostic: Agents emit a shared local event protocol; the pet runtime visualizes it.
- Keep the first renderer simple: Codex `pet.json` + `spritesheet.webp` sprite atlas, played through PixiJS.

## Current Stack

- Desktop shell: Tauri v2
- Native backend: Rust
- Frontend: Svelte 5 + TypeScript
- Renderer: PixiJS 8
- Tests: Vitest for TypeScript, Rust unit tests inside `src-tauri`
- Skin format: Codex-compatible 8x9 atlas, `1536x1872`, `192x208` cells
- Event transport: local HTTP on `127.0.0.1:7788/event`

## Important Paths

- `docs/agent-pet-architecture.md` - long-term architecture and product direction
- `docs/spec.md` - MVP implementation contract
- `docs/feibi-integration-troubleshooting.md` - useful rendering/debugging history
- `apps/desktop/src/App.svelte` - Svelte shell around the pet canvas and UI overlays
- `apps/desktop/src/app.css` - current visual shell, background, status card, and layout
- `apps/desktop/src/app/pet-controller.ts` - frontend state orchestration and Tauri event listener
- `apps/desktop/src/pet/state-machine.ts` - TypeScript event-to-state mapping
- `apps/desktop/src/protocol/events.ts` - TypeScript event schema and validation
- `apps/desktop/src/renderer/CodexPetRenderer.ts` - Pixi app, skin load, mood/progress visuals
- `apps/desktop/src/renderer/PixiAtlasPlayer.ts` - atlas frame slicing and animation playback
- `apps/desktop/src-tauri/src/event_server.rs` - Axum local HTTP event endpoint
- `apps/desktop/src-tauri/src/protocol.rs` - Rust event validation
- `apps/desktop/src-tauri/src/state.rs` - Rust event-to-state mapping for API responses
- `apps/desktop/src-tauri/tauri.conf.json` - window size, transparency, always-on-top, dev command
- `apps/desktop/public/skins/feibi/` - currently loaded pet skin
- `examples/curl/*.sh` - manual event demos

## Core Runtime Flow

```text
curl / Agent / script
  -> POST http://127.0.0.1:7788/event
  -> Rust Axum server validates payload
  -> Rust emits Tauri event `agent-event`
  -> PetController validates again in TS
  -> state-machine maps event to internal state
  -> CodexPetRenderer plays Pixi animation
  -> optional SpeechBubble displays message
```

## Development Commands

Run commands from `apps/desktop` unless noted otherwise.

```bash
npm run check
npm test
npm run build
npx tauri dev
```

Rust checks can be run from `apps/desktop/src-tauri`:

```bash
cargo test
cargo check
```

Manual event smoke tests can be run from the repo root after `npx tauri dev` is running:

```bash
sh examples/curl/task-started.sh
sh examples/curl/coding.sh
sh examples/curl/waiting.sh
sh examples/curl/success.sh
sh examples/curl/error.sh
```

## Implementation Notes

- Preserve the protocol boundary. Rust owns local server, token auth, tray/window system behavior, and native platform differences. Svelte/Pixi owns rendering and user-facing visuals.
- Keep Rust and TypeScript event/state mappings aligned. If one side changes accepted events, stages, or state mapping, update the other side and tests.
- The renderer assumes Codex atlas dimensions. If skin loading fails, prefer readable errors and keep the app alive.
- The current default skin is hardcoded in `PetController.init()` as `/skins/feibi/pet.json`.
- `App.svelte` currently has `data-tauri-drag-region` on the outer shell. For desktop-pet behavior, keep drag regions intentional so the user can move the pet naturally without exposing a fake title bar.
- Existing UI still includes a stage background, glow, status card, progress bar, and speech bubble. These are useful for MVP/debugging but should be gated or removed when moving toward a pure desktop pet.
- Tauri window transparency depends on both `tauri.conf.json` and CSS/Pixi backgrounds. A transparent CSS body is not enough if UI layers draw backgrounds.

## Coding Guidelines

- Prefer small focused changes and keep files under the existing responsibilities.
- Use immutable updates in TypeScript/Svelte state.
- Validate external input at system boundaries.
- Do not bind the event server to `0.0.0.0` for MVP behavior.
- Do not hardcode secrets. `DESKTOP_PET_EVENT_TOKEN` is the current optional local event token.
- Avoid broad rewrites while the product loop is still forming; improve the pet experience in thin, testable slices.

## Testing Expectations

- For state/protocol changes, update both TypeScript tests and Rust tests when applicable.
- For UI shell changes, run at least `npm run check`.
- For protocol or state-machine changes, run `npm test` and `cargo test`.
- For Tauri/window behavior changes, verify manually with `npx tauri dev` because drag, transparency, always-on-top, and platform behavior cannot be fully covered by unit tests.

## Next Phase Context

The next planned phase is to turn the MVP from a "pet display card" into a real desktop pet:

- Remove the visual stage background.
- Remove the bottom name/status card from the default experience.
- Keep only the pet body visible by default.
- Support natural dragging of the pet/window.
- Keep developer diagnostics available through a debug mode rather than always visible.

Read `docs/phase-2-plan.md` and `docs/phase-2-spec.md` before implementing that phase.
