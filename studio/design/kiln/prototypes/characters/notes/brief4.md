# Brief v4: left alone (emotes, drowsy, sleep, wake), each in its own way

Read `brief3.md` (same folder) first. Everything in it still holds (what this is, the quality bar, the contract, `api.light` and `api.hit`, checking with Playwright, the report), except what this file changes. v3 (`gather3.js`, `bisque3.js`) is what the person has seen; v4 keeps ALL of it and only adds what is below.

## What the person asked (verbatim)
"we would also want to add more animated emotes to the chars such as if there is not activity then it sleeps or something like this and some other good ones also. we do not want it feel very repetitive."

Today in the product, every character does the same two fidgets when idle: a small hop or a glance, every 6 to 13 s. Every character also does the same doze after 25 s: the `asleep` mood in `studio/web/src/creature/drive.ts` (eyes shut, sunk, hands tucked, slow breathing), and moving the pointer wakes it with a little shake (`drv.startle`). Enhance that, do not replace it: the same moments, each character's own way, many more of them, and never mechanical.

## Files
- Folder: `/home/festerduck/dev/chi/CodeCraftStarter/.superpowers/brainstorm/10763-1795291980/content/`.
- Your file: `gather4.js` or `bisque4.js`. It is already a copy of v3; edit it in place. Only this file.
- Host: `characters-motion-v4.html`. Read it; do not edit it.
- Report: `/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/261026af-a110-48ae-b316-19d54e6fa7e6/scratchpad/motion-proto/<name>4-report.md`.
- The server serves the newest `.html` (v4) at the same URL.

## New in the contract
- **A fifth scene, `play('alone')`.** It runs the whole ladder below on a compressed clock, so the person sees it in about 30 s. "Play everything" now ends with `['alone', 36]`.
- **`pointer(x, y)`.** The host calls this method on your returned object (beside `play`) on every pointer move over your pane, in pane pixels, and calls `pointer(null, null)` when the pointer leaves.
- **Wake-ups.** Pointer movement near the character wakes it from drowsy or asleep, with its own wake-up. So does choosing another scene: it wakes first, then goes on. In any scene, the pointer may draw a look.
- **A "Next emote" button.** Add `api.extra('Next emote', fn)`. Each press plays the next emote of the character's set in a fixed order, at once, waking it first if needed. This lets the person see every emote quickly. The button's pressed state does not matter; ignore it.
- **Captions.** Keep the caption truthful in `alone`. Examples: "Left alone: it stretches", "Getting drowsy", "Asleep (move the pointer over it to wake it)", "Waking up".

## The ladder (scene `alone`)
| Phase | Prototype clock | Product clock (report it; do not build it) |
|---|---|---|
| Calm: today's idle (breathing, blinks, glances, a look at the pointer when it moves) | about 3 s | until about 20 s of no activity |
| Emotes, one at a time, with calm between them | 4.5 to 7 s apart, jittered; 3 or 4 of them | every 12 to 25 s |
| Drowsy: its own yawn, sag and slow blinks; a pointer move here brings it back with a small embarrassed start | at about 21 s | at about 90 s |
| Asleep: its own sleep, which stays until woken. Every 6 to 10 s a small dream moment: a twitch, a murmur of light | at about 25 s | at about 2 min |
| Woken: its own wake-up, then a look at the pointer, then calm | — | — |

## Never repetitive (both characters)
- **The picker.** Pick by weight. Never the same emote twice running, and never one used in the last `floor(n/2)` picks. Big emotes are rarer than small ones.
- **Variants.** Each emote has 2 or 3 variants, or random direction, size and speed within about ±20%, so a repeat never looks identical.
- **Timing.** Intervals are jittered, never fixed.
- **Context first.** If the pointer is near and moving, a pointer-aware emote (peek or wave) wins over the next one in the bag.
- **Physics.** The same rules as before: springs, volume-preserving squash, follow-through, nothing pops. Use `api.light` and `api.hit` where it is natural, for example a spark that lights the rail, or a hand that nudges a rail bar.

## The emotes: my reading of each character (build these; improve within the character if you see better)

### Gather: molten glass, soft, quick and curious; it glows when something goes well
- **Stretch:** it grows tall and thin (volume kept), holds a beat, then drops back with a jiggle.
- **A spark to itself:** it tosses one idle spark, catches it, and bounces it once off its head. Real gravity; the spark lights the rail.
- **Peek** (pointer-aware): it leans toward the pointer, eyes wide, then eases back. A ripple runs through the glass.
- **Shiver:** a ripple runs over its glass like a chill, and its glow flickers once.
- **Spin:** a happy pirouette with its hands trailing, settling with a wobble.
- **Hum:** it bobs to a little 3 or 4 beat rhythm, hands swaying, a soft glow on each beat.
- **Reflection:** it leans down to look at its own glow on the rail under it. The rail lights (`api.light`), and it smiles.

Drowsy, asleep and waking:
- **Drowsy:** the glow dims, the glass sags (softens downward), heavy slow blinks, and one big slow yawn (the mouth opens wide, the body stretches tall then sinks).
- **Asleep:** it melts into a low soft dome (squash about .8), eyes closed as arcs, hands tucked. The frost dims to a dull cool blue, with slow deep breathing about 4.5 s per breath. Now and then a soft glow pulse, like a dream. No "Zzz" text, and NO bubbles: the person rejected bubbles once.
- **Wake:** a jiggle shudder, it springs back to shape with an overshoot, blinks twice and looks at the pointer.

### Bisque: a little android robot in a glazed clay body, calm, neat and a little proud
- **Self-check:** each hand in turn runs a quick servo test (rotate, flex, snap still), and the antenna blinks with each step.
- **Radar sweep:** the lid turns (tips) side to side like a scanner, with the antenna blinking in time and the eyes following.
- **Polish:** a hand rubs its glazed dome in small circles, then a glint runs across the glaze, and it sits up a little prouder.
- **Tidy:** a hand reaches down and nudges a rail bar straight. The bar takes an `api.hit`, then it gives one satisfied nod.
- **Dance:** four crisp stepped beats of hands and lid in a pattern, ending in a held pose.
- **Wave** (pointer-aware): a crisp robot wave toward the pointer.
- **Recalibrate:** a tiny glitch twitch (a frame of jitter, its lid knocked off level), then a precise snap back to level.

Drowsy, asleep and waking ("low battery", "standby", "boot"):
- **Drowsy:** the antenna dims, the hands lower in small servo steps, the eyes narrow, and the hatch opens a crack in a power-down yawn, then shuts.
- **Asleep:** the lid closes, the eyes go to a thin dim line, the hands dock against its sides, and it sinks a little. The antenna breathes slowly, like a standby LED (about 3 s). A dream moment is a tiny blink pattern.
- **Wake:** boot. Three quick antenna blinks, the eyes scan open left to right, the hands unfold one at a time with click-stops, the lid lifts, and it looks around once ("systems on").

## Also
- **Reduced motion:** no emotes. Asleep is the still asleep pose, and moods change with a short fade.
- **The other scenes:** they must still work, and enter gracefully from asleep (wake first).
- Keep 60 fps and no allocations in the frame loop.

## Report
- Write the full report to your report file: each emote as built, its variants and numbers, the picker, the ladder, the product clock you would use, and what you decided yourself.
- Return only: status, the file written, one line on what the screenshots showed, and concerns. At most 8 lines.
- Never dispatch subagents.
