# BuildReplay

Build replay sits under the stage once a build has finished and lets the person scrub back through it: a track with a tick for every event, an amber playhead, play and pause, and the time. The stage above shows the build as it was at that moment.

## Anatomy

- **Label:** the current event ("Made the Today page", `body`, `stage-text`). One line, cut with an ellipsis.
- **Row:** a play and pause IconButton, the **track**, and the time ("0:42 / 2:18", tabular figures, `caption`). Technical puts the event number in mono before the time ("4 of 9").
- **Track:** a pill on `stage-sunken` with a `stage-line` hairline, 8px tall inside a 28px target. The played part fills with `stage-line`. Each event is a 2px tick (`stage-line-strong`, `stage-muted` once passed) with a larger invisible target and a tooltip ("0:21 · Made the Patients page"). The **playhead** is a 12px `amber` dot with a soft amber halo and a `stage` gap around it.
- The strip is `stage` with a 1px `stage-line` edge and `radius-2xl`, part of the stage, dark in both themes.

## States

- **Paused:** the play glyph; the playhead rests on an event.
- **Playing:** the pause glyph; the playhead moves at ten times real speed and the label changes as events pass.
- **Hover** (track): upcoming ticks brighten to `stage-muted`; the playhead's halo grows. **Dragging** (`is-drag`): the playhead shrinks to 0.9.
- **Focus:** the 2px `focus` ring at a 2px offset around the track.
- **Finished:** the playhead on the last event; play restarts from the start.
- **Not ready** (`data-state="disabled"`): the build has not finished. One line says so, the track is empty, there is no time, and the controls are `aria-disabled` with the same words as a tooltip.

## Behaviour

- **Dragging or clicking** the track snaps to the nearest event: the replay moves between events, not pixels.
- **← →** (or ↑ ↓) jump to the previous or next event, **Home** and **End** to the first and last, **Space** plays or pauses. Each pauses first. The label, time and stage update at once.
- While replaying, the stage's narration shows the same label, with pieces and pages back in the state they had.

## Motion

- Jumping (drag, keys, clicks) **never animates**.
- During playback the playhead is set each frame, and the label **crossfades** with a 2px blur (120ms out, 180ms in) on a new event.
- Playhead hover and press change over `dur-hover` and `dur-press`, `ease-out`.
- **Reduced motion:** playback still moves (the person asked for it); the press shrink is dropped.

## Simple vs Technical

Technical adds the event number. Event wording can differ: "Fixed 2 small mistakes" in Simple, "Fixed 2 type errors" in Technical.

## Accessibility

- The track is `role="slider"` with `aria-valuemin`, `aria-valuemax` (seconds), `aria-valuenow`, `aria-valuetext` ("0:42, Made the Today page") and an `aria-label`. One tab stop.
- The play button's name follows its state ("Play the replay", "Pause the replay") and its tooltip shows Space.
- Announce the label when someone jumps, not every event during playback.

## Writing

- Events say what was made, past tense, real names: "Made the Today page", "Put the app together".
- Time is `m:ss`. The label never repeats the time.

## Markup

```html
<div class="k-buildreplay" data-state="paused" role="group" aria-label="Replay of the build">
  <p class="k-buildreplay__label">Made the Today page</p>
  <div class="k-buildreplay__row">
    <button class="k-iconbtn k-buildreplay__play" aria-label="Play the replay">…</button>
    <div class="k-buildreplay__track" role="slider" tabindex="0" aria-label="Build replay" aria-valuemin="0" aria-valuemax="138" aria-valuenow="42" aria-valuetext="0:42, Made the Today page" style="--k-p:.304">
      <div class="k-buildreplay__rail"><span class="k-buildreplay__tick" style="--k-t:.152"></span>…<span class="k-buildreplay__head"></span></div>
    </div>
    <span class="k-buildreplay__time k-num">0:42 / 2:18</span>
  </div>
</div>
```
