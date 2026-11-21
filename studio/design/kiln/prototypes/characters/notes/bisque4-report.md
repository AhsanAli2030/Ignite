# Bisque v4: left alone (report)

File: `/home/festerduck/dev/chi/CodeCraftStarter/.superpowers/brainstorm/10763-1795291980/content/bisque4.js` (v3 plus about 450 lines; v3's scenes, lights, hits, captions and "Today's timing" are untouched). Host and `gather4.js` were not touched.

## What was added to the contract
- `play('alone')`: the whole ladder on the compressed clock. Pressing "Left alone" again restarts it (wakes first if asleep).
- `pointer(x, y)`: stores the pointer (pane px, null on leave). Effects below.
- `api.extra('Next emote', ...)`: each press plays the next emote in the fixed order check, radar, polish, tidy, dance, wave, recalibrate. It cuts what is going on (a thinking scene stows its thoughts first, then it plays), wakes it first if it sleeps, and a press during an emote cuts it and starts the next. Pressed state ignored.
- The returned object also has two checking-only methods, `emote(id)`, `_ladT(t)` and `_pick(room)`; the host does not use them.

## The ladder (scene `alone`), measured in the headless run (60 fps frames)
| Phase | Prototype clock as built | Product clock I would use |
|---|---|---|
| Calm (breathing, blinks, glances, a look at the pointer when it moves) | 0 to 2.7-3.3 s (jittered) | until about 20 s of no activity |
| Emotes, one at a time, calm between | start-to-start `max(rnd(4.5,7), its length + 1.2)`; 3 or 4 (never starts one that would not end before drowsy); first at 3 s | every 12 to 25 s, same rule |
| Drowsy | 20 s, lasts about 3.3 s | about 90 s |
| Standby (power-down 1.5 s, then asleep) | asleep at about 25 s | about 2 min |
| Dream moment | first 3 to 5 s after falling asleep (so the 30 s tour shows one), then every 6 to 10 s | every 6 to 10 s (first one also 6 to 10 s) |
| Woken | boot about 3.1 s (or start from drowsy about 1.7 s), then a look at the pointer, then the ladder starts again from calm | same |

Pointer activity near the character (within 260 px of its face) does three things: it draws a look (any scene, when nothing else is looking: lid first, body a beat later, for 1.6 s after the last move); while awake it pushes the drowsy deadline back (the ladder clock is held to at most 12 s, so it will not be drowsy for at least 8 s more, but emotes carry on); and while drowsy or asleep it wakes it. A near and moving pointer makes the next emote the wave (unless the last one was a wave).
Choosing another scene (or "Next emote") while drowsy or asleep: the director runs the wake first (a boot or a start), then the scene begins. Tested: asleep then "The shot" fired its ember after the boot.

## The picker
By weight, never the same twice running, never one of the last floor(n/2) = 3 picks (n = 7), only those that fit the time left before drowsy. Weights: check 1, recalibrate 1, radar .8, wave .6, tidy .5, polish .45, dance .3 (big ones rarer). 400 picks in a page run: 0 repeats, 0 within the last 3; counts check 61, recal 66, radar 59, tidy 56, wave 58, polish 58, dance 42 (before the last weight tweak; dance is the rarest). Context first: with the pointer near and moving, the pick is the wave (checked: `ctx = wave`, the next pick was another emote).
Variants: each emote has 3; a variant is never the one it used last time. On top of that every run jitters speed (about +-15 to 20%), random side, and for tidy a random bar.

## The emotes as built
1. **Servo self-check** (about 3 s). v0: each hand in turn (random first) goes out and forward, rotates +75 then -75 (servo, snaps still), flexes twice, snaps to level; v1: each hand takes four 30 degree click-stops (30, 60, 90, 120); v2: both hands at once, mirrored, then three blinks "all clear". The lid watches the working hand, the antenna blinks with every step. New hand controls: wrist turn `h.rot` (spring, degrees) and flex `h.flex` (percent longer, volume kept).
2. **Radar sweep** (3 to 3.6 s). v0: two sweeps of the lid (+-58 degrees, period 2 s), antenna pings at each end, eyes follow, the lid tips with the turn; v1: stepped scan, a stop and a ping at seven stops (+-48); v2: one and a half sweeps (+-62), then it locks on the page with three quick blinks and a nod.
3. **Polish** (about 4 s). A hand (random side) rubs a circle on the glazed dome, z following the clay surface; eyes look up at it; v2 starts with a small breath (mouth). Then a glint (additive sprite streak with a faint `api.light`) runs across the glaze left to right or back, the eyes follow it, then it sits up prouder (lift .1, pitch back, smile, hands 'proud') and nods.
4. **Tidy** (about 3 s). A hand reaches to a rail bar, onto its end, and `api.hit` (mass 1.2, about 150 to 260 px/s) knocks it; the bar tilts and settles (seen: middle bar deflects). v0 one nudge, v1 two, v2 smooths along the bar in three presses. Then one nod.
5. **Dance** (about 3.5 s). Four crisp stepped beats (0.34 to 0.5 s each) of both hands and the lid, with an antenna blink, a knob tick and a small hop on each; then a held pose for 1 s (hands up wide, a salute, or arms out). Three choreographies, mirrored at random.
6. **Wave** (about 2.5 s, pointer-aware). A hand on the pointer's side goes up and out and waves with crisp wrist swings (v0 four swings, v1 two bigger, v2 a salute to the lid and away). The lid looks at the pointer (or turns to the side, with none). Caption says "waves at the pointer".
7. **Recalibrate** (about 2.5 s). A glitch (3 frames of jitter on the body, eyes flickering), the lid knocked off level (18 to 24 degrees about its far rim, so the other side lifts and shows the clay underside), the antenna flashes, an error squint twice, then a precise servo snap back to level with a blink and a nod. v1 knocks it both ways; v2 a hand taps it level. New: `lidTilt` spring and the pivot maths.

## Drowsy, asleep, wake
- **Drowsy ("low battery")**: antenna and glow dim (`Z.dim`), eyes narrow to slits, the hands go down in small servo steps (two steps, -10% of a body each), one slow blink, then a power-down yawn: the hatch opens a crack (lift 3 px, tilt 11 degrees), the antenna glows up inside it, and it shuts with a click; it rises a hair and tips its head back during the yawn.
- **Standby ("asleep")**: the hands dock one at a time with a click against its sides, the eyes go to a thin dim bar (the face's new flat mode), the body sinks .14 of a body and bows, the lid seats with a click, and the antenna becomes a standby LED that breathes on a 3 s cycle. Dream moment: three blink patterns (short-short, short-long-short, long-short-short) with the eye line brightening in step and its light flicking; 35% of the time a hand twitches.
- **Boot ("wake")**: three quick antenna blinks (standby LED off), eyes scan open left to right (a scan line crosses the face; bars on one side, open on the other), the lid lifts a hair, the body rises, the hands unfold one at a time in two click-stops (dock, half, rest), a look around once (shorter if a scene is waiting), a nod. From the pointer it then looks at the pointer for .9 s.
- **Drowsy wake ("embarrassed start")**: the head snaps up, eyes wide, antenna flash, a hop and a jolt of the lid, hands back, then a sheepish look away and a look back. Chosen over a boot when the eyes are less than 80% shut and the body has not sunk.
- Everything is exponential-eased (no overshoot) or a spring, nothing pops. Three face additions in `drawFace` (flat eye bar, dim, eyes-open scan) and the `fkey` cache extended; the body and its look are otherwise v3's.

## Reduced motion
No emotes. The `alone` scene is: calm 3 s, drowsy (a short fade to narrowed eyes, dimmed antenna, hands lowered), asleep after 2.5 s (a still pose: eyes bar, hands docked, sunk, standby LED steady at a low level, no breathing), wakes with a short fade when the pointer moves. "Next emote" shows "Reduced motion: no emotes". The pointer does not draw a look. Moods (all scenes) now fade for a moment instead of jumping, as the brief says. Checked in a run with reduced motion emulated.

## What I checked (headless, a stepped 60 fps clock so frames are exact)
Contact sheets of every emote (zoomed for recalibrate, tidy, the yawn), the whole ladder to asleep and a dream (calm, 3 emotes, drowsy at 1230 frames, standby, a dream), a pointer wake from drowsy and from standby (full boot), a scene change from standby (boot, then the shot), the reduced-motion ladder with its pointer wake, the pointer look in `rest` (turns right, then left), and the button in the fixed order from the thinking scene. A real-time run of "Play everything" with "Left alone" pressed twice and a pointer move over the pane: all scenes, captions as expected, no console errors except the known favicon 404. No allocations were added in the frame loop (the face key array is now preallocated; the scene generators allocate only closures when an event starts).

## What I decided myself
- Seven emotes, not more: the brief's seven, each with three variants; the three old rest fidgets stay in `rest`.
- Pointer activity pushes back the drowsy deadline but does not stop emotes or the wave.
- A reaction to "Left alone" pressed again (restart).
- The first dream comes 3 to 5 s after falling asleep (sooner than the 6 to 10 s of the table) so the 30 s tour shows one.
- A "Next emote" press cuts a thinking scene (it stows its thoughts) rather than waiting for it to finish.
- The wake from drowsy is a start, from standby a boot, chosen by how far down it is.
- The `emote` scene (internal, set by the button outside "Left alone") stays calm between presses.

## Concerns and host changes I would want
- Asleep is at about 25 to 27 s in the tour, drowsy at 20 s; in "Play everything" the 36 s slot leaves about 9 s asleep, one dream, then the next scene wakes it (boot about 3 s). If the person wants to see the pointer wake, the host could leave the pane unhidden (it already does).
- The lid knock and the glitch are small at the pane's scale (the lid is about 36 px wide); they read in the zoomed captures and on a retina screen, less in a thumbnail. I could exaggerate the lid knock further.
- The yawn's hatch crack is subtle (a dark gap under the knob and a glow, not a dark mouth); the mouth is hidden behind the lid.
- Weights give big emotes only a modest lower rate (dance 42 of 400, others 56 to 66) because the "not in the last 3" rule evens the bag out; I tightened the weights afterwards but did not re-run the count.
- Gather's own v4 file is separate; a shared host could expose the same `Z`-like "sleepy" state if the two ever need to match, but nothing in the host is needed.
