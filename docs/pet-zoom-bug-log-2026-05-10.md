# Pet Zoom Bug Log - 2026-05-10

## Purpose

This note records the current desktop-pet zoom bugs, one failed repair attempt, and the observations gathered during debugging.

Per the user's instruction for this round:

- the bad zoom fix has been reverted
- this document records findings only
- no further runtime fix is applied here

## Current Status

- Bad fix reverted by commit `c987d4d`:
  - `Revert "fix: align pet canvas with zoom stage"`
- This note replaces the mistakenly created `.docx` bug log and keeps the investigation in the repo's normal `docs/*.md` flow.

## Confirmed User-Reported Bugs

The original zoom issue is still unresolved. Confirmed behavior:

- At larger sizes, the pet roughly scales around an anchor point.
- Once the pet shrinks below a threshold, the visible pet content shifts noticeably toward the bottom-right.
- This is not a tiny accumulated error. It is a large, obvious jump.
- At the minimum size, the pet is partially clipped, so the character is no longer fully visible.

## Important User Hypothesis

The user's key debugging direction is:

- the container itself may still be resizing correctly
- the visible pet content inside the container may be the thing that starts shifting at a threshold

This hypothesis should remain the primary lens for the next debugging pass.

## Failed Fix That Was Reverted

A bad repair attempt was made in commit:

- `0b52727 fix: align pet canvas with zoom stage`

User-reported regressions from that version:

- The container size changed, but the visible pet content no longer scaled properly.
- The pet looked almost the same size even while the container was shrinking.
- Drift started earlier than before.
- Once the threshold was reached, the drift became even more severe than the original bug.

Because of these regressions, that fix was reverted and should not be used as the baseline for further work.

## Observations Captured During Debugging

Temporary debug instrumentation was added during investigation and later removed by the revert path. The observations below are still worth keeping.

### What the temporary logs suggested

- Pixi sprite bounds themselves did not show direct evidence of suddenly jumping around at the same moment as the visible drift.
- The more obvious mismatch appeared between the layout/container side and the canvas presentation side.
- This means the problem may be closer to canvas layout, CSS scaling, or stage/canvas alignment than to animation frame slicing.

### Sample captured values

At one point during temporary instrumentation, when zoom was observed at `0.650`, the following values were recorded:

```text
zoom 0.650 target 0.650
stage rect 208.0x208.0 @ 496.0,303.0
canvas rect 208.0x208.0 @ 552.0,359.0
scene pos 160.0,170.0 scale 1.000
sprite 240.0x260.0 @ 40.0,40.0 local 192.0x208.0 @ -96.0,-104.0
```

What this suggested at the time:

- the `canvas rect` had drifted relative to the `stage rect`
- the visible displacement was roughly `+56px` on both axes
- sprite-local bounds did not show the same kind of jump

This observation is useful, but should not be treated as a final root-cause proof because it was captured during a debugging branch that was later reverted.

## What Is Confirmed vs Unconfirmed

### Confirmed

- The reverted fix made the behavior worse.
- The original bug still exists.
- The drift is large and threshold-like, not just tiny rounding noise.
- There is enough evidence to keep investigating container/canvas/presentation alignment, not just Pixi sprite math.

### Not yet confirmed

- Whether the original threshold jump is caused primarily by CSS transform behavior, grid centering, canvas box sizing, Tauri window constraints, or an interaction between them.
- Whether the minimum-size clipping is the same bug chain as the threshold drift or a second issue layered on top.
- Whether wheel zoom and trackpad zoom share exactly the same failure mode near the threshold.

## Guidance For The Next Debugging Pass

The next pass should avoid another speculative fix-first attempt.

Recommended order:

1. Start from the reverted baseline, not from the bad fix.
2. Add observation-only logging first.
3. Capture the same metrics at four points:
   - above the threshold
   - near the threshold
   - below the threshold
   - minimum size
4. Sample only after DOM layout has settled for that frame.
5. Compare:
   - shell rect
   - stage rect
   - canvas rect
   - renderer scene position/scale
   - sprite bounds
6. Only after identifying which layer jumps first should a real repair be attempted.

## Round Result

- Bad fix reverted.
- Bug record moved into repo-native Markdown docs.
- No new runtime zoom fix applied in this round.
