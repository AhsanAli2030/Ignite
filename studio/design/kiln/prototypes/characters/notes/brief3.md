# Brief v3: what they hit and touch is lit and moves (and Gather turns blue)

## What this is
Studio (repo `/home/festerduck/dev/chi/CodeCraftStarter`) has two 3D characters drawn with three.js: **Gather** (molten glass that juggles glowing sparks) and **Bisque** (glazed clay with floating hands, acting like a little android robot). A throwaway browser prototype shows both side by side so the person can judge motion. It is a sketch, not product code: no tests, no repo edits. The quality bar is still high: Apple-like fluid physics (springs, momentum, gravity, damping, nothing on linear rails, nothing that pops in or out).

Version 2 (`gather2.js`, `bisque2.js`) was approved: "i like these". Their new request, verbatim: "make the gather blueish not cyan and we need to make sure that the elements they shot at or touch are properly illuminated and there is a proper motion for that".

So v3 keeps EVERYTHING in v2 (behaviour, timing, scenes, toggles, captions) and only adds what is below. When in doubt, leave v2 as it is.

## Files
Folder: `/home/festerduck/dev/chi/CodeCraftStarter/.superpowers/brainstorm/10763-1795291980/content/`
- Your file: `gather3.js` or `bisque3.js` (already a copy of the v2 file; edit it in place). Only this file.
- Host page: `characters-motion-v3.html` (read it, do NOT edit it). It loads three.js 0.160.1 (global `THREE`), `kiln-bundle.js` (`window.Kiln.motion` springs) and both character files.
- Your report: `/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/261026af-a110-48ae-b316-19d54e6fa7e6/scratchpad/motion-proto/<name>3-report.md`
- Someone else edits the other character's file at the same time: do not touch it.

The contract is unchanged from v2 (your file already follows it): `window.Scenes.<name> = mount(api) -> { play(scene) }`, scenes `rest | think | move | shoot`, `api = { pane, home, target, heat, reduced, caption(), extra() }`.

## New in the host: `api.light` and `api.hit`
Read the comment block "Light and touch, shared by both characters" in the host page. In short:
- `api.light(color) -> { set(x, y, z, power), off(), color(c) }`: a glowing thing at pane point (x, y), z px in front of the surfaces. It lights the rail card and the page piece as a point light on a flat face: brightness `power * (45/z)^2` (clamped to 1), falling off as `(1 + (d/z)^2)^-1.5` with distance d along the face, plus a brighter catch on the card's edge. Far in front (large z) = wide dim wash; about to land (small z) = small bright pool. Create a light once per glowing object and reuse it; `off()` when the object is gone.
- `api.hit(x, y, vx, vy, mass)`: an impulse at pane point (x, y) by something of `mass` (1 = one spark) moving at (vx, vy) px/s. The deepest element under the point (a rail bar, the rail's field, a piece tile, the piece's title bar, or the card) is pushed along the motion, pressed into the screen and tilted by where it was struck, then springs back; 35% goes on to the card holding it. Returns the element hit or null. It already does nothing to motion when reduced motion is on.
- Coordinates: pane pixels, origin at the pane's top-left inside its border: the same frame as your canvas (it covers the pane at `inset: 0`).
- `window.__stages` is exposed for checking only; do not use it in your file.

## What to wire (both characters)
1. **Everything that glows is a light.** Each spark, thought, shot or ember gets one light in its own colour from `api.heat`.
   - In flight: z about 50 to 80, so a soft wash grows on the card as it comes near.
   - At contact: z comes down to about 10 to 16, a tight bright pool.
   - Landed (bead, mark, ring): power follows that effect's own heat and fade, so the pool cools and fades with it over its 1.5 to 2.5 s.
   - Power and z follow the object's physics every frame. Ramp in as the object appears; never pop. No allocations per frame.
2. **The character's own glow lights what is near it.**
   - Gather: its glass glow. Power follows heat: faint at rest (frosted, about 0.1 to 0.15), up to about 0.8 when hot. z = its height above the surface below it.
   - Bisque: the antenna knob's blink and its eyes, as small lights. A brief flash per blink.
3. **Every contact is a hit.** Pass the real velocity at contact and a mass.
   - Cases: a spark touching an earlier answer (the skip touches a rail bar); a spark or a thought landing on the piece; a bounce (velocity just before it); Bisque's shots on impact; the ember on its spot.
   - Mass: a Gather spark about 0.6 to 1 (soft glass, it gives gently). A Bisque shot about 1.2 to 1.6 (dense and fast, a crisp knock).
   - Arriving after a trip (move scene): a soft press on the card it arrives over, as the cushion of its hover (mass about 2 to 3, its arrival velocity). Only if it looks right; skip it if it reads wrong, and say so in the report.
   - A thing resting on a card does not hit every frame: one hit per contact.
4. **"Today's timing" pressed:** landings vanish as today. Lights follow whatever is on screen, so they go with it. Hits still happen.
5. **Reduced motion:** lights still fade in and out with their effects. `api.hit` already handles motion.

## Gather only: blue, not cyan
`api.heat` for Gather is now blue (Clinker's blue: ramp `#0f2a5c #1846a8 #2468ec #3f8fff #5cc8ff #e6f6ff`, glow `#3f8fff #2b7fff`, spark `#5cc8ff`, bounce `#4c8fff`, glass `#08183a #2b7fff #5cc8ff #e6f6ff`). The room tokens on the pane's section are blue too.
- Find every hard-coded teal or cyan in `gather3.js` and move it to the blue family. That includes `MILK #e4f6f7`, `SHADE #4d9fa4` and `RIM #c2eef4` near line 126, shader constants, spark and bead colours, and CSS colours. Prefer deriving from `api.heat` over hard-coding.
- The frosted glass at rest must read as cool blue-tinted frosted glass. Not silver-grey, not cyan, never dark.
- The hot (thinking) fill follows the heat ramp, which is now blue.

## Bisque only
Nothing else changes.

## Check your work
- Render it headless and look at frames. Write your check script in the scratchpad folder above (never in the repo).
- Load Playwright: `require('/home/festerduck/.claude/skills/algorithmic-art/node_modules/playwright-core')`.
- Launch: `chromium.launch({ executablePath: '/home/festerduck/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })`, viewport 1400×900.
- URL: `http://100.111.223.13:59378/?key=ead0403bd54470a0ec39ff8d6f53a44d29f460116d19720ece611b9b0fda7877`. It serves the newest .html, which is v3. Do not restart the server.
- Click each scene button and take screenshots at several moments: approach (the light growing on the card), contact (pool and the card giving), and the aftermath at 0.5 s and 1.5 s after landing. Read them. Headless runs slowly (10 to 28 fps), so time by what you see.
- Console: the one 404 (the favicon) is expected; anything else is yours.
- Iterate until it looks right. Leave no background processes.

## Report
- Write the full report to your report file: the lights and hits you wired (where, numbers: z, power, mass), the colours you changed, and any host change you would want. Describe host changes; do not make them.
- Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), the file written, one line on what the screenshots showed, and concerns. At most 8 lines.
- Never dispatch subagents.
