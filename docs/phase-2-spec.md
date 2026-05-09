# Phase 2 Spec: Transparent Draggable Pet

## 1. Purpose

This spec defines the next implementation contract after the MVP.

The MVP proved that the app can load a Codex-compatible pet and react to local Agent events. Phase 2 MUST make the app feel like a real desktop pet instead of a pet preview card.

Target outcome:

```text
The user sees only the pet character by default and can drag it around the desktop.
```

## 2. Scope

### 2.1 In Scope

Phase 2 MUST include:

- Transparent default pet window.
- No default stage background.
- No default bottom status/name card.
- Natural drag-to-move behavior.
- A smaller window profile appropriate for the pet body.
- Debug information preserved behind a debug-only overlay or mode.
- Existing event-to-animation behavior preserved.
- Existing tray show/hide/quit behavior preserved.

### 2.2 Out of Scope

Phase 2 MUST NOT include:

- New renderer types.
- Live2D/Rive/Lottie support.
- Skin marketplace or skin picker.
- New Agent protocol version.
- Cloud/network sync.
- Pixel-perfect click-through masking.
- Autonomous pet movement.
- Settings UI.
- Right-click command menu.

## 3. User Experience Requirements

### 3.1 Default Visual State

When the app starts in normal mode:

- The pet character MUST be visible.
- The window background MUST appear transparent.
- The bottom `petName/status/animation` card MUST NOT be visible.
- The large radial shell background MUST NOT be visible.
- The decorative glow behind the pet MUST NOT be visible by default.
- The pet MUST NOT appear inside a card, panel, stage, or preview frame.

The default experience SHOULD feel like:

```text
feibi is standing directly on the desktop.
```

### 3.2 Pet Body

The app MUST keep using the current Codex-compatible feibi skin unless explicitly changed later:

```text
/skins/feibi/pet.json
```

The pet MUST continue to play:

- `idle` on boot.
- `review` for thinking.
- `running` for working/coding.
- `waiting` for waiting user.
- `jumping` for success.
- `failed` for error.

### 3.3 Dragging

The user MUST be able to drag the desktop pet window by pressing and dragging on the visible pet area.

Expected behavior:

- Press on the pet, drag, release.
- The whole Tauri window moves.
- No text selection occurs.
- No browser image/canvas drag ghost appears.
- Dragging does not reset the current animation.
- Dragging does not block future event updates.

The implementation SHOULD prefer native Tauri drag behavior. If `data-tauri-drag-region` is insufficient on the canvas, use the Tauri window drag API.

### 3.4 Debug Information

The following information MUST NOT be shown in normal mode:

- pet name
- internal state
- current animation
- booting text
- status card

The implementation SHOULD preserve this information in debug mode:

- pet name
- internal state
- current animation
- latest error
- renderer readiness

Debug mode MAY be controlled by a simple compile-time/dev-time condition in Phase 2. A full settings UI is not required.

### 3.5 Error Visibility

If the pet fails to initialize, the app MUST still expose a readable error during development.

Acceptable Phase 2 behavior:

- Show the error in debug mode.
- Log the error to the dev console/Tauri log.
- Avoid adding a permanent visible error card in normal mode unless the pet cannot render at all.

## 4. Window Requirements

The Tauri window MUST remain:

- frameless
- transparent
- always on top
- non-resizable
- non-maximizable
- without native shadow

The default window SHOULD be smaller than the MVP preview window.

Recommended starting profile:

```json
{
  "width": 340,
  "height": 340,
  "minWidth": 300,
  "minHeight": 300,
  "maximizable": false,
  "minimizable": false,
  "resizable": false,
  "decorations": false,
  "transparent": true,
  "alwaysOnTop": true,
  "shadow": false
}
```

The exact size MAY be adjusted if feibi is clipped or visually off-center.

## 5. Rendering Requirements

PixiJS MUST keep:

- `backgroundAlpha: 0`
- current Codex atlas playback
- existing animation row definitions
- current skin loading and atlas dimension validation

Default mode MUST remove or hide:

- CSS shell background
- CSS glow
- permanent status card

Default mode SHOULD remove or hide Pixi stage platform/shadow if it reads as a background base rather than part of the character. A tiny transparent contact shadow MAY be reintroduced later if it improves grounding without looking like a panel.

Progress bar behavior in Phase 2:

- MAY remain implemented internally.
- SHOULD NOT be visible in normal mode unless the product decision is to keep progress as part of the pet body.
- SHOULD remain available for future debug mode or later UX design.

Speech bubble behavior in Phase 2:

- MAY be hidden in normal mode to satisfy the “only pet body” goal.
- MAY remain in debug mode.
- MUST NOT force a large permanent window layout in normal mode.

## 6. Protocol Compatibility

Phase 2 MUST NOT change the event API.

The following endpoint MUST continue to work:

```text
POST http://127.0.0.1:7788/event
```

The existing curl demos MUST continue to produce visible animation changes:

```bash
sh examples/curl/task-started.sh
sh examples/curl/coding.sh
sh examples/curl/waiting.sh
sh examples/curl/success.sh
sh examples/curl/error.sh
```

## 7. Acceptance Criteria

Phase 2 is complete when all of these are true:

- App starts and shows feibi without a visible background panel.
- No name/status card is visible in normal mode.
- No bottom text is visible in normal mode.
- The pet window can be dragged by pressing on the pet area.
- The pet remains always-on-top after dragging.
- The tray menu can still show, hide, and quit.
- `coding`, `waiting`, `success`, and `error` curl events still change the animation.
- TypeScript checks pass.
- Existing TypeScript unit tests pass.
- Rust tests pass if Rust code changed.
- Manual Tauri dev run confirms transparency and dragging.

## 8. Suggested Implementation Files

Likely files to edit:

- `apps/desktop/src/App.svelte`
- `apps/desktop/src/app.css`
- `apps/desktop/src/app/pet-controller.ts` if debug state needs small additions
- `apps/desktop/src/renderer/CodexPetRenderer.ts` if platform/progress visibility needs a mode switch
- `apps/desktop/src-tauri/tauri.conf.json`

Only edit Rust files if native drag behavior, window behavior, or platform integration requires it.

## 9. Verification Commands

From `apps/desktop`:

```bash
npm run check
npm test
```

If Rust/Tauri backend files changed:

```bash
cd src-tauri
cargo test
```

Manual run:

```bash
npx tauri dev
```

Manual event checks from repo root:

```bash
sh examples/curl/task-started.sh
sh examples/curl/coding.sh
sh examples/curl/waiting.sh
sh examples/curl/success.sh
sh examples/curl/error.sh
```

## 10. Future Follow-Up Candidates

After Phase 2, good next candidates are:

- Right-click menu for hide/debug/skin options.
- Optional speech bubble redesign that does not break the pure pet silhouette.
- Click-through mode for transparent areas.
- Remember last window position.
- Gentle idle behaviors such as blink, breathe, sit, or edge rest.
- Agent-specific adapters for Codex, Claude Code, and local scripts.
