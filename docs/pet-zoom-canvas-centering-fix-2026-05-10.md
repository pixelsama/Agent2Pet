# Pet Zoom Canvas Centering Fix - 2026-05-10

## Purpose

This note records the repair attempted after the zoom observation pass that used configurable `zoom`, `layout`, `renderer`, and `window` logs.

## Debug Finding

The logs showed the first visible mismatch in the DOM/layout layer, not in Pixi:

```text
zoom 0.65
stage rect 208x208 @ 7,7
canvas rect 208x208 @ 63,63
canvas client 320x320
renderer scene 160,170 scale 1
sprite bounds 240x260 @ 40,40
```

The `+56px` canvas drift matched:

```text
(320 - 208) / 2 = 56
```

That means the canvas still had a `320x320` layout box while CSS `transform: scale(0.65)` only changed the visible box. When the stage became smaller than the canvas layout box, the visible transformed canvas moved toward the bottom-right.

## Fix

The canvas is now centered inside `.pet-stage` with absolute positioning:

```css
top: 50%;
left: 50%;
transform: translate(-50%, -50%) scale(var(--pet-visual-scale, 1));
```

This keeps the unscaled `320x320` canvas layout box out of grid alignment and makes the visible scaled canvas stay centered on the stage for all zoom levels.

## What This Fix Avoids

This does not change:

- Pixi renderer size.
- Sprite atlas slicing.
- Window zoom math.
- Tauri native resize behavior.
- `petZoomSizeForScale` dimensions.

The goal is deliberately narrow: keep the visible canvas aligned with the stage center without repeating the earlier reverted attempt that resized the canvas presentation to the stage size.

## Follow-Up Verification

Recommended manual verification:

1. Start the app with layout logs:

```bash
VITE_DESKTOP_PET_LOG_LEVEL=debug VITE_DESKTOP_PET_LOG_CHANNELS=zoom,layout,renderer,window npx tauri dev
```

2. Wheel down from `1.0` to the minimum scale.
3. Confirm the final layout log has canvas and stage rects with the same top-left position:

```text
stage rect 208x208 @ 7,7
canvas rect 208x208 @ 7,7
```

4. Confirm the pet is not clipped at minimum zoom.

## Automated Verification Run

After this change, the following checks passed:

```bash
npm run check
npm test
npm run build
```

Because this is a CSS visual alignment fix, the final confidence check should still be the manual Tauri zoom pass described above.
