/**
 * The line of characters (docs/superpowers/specs/2026-11-18-studio-characters-design.md §2): every 3D character at once, alive, on one clear
 * canvas that covers the whole window, so nothing is drawn around any of them and nothing holds them in: one that is picked up can be carried
 * or thrown anywhere on the screen. Each is the creature's own body (creature/bodies.ts) driven by the
 * creature's own behaviour (creature/drive.ts `createDriver`) in its own manner (manner.ts): what a character does here is what it does in
 * the product. This file only gives them a place to stand, a light, a shadow, and a person to notice.
 *
 * It draws the bodies itself because `live()` gives a page one creature, not a line of them. Nothing in the creature's folder is changed: the light and
 * the room the glass and the glaze reflect are set up here the way creature/stage.ts sets them up (if that look changes there, it is to be
 * brought here too: the design's merge notes).
 *
 * The page puts a real button over each place (the keyboard's and the reader's way in) and tells this file what the pointer does.
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type CreatureName, type EmoteNow, type Heat, type Rest } from '@/creature/body';
import { createDriver, type DriveInput, type DriveMood } from '@/creature/drive';
import { ladder, picker } from '@/creature/emote';
import { disc, glowDisc } from '@/creature/floating';
import { mixHex, placeBits, placeFrost, tintBits } from '@/creature/frost';
import { BODY_PX } from '@/creature/place';
import { peak } from '@/lib/studio/touch';
import { bodyOf } from './body-of';
import { reducedMotion } from '@/lib/reduced-motion';

/** How far a body hovers over its shadow, in body heights; how far the eye is above the line it looks along, in radians (creature/stage.ts). */
const GAP = .2, TILT = .098;
/** Every character is drawn as tall as a body of this height in world units, whatever its own. */
const TALL = 2.1;
const N_SPARK = 14;
/**
 * A frosted body's caustic on the ground it hovers over (creature/stage.ts, contract-gather §3.5): how deep it lies, world units of the body, and how far
 * right of its middle (9 of the prototype's px).
 */
const CAUSTIC_D = .73, CAUSTIC_X = 9 / (120 / 2.1);
/** Left alone this long, it is asleep; the pointer moving within this many px wakes it (and, moved in the last `MOVING` s, makes its pointer-aware emote win). */
const DOZE_MS = 30_000, NEAR = 260, MOVING = 1.2;
/**
 * Its showcase clock (§11.6), as fractions of `DOZE_MS` (emote.ts `ladder`): emotes from 6 s, 6 to 13 s apart (today's fidgets), drowsy at 25 s, asleep
 * at 30 s. The first comes between 6 and 10.5 s (today's first fidget came at 5 to 11 s), so the two do not start together.
 */
const CLOCK = { emoteAt: 6 / 30, drowsyAt: 25 / 30, gap: [6 / 30, 13 / 30] as [number, number], first: [6 / 30, 10.5 / 30] as [number, number] };
/** Drowsy or asleep, with no one to look at, it looks down at nothing (contract-gather §7). */
const SLEEPY: [number, number] = [0, -.25];
const NO_BITS: NonNullable<CreatureBody['bits']> = [];
/** What the line of characters has for an emote that needs something on the page: no perch to press (contract-bisque §9). */
const PAGE = { perch: false };
/** How much larger the one brought forward is drawn, and how much smaller the others are beside it. */
const FRONT = 1.5, BACK = .92;
/** A throw: how fast gravity is (px a second squared), how much of its speed it keeps off an edge of the screen, and the fastest it leaves a hand (px a second). */
const GRAVITY = 2600, BOUNCE = .55, THROW_MAX = 2600;
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const reduced = () => reducedMotion();

export interface LineupState { /** Its middle, px from the canvas's top-left. */ x: number; y: number; /** How tall it is drawn, px. */ h: number; mood: DriveMood; carried: boolean; heat: number; front: boolean; /** Where it is on the ladder, and the emote it is playing. */ rest: Rest; emote: string | null }
export type Lineup = ReturnType<typeof createLineup>;

