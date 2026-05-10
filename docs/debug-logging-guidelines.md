# Debug Logging Guidelines

## Purpose

Debug logs in the desktop pet should be configurable, scoped, and easy to disable.

Do not add permanent ad hoc `console.log` calls directly in feature code. New frontend logs should go through the shared logger in:

```text
apps/desktop/src/app/logger.ts
```

When running inside Tauri, frontend logs are forwarded through:

```text
apps/desktop/src/app/tauri-log-sink.ts
apps/desktop/src-tauri/src/frontend_log.rs
```

This writes enabled frontend observations to the normal Tauri log file, for example:

```text
~/Library/Logs/com.pixelsama.desktoppet/Agent Desktop Pet.log
```

Rust-side logs should continue to use the `log` crate so the Tauri log plugin can control output by level.

## Frontend Configuration

Frontend logs are controlled by level and channel.

Supported levels:

```text
silent, error, warn, info, debug, trace
```

Supported channels:

```text
app, zoom, layout, renderer, window
```

Environment examples:

```bash
VITE_DESKTOP_PET_LOG_LEVEL=debug
VITE_DESKTOP_PET_LOG_CHANNELS=zoom,layout,renderer,window
```

Query string examples:

```text
?desktopPetLogLevel=debug&desktopPetLogs=zoom,layout
?desktopPetLogLevel=trace&desktopPetLogs=all
?desktopPetLogs=window
```

If channels are provided without an explicit level, the frontend treats that as `debug` for those channels. By default, observation logs are off and warning/error logs remain visible.

## Adding New Logs

When adding logs:

1. Choose an existing channel if it fits.
2. Add a new channel only if the state belongs to a distinct subsystem.
3. Prefer structured objects over interpolated strings for internal state.
4. Keep high-volume logs at `debug` or `trace`.
5. Include the phase or lifecycle point in the message, for example `visual-flush` or `native-commit`.
6. Avoid logging secrets, auth tokens, absolute user data, or full event payloads when metadata may contain sensitive content.

## Current Zoom Bug Observability

The zoom investigation uses four coordinated frontend channels:

- `zoom`: input scale, target scale, pending visual scale, and derived dimensions.
- `layout`: shell, stage, and canvas DOM rectangles plus canvas attributes.
- `renderer`: Pixi canvas size, scene position/scale, sprite world bounds, and sprite local bounds.
- `window`: cached Tauri zoom state, pending native resize targets, and native window size/position after commits.

Recommended local debugging URL:

```text
http://localhost:1420/?desktopPetLogLevel=debug&desktopPetLogs=zoom,layout,renderer,window
```

Capture the same sequence around the bug:

```text
above threshold -> near threshold -> below threshold -> min scale
```

The first channel that jumps identifies the layer to repair:

- `layout` jumps first: DOM/CSS sizing or grid alignment.
- `renderer` jumps first: Pixi scene transform or sprite bounds.
- `window` jumps first: native Tauri resize, position, scale factor, or min-size behavior.
- `zoom` jumps first: scale math, anchor math, or scheduling.