/** Throws where WebGL is not to be had: the page then offers Cinder alone. */
export function createLineup(names: CreatureName[], on: { lost(): void }) {
  const M = window.Kiln.motion;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 200);
  camera.position.set(0, Math.sin(TILT) * 60, Math.cos(TILT) * 60); camera.lookAt(0, 0, 0);
  const hemi = new THREE.HemisphereLight(0xdfe3ee, 0x55514c, .8), key = new THREE.DirectionalLight(0xfff4e6, 2.1), rim = new THREE.DirectionalLight(0xc8d4ff, 2.4);
  key.position.set(-3, 5, 6); rim.position.set(4, 3, -5); scene.add(hemi, key, rim);
  // what the glaze and the glass reflect: a dim room with a soft window, a cool edge behind and a warm bounce from below (creature/stage.ts)
  const room = () => {
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 24, 24), new THREE.MeshBasicMaterial({ color: 0x0b0b0d, side: THREE.BackSide })));
    const panel = (w: number, h: number, col: string, k: number, pos: [number, number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
    panel(5, 3, '#ffffff', 3.2, [-6, 8, 3]); panel(3, 8, '#cfd6e6', 3, [8, 2, -3]); panel(6, 2, '#ff8a4c', 1.2, [0, -7, 3]);
    const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(s, .04).texture; pm.dispose(); return tex;
  };
  scene.environment = room();
  const SHADOW = disc([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
  const SOFT = disc([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  // one glow for each heat in the line (a character's own: its palette's colours), made when the first body that wears it is
  const GLOWS = new Map<Heat, THREE.CanvasTexture>();
  const glowOf = (heat: Heat) => { let t = GLOWS.get(heat); if (!t) GLOWS.set(heat, t = glowDisc(heat)); return t; };
  const flat = (tex: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; scene.add(m); return m; };

  const cast = names.map((name, i) => {
    const body = bodyOf(name)() as CreatureBody;   // (a named body is made at once: `BodyFactory` may also be a promise)
    const heat = body.heat ?? KILN_HEAT, glow = glowOf(heat);
    const h = body.size.height, k = h / 2.2, mid = h / 2 + GAP * h, fit = TALL / h;
    const holder = new THREE.Group(); body.object.position.y = mid; holder.add(body.object); scene.add(holder);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false }));
    halo.position.set(0, mid, -1.2 * k); halo.scale.setScalar(5 * k); halo.renderOrder = 2; holder.add(halo);   // under a frosted body (contract-gather H6)
    const sparkPos = new Float32Array(N_SPARK * 3), sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: heat.spark, size: 3, sizeAttenuation: false, transparent: true, depthWrite: false, toneMapped: false })); sparks.frustumCulled = false; holder.add(sparks);
    // a frosted body's sparks (contract-gather §3.5, as creature/stage.ts draws them): soft, added light, each fading in as it rises and out before it goes
    const softPos = new Float32Array(N_SPARK * 3), softCol = new Float32Array(N_SPARK * 4), softGeo = new THREE.BufferGeometry();
    softGeo.setAttribute('position', new THREE.BufferAttribute(softPos, 3)); softGeo.setAttribute('color', new THREE.BufferAttribute(softCol, 4));
    const softMat = new THREE.PointsMaterial({ map: SOFT, vertexColors: true, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    const soft = new THREE.Points(softGeo, softMat); soft.frustumCulled = false; soft.renderOrder = 7; soft.visible = false; holder.add(soft);
    const softC = new THREE.Color(mixHex(heat.glow[0], heat.spark, .3));
    const caustic = flat(SOFT); (caustic.material as THREE.MeshBasicMaterial).color.set(mixHex('#ffffff', heat.glass[1], .5)); caustic.visible = false;
    const inp: DriveInput = { mood: 'idle', look: null, dir: 1, speaking: false, env: 0, point: null, vx: 0, vy: 0, hover: false, pressed: false, carried: false, burst: 0 };
    return {
      name, body, heatOf: heat, h, k, mid, fit, holder, halo, sparks, sparkPos, sparkGeo, soft, softPos, softCol, softGeo, softMat, softC, caustic, inp, drv: createDriver(), shadow: flat(SHADOW), floor: flat(glow),
      /** Where it stands: px from the canvas's left, and the line it stands on, px from the canvas's top; how far it is from there, px (x right, y up); how large it is drawn. */
      slot: 0, line: 0, pos: M.point({ damping: .82, response: .5 }), size: M.spring({ value: 1, response: .32, damping: .8 }),
      hopAt: 0, away: false, spin: 0, burst: 0, heat: 0, mood: 'idle' as DriveMood,
      /** Left alone (emote.ts): its ladder (each one's clock .9 s longer than the one before, so they do not doze in step), its picker, where it is on it, and the emote playing. */
      lad: ladder(() => DOZE_MS + i * 900, CLOCK), pick: picker(body.emotes ?? []), rest: 'awake' as Rest, emote: null as EmoteNow | null, emoteDur: 0,
      /** What woke it last: a pointer moving near it, or a hand on it (`BodyFrame.woke`). */
      wokeBy: 'studio' as 'pointer' | 'studio',
      /** In the air after a throw, a drop or its entrance: its speed, px a second (y up). null: on its feet. */
      fly: null as { vx: number; vy: number } | null,
      /** Whom it is glancing at until when (seconds of this page). */
      glance: null as { at: CreatureName; until: number } | null, enterAt: -1,
      /** Its frosted backdrop and its bits' layer (creature/frost.ts), each made the first time its body has one. */
      frostEl: null as HTMLElement | null, bitsEl: null as HTMLElement | null,
    };
  });
  type One = (typeof cast)[number];
  const by = (name: CreatureName) => cast.find((c) => c.name === name);

  let W = 0, H = 0, top = 0, zoom = 60, light = false, lost = false, dead = false, time = 0, entered = false, wallAt = performance.now();
  let ptr: { x: number; y: number } | null = null, ptrAt = -1e9, front: CreatureName | null = null, hovered: CreatureName | null = null;
  let held: { c: One; dx: number; dy: number } | null = null;
  const tracker = M.tracker(80);

  const relight = () => {
    hemi.intensity = light ? 1.05 : .8; rim.intensity = light ? .9 : 2.4; scene.environmentIntensity = light ? 1.15 : .9;
    const add = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (const c of cast) {
      for (const m of [c.floor.material as THREE.Material, c.halo.material, c.caustic.material as THREE.Material, c.softMat]) { m.blending = add; m.needsUpdate = true; }
      c.body.setLight?.(light);
    }
  };
  relight();
  /** The middle of a character on the canvas, px. */
  const middle = (c: One) => ({ x: c.slot + c.pos.x.value, y: c.line - c.pos.y.value - c.mid * c.fit * c.size.value * zoom * Math.cos(TILT) });
  /**
   * A fixed element of a body's own beside the canvas, never in it: just under it (in the page before it: the frosted backdrop, which blurs what is behind
   * the canvas) or just over it (after it: the bits).
   */
  const layerBy = (over: boolean) => {
    const d = document.createElement('div');
    d.hidden = true; d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:var(--layer-cinder, 30)';
    if (!canvas.isConnected) document.body.append(d); else if (over) canvas.after(d); else canvas.before(d);
    return d;
  };
  /** The height of a character's line in the world: the first line is at 0, a lower one (a second row, on a narrow page) below it. */
  const base = (c: One) => -(c.line - top) / zoom / Math.cos(TILT);

  function step(dt: number) {
    time += dt;
    const rm = reduced(), now = performance.now(), wall = (now - wallAt) / 1000;   // the ladders run on the wall clock (a slow frame's `dt` is cut to .05 s)
    wallAt = now;
    for (const c of cast) {
      const at = middle(c), carried = held?.c === c;
      // who it looks at: the one in a hand, else the pointer, else nothing in particular
      if (c.glance && time > c.glance.until) c.glance = null;
      const other = c.glance && by(c.glance.at);
      const eye = held && !carried ? middle(held.c) : other ? middle(other) : ptr;
      c.inp.look = c.rest === 'drowsy' || c.rest === 'asleep' ? SLEEPY : eye ? [clamp((eye.x - at.x) / 280, -1, 1), clamp((at.y - eye.y) / 220, -1, 1)] : null;
      // left alone (the ladder): in a hand, or under the pointer on its place, someone is with it; a pointer moving near it is presence (`pointer`)
      if ((carried || hovered === c.name) && c.lad.wake()) c.wokeBy = 'studio';
      const free = !carried && !c.fly && c.enterAt < 0 && hovered !== c.name, lr = c.lad.step(wall, free, !!c.emote), own = !!c.body.emotes?.length;
      const woke = lr.rest === 'waking' && c.rest !== 'waking' ? c.wokeBy : null;
      c.rest = lr.rest;
      if (lr.emoteDue && !c.emote && !rm) {
        if (own) {   // its own emote, by the same picker as the live creature's
          const near = !!ptr && time - ptrAt < MOVING && Math.hypot(ptr.x - at.x, ptr.y - at.y) < NEAR, e = c.pick.next(lr.room, near, PAGE), def = e && c.body.emotes?.find((d) => d.id === e.id);
          if (e && def) { if (near && def.pointer) e.dir = ptr!.x >= at.x ? 1 : -1; c.emote = e; c.emoteDur = def.dur; }
        } else {   // a body with none does today's two fidgets: a small hop, or a look at one of the others
          const others = cast.filter((o) => o !== c);
          if (Math.random() < .45) c.drv.hop(1.3 + Math.random()); else c.glance = { at: others[Math.floor(Math.random() * others.length)].name, until: time + 1.3 };
        }
        c.lad.played(c.emote ? c.emoteDur : 0);
      }
      if (c.emote) { c.emote.t += dt * c.emote.speed; if (c.emote.t > c.emoteDur) c.emote = null; }
      c.mood = hovered === c.name && !carried ? 'listening' : c.rest === 'asleep' && !own ? 'asleep' : 'idle';   // (a body with its own sleep sleeps in its own way, from the frame's `rest`)
      c.inp.mood = c.mood;
      c.inp.hover = hovered === c.name; c.inp.carried = carried;
      c.burst = Math.max(0, c.burst - dt * 1.4); c.inp.burst = c.burst;
      // where it is: in the hand; in the air (thrown, dropped, or coming in), off the edges of the screen and down to its line; or on its way back to its place with small hops
      if (c.enterAt >= 0 && time >= c.enterAt) { c.enterAt = -1; c.fly = { vx: 0, vy: -200 }; }
      if (c.fly && !carried) {
        const f = c.fly, half = 40;
        f.vy -= GRAVITY * dt;
        let nx = c.slot + c.pos.x.value + f.vx * dt, ny = c.pos.y.value + f.vy * dt;
        if (nx < half) { nx = half; f.vx = Math.abs(f.vx) * BOUNCE; } else if (nx > W - half) { nx = W - half; f.vx = -Math.abs(f.vx) * BOUNCE; }
        const roof = c.line - 60;   // (the top of the window, from its line)
        if (ny > roof) { ny = roof; f.vy = -Math.abs(f.vy) * BOUNCE; }
        if (ny <= 0) {   // it lands as hard as it came, and goes home from where it landed
          c.drv.land(clamp(-f.vy, 200, 1900)); c.fly = null;
          c.pos.set(nx - c.slot, 0); c.pos.x.velocity = f.vx * .35; c.pos.x.to(0, { damping: .86, response: .7 }); c.hopAt = time + .32;
        } else c.pos.set(nx - c.slot, ny);
        c.inp.vx = f.vx * .5; c.inp.vy = -f.vy * .5;
      } else if (c.enterAt < 0) {
        const moving = c.pos.step(dt);
        const [vx, vy] = c.pos.velocity();
        c.inp.vx = carried ? vx : vx * .6; c.inp.vy = carried ? -vy : 0;
        if (!carried) {
          if (Math.abs(c.pos.x.value) > 26 && Math.abs(c.pos.y.value) < 6 && time > c.hopAt) { c.drv.hop(2.4); c.hopAt = time + .34; c.away = true; }
          if (c.away && !moving) { c.away = false; c.drv.land(260); }
        }
      }
      const big = carried ? Math.max(1, c.size.value) : front === c.name ? FRONT : front ? BACK : 1;
      if (rm) c.size.set(big); else { c.size.to(big); c.size.step(dt); }   // (reduced motion: it is that size at once)
      const s = c.fit * c.size.value;
      c.holder.scale.setScalar(s);
      const y0 = base(c);
      c.holder.position.set((c.slot + c.pos.x.value - W / 2) / zoom, y0 + c.pos.y.value / zoom / Math.cos(TILT), carried ? 2.4 : front === c.name ? .8 : 0);

      const f = c.drv.step(dt, time, c.inp, c.body.size, c.body.drive);
      f.rest = c.rest; f.restT = lr.restT; f.emote = c.emote; f.woke = woke;
      if (c.spin > 0) {   // a proud turn, all the way round, slowing as it comes back to face the person
        c.spin = Math.max(0, c.spin - dt / 1.5);
        const u = 1 - c.spin; f.turn += (rm ? 0 : TAU * (1 - (1 - u) * (1 - u) * (1 - u)));
      }
      c.body.draw(f);
      const fr = c.body.frost, bits = c.body.bits;
      if (fr || bits || c.bitsEl) {   // (the bits every draw once it has had some: none clears what was there)
        const at = middle(c);
        if (fr) placeFrost(c.frostEl ??= layerBy(false), fr, zoom * s, at.x, at.y);
        if (bits && !c.bitsEl) { c.bitsEl = layerBy(true); tintBits(c.bitsEl, c.heatOf); }   // its spark keeps its own colours whatever room it is in
        if (c.bitsEl) placeBits(c.bitsEl, bits ?? NO_BITS, zoom * s, at.x, at.y);
      }
      if (!fr && c.frostEl) c.frostEl.hidden = true;
      // its own lights (lights) have no perch here (§11.6): they light the floor glow under it, as brightly as their pools would be (a light's height is
      // page px, as on the product's body at size 1, however large it is drawn here). What it knocks (knock) has nothing to hit here, and is let be.
      const ls = c.body.lights;
      let lit = 0;
      if (ls) for (const l of ls) lit += peak(l.power, l.at[2] * BODY_PX / c.h);
      // what is around it, from the frame it drew (a frosted body's ways add heat, a lift, a glow); a frosted body's are creature/stage.ts's retune (map H21):
      // a lighter shadow, the caustic, its reflection in the floor glow, soft sparks, and all of them with its step aside (`frost.x`)
      const d = c.body.drawn ?? f, heat = c.heat = d.heat, air = (d.lift + c.mid) / c.k + c.pos.y.value / zoom / s / c.k, fx = fr ? fr.x : 0, refl = fr ? d.glow : 0;
      const gx = c.holder.position.x + fx * s, gz = c.holder.position.z;
      c.shadow.position.set(gx, y0, gz); c.shadow.scale.setScalar(Math.max(.4, 2.9 - air * .45) * c.k * s);
      (c.shadow.material as THREE.MeshBasicMaterial).opacity = (light ? .2 : .6) * clamp(1.5 - air * .45, .12, 1) * (fr ? .8 : 1);
      c.caustic.visible = !!fr;
      if (fr) {
        c.caustic.position.set(gx + CAUSTIC_X * s, y0 + .004, gz); c.caustic.scale.set(1.1 * fr.sx * s, CAUSTIC_D * s, 1);
        (c.caustic.material as THREE.MeshBasicMaterial).opacity = .2 * clamp(1.5 - air * .45, .3, 1) * (1 - .5 * heat);
      }
      c.floor.position.set(gx, y0 + .005, gz); c.floor.scale.setScalar((3.4 + heat) * c.k * s);
      (c.floor.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(heat * heat * (light ? .32 : .5) * clamp(1.6 - air * .4, 0, 1), refl * .5) + lit * .6 * (light ? .5 : 1));   // (a pool's face is .6 of its peak; on the light theme, half: §11.3)
      c.floor.visible = !fr || heat > .15 || refl > .02 || lit > .004;
      c.halo.position.x = fx; c.halo.material.opacity = heat * heat * (light ? .16 : .3);
      const hot = clamp((heat - .6) / .4, 0, 1), rising = hot > 0 && !rm;
      c.sparks.visible = rising && !fr; c.soft.visible = rising && !!fr; (c.sparks.material as THREE.PointsMaterial).opacity = hot;
      if (rising) {
        const pos = fr ? c.softPos : c.sparkPos, col = c.softCol, sc = c.softC;
        if (fr) c.softMat.size = .075 * 1.5 * zoom * s;   // px: 1.5 times its world size, as the prototype drew them (gather.js:362; creature/stage.ts)
        for (let i = 0; i < N_SPARK; i++) {
          const ph = (time * .55 + i / N_SPARK + hash(i) * .4) % 1;
          pos[i * 3] = fx + Math.sin(i * 12.9 + time * 1.3) * .4 * (.25 + ph) * c.k; pos[i * 3 + 1] = c.mid + c.h / 2 * .95 + d.lift + ph * 1.5 * c.k; pos[i * 3 + 2] = Math.cos(i * 7.1) * .3 * c.k;
          if (fr) { col[i * 4] = sc.r; col[i * 4 + 1] = sc.g; col[i * 4 + 2] = sc.b; col[i * 4 + 3] = hot * smooth(0, .15, ph) * (1 - smooth(.6, 1, ph)); }
        }
        if (fr) { c.softGeo.attributes.position.needsUpdate = true; c.softGeo.attributes.color.needsUpdate = true; } else c.sparkGeo.attributes.position.needsUpdate = true;
      }
    }
  }
  const stop = M.run((dt) => {
    if (dead) return false;
    if (lost || document.hidden || !W) return;
    step(dt);
    renderer.render(scene, camera);
  });
  const onLost = (e: Event) => { e.preventDefault(); lost = true; on.lost(); };
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    canvas,
    /** The canvas is `w` by `h` px; each character is `bodyPx` tall and stands with its middle `x` px from the left, on a line `y` px from the top (`slots[name]`). */
    layout(w: number, h: number, bodyPx: number, slots: Partial<Record<CreatureName, { x: number; y: number }>>) {
      for (const c of cast) { const s = slots[c.name]; if (s) { c.slot = s.x; c.line = s.y; } }
      W = w; H = h; top = Math.min(...cast.map((c) => c.line)); zoom = bodyPx / TALL;
      if (!entered) {   // the first time they are placed: they come down onto their lines one after another (not with reduced motion)
        entered = true;
        if (!reduced()) cast.forEach((c, i) => { c.pos.set(0, c.line + 160); c.enterAt = time + .15 + i * .16; });
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
      camera.left = -w / 2 / zoom; camera.right = w / 2 / zoom; camera.top = top / zoom; camera.bottom = -(h - top) / zoom; camera.updateProjectionMatrix();
    },
    /** Where the pointer is on the canvas, px; null when it has left the page. */
    pointer(at: { x: number; y: number } | null) {
      ptr = at;
      if (at) {   // a pointer move is presence: the one brought forward, and any it is near, wake and keep from dozing (§11.6)
        ptrAt = time;
        for (const c of cast) { const m = middle(c); if ((front === c.name || Math.hypot(at.x - m.x, at.y - m.y) < NEAR) && c.lad.pointer()) c.wokeBy = 'pointer'; }
      }
      if (held && at) {
        const c = held.c;
        // anywhere in the window: nothing holds it to its line while it is in a hand
        c.pos.set(clamp(at.x - held.dx, 24, W - 24) - c.slot, clamp(c.line - (at.y - held.dy), c.line - H + 24, c.line - 24));
        tracker.push(performance.now(), c.pos.x.value, c.pos.y.value);
      }
    },
    /** The pointer is on `name`'s place (null: on none). */
    hover(name: CreatureName | null) { hovered = name; },
    /** `name` is the one the page is showing (it stands forward). */
    front(name: CreatureName | null) { front = name; },
    /** A poke: each answers in its own way. */
    poke(name: CreatureName) {
      const c = by(name);
      if (!c || held?.c === c) return;
      if (c.lad.wake()) c.wokeBy = 'studio';
      for (const o of cast) if (o !== c && o.rest === 'awake') o.glance = { at: name, until: time + 1 };   // the others look round
      if (name === 'bisque') { c.spin = 1; c.drv.hop(1.6); if (reduced()) c.drv.flashHeat(); }   // a slow proud turn
      else if (name === 'flare') { c.drv.poke(1.25); c.burst = Math.max(c.burst, .7); if (reduced()) c.drv.flashHeat(); }   // it leaps and flares white-hot for a moment
      else { c.drv.poke(); if (reduced()) c.drv.flashHeat(); }   // a delighted hop and a glow
    },
    /** It was chosen: a moment of cheer, whoever it is. */
    cheer(name: CreatureName) { const c = by(name); if (c) { if (c.lad.wake()) c.wokeBy = 'studio'; c.drv.poke(1.4); c.burst = Math.max(c.burst, .9); } },
    /** Picked up at (x, y) on the canvas. */
    grab(name: CreatureName, x: number, y: number) {
      const c = by(name);
      if (!c) return;
      held = { c, dx: x - (c.slot + c.pos.x.value), dy: y - (c.line - c.pos.y.value) };
      tracker.reset(); c.drv.brace(); if (c.lad.wake()) c.wokeBy = 'studio'; c.fly = null; c.enterAt = -1;
    },
    /** Put down: it goes back to its place. */
    drop() {
      if (!held) return;
      const c = held.c; held = null;
      if (reduced()) { c.pos.set(0, 0); return; }
      const [vx, vy] = tracker.velocity(performance.now()), fast = Math.hypot(vx, vy), k = fast > THROW_MAX ? THROW_MAX / fast : 1;
      // above its line it is in the air with the speed the hand gave it; under its line it comes back up to it
      if (c.pos.y.value > 2) c.fly = { vx: vx * k, vy: vy * k };
      else { c.pos.x.to(0, { damping: .86, response: .7 }); c.pos.y.to(0, { damping: .9, response: .3 }); c.hopAt = time + .3; }
    },
    get carrying() { return held?.c.name ?? null; },
    setLight(isLight: boolean) { if (isLight !== light) { light = isLight; relight(); } },
    /** What `name` is doing, for the page and for a test. */
    state(name: CreatureName): LineupState | null {
      const c = by(name);
      if (!c) return null;
      const at = middle(c);
      return { x: at.x, y: at.y, h: c.h * c.fit * c.size.value * zoom, mood: c.mood, carried: held?.c === c, heat: c.heat, front: front === c.name, rest: c.rest, emote: c.emote?.id ?? null };
    },
    dispose() {
      dead = true; stop();
      canvas.removeEventListener('webglcontextlost', onLost);
      for (const c of cast) { c.frostEl?.remove(); c.bitsEl?.remove(); c.body.dispose(); c.sparkGeo.dispose(); (c.sparks.material as THREE.Material).dispose(); c.softGeo.dispose(); c.softMat.dispose(); c.halo.material.dispose(); for (const m of [c.shadow, c.floor, c.caustic]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
      SHADOW.dispose(); SOFT.dispose(); for (const t of GLOWS.values()) t.dispose(); scene.environment?.dispose();
      if (!lost) { renderer.dispose(); renderer.forceContextLoss(); }
      canvas.remove();
    },
  };
}
