/**
 * The crew (plan "a full-screen Build stage" §4): a character for every agent at work, standing on the page it works on, all on ONE clear
 * canvas over the Pages Studio's board (crew-layer.tsx sizes it to the board and tells it where each one stands). Built on the line of
 * characters (lineup.ts): the same bodies in the person's own character (body-of.ts), the same light and room, the same behaviour
 * (creature/drive.ts `createDriver`). What is its own: many at once, coming and going by id, each where the page says in the board's own px.
 *
 * One renderer for the whole crew, never one per agent: Chrome keeps about 16 WebGL contexts and drops the oldest, which could be the page's
 * own creature. What makes it cheap: the pixel ratio is at most 1.5; it draws about 30 frames a second while they only work, and every frame
 * only while one comes, goes or moves; nothing is drawn while the board is out of sight or the tab is hidden, nor a body that is off the board;
 * no frost blur under Gather's glass, no light thrown on what they stand on, no emotes, no dozing (they are at work). The first body's shaders
 * are compiled when the crew is made, and a body that goes is kept for the next one to wear.
 *
 * A member comes in (`setTargets` names a new id) dropping onto its place, or, named with `from` (the burst: one character becoming the crew),
 * flying out of there to its place when the page says it sets off (`off`: the page staggers a wave, nearest first, flight.ts `launches`), flaring as it
 * sets off: along the crew's one curve (flight.ts: its time on the square root of the distance, the travel easing out, the arc peaking early), growing
 * from a spark to its size, leaning and stretching into its fall, a soft trail fading behind it; it lands with a squash as strong as the speed it came
 * down at, a small settling hop and a ring of sparks at its feet, and the page is told (`landed`: its words come in, the page it stands on gives under
 * it). Moved to another place it hops there along the same curve; its work over (`leave`) it cheers and shrinks away (`done`), looks concerned and fades
 * (`failed`), or just fades (`gone`). Reduced motion: it fades in and out, holds still poses, and never drops, flies, hops, cheers or sparks.
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type CreatureName, type Heat } from '@/creature/body';
import { createDriver, type DriveInput, type DriveMood } from '@/creature/drive';
import { disc, glowDisc } from '@/creature/floating';
import { mixHex } from '@/creature/frost';
import { bodyOf } from './body-of';
import { SPARK, flightAt, flightPeak, flightTime, landingSpeed } from './flight';
import { reducedMotion } from '@/lib/reduced-motion';

/** How far a body hovers over its shadow, in body heights; how far the eye is above the line it looks along, in radians (lineup.ts, creature/stage.ts). */
const GAP = .2, TILT = .098, COS = Math.cos(TILT);
/** Every body is drawn as tall as a body of this height in world units (lineup.ts); a member `REF` px tall is drawn at scale 1. */
const TALL = 2.1, REF = 56;
const N_SPARK = 14;
/** A flight's trail (that many soft lights at where it was, each fading in `TRAIL_S` s), and the ring of sparks at its landing (that many, `DUST_S` s). */
const N_TRAIL = 10, TRAIL_S = .26, N_DUST = 12, DUST_S = .5;
/** A frosted body's caustic on the ground under it (lineup.ts, contract-gather §3.5): how deep it lies, and how far right of its middle. */
const CAUSTIC_D = .73, CAUSTIC_X = 9 / (120 / 2.1);
/** How far the camera is (world units): far enough that the glass sees the same view direction everywhere on the board. */
const FAR = 400;
/** A drop: gravity (px a second squared), from how high (body heights), and arrivals at once one after another this far apart (s). */
const GRAVITY = 2600, DROP = 2, STAGGER = .11;
/** Members that fly out of one place with no moment of their own to set off (`off`): this far apart (s). */
const FLY_STAGGER = .09;
/** The frames a second while every member only works; it draws every frame while one comes, goes or moves. */
const REST_HZ = 30;
/** How long a member that is done cheers, and one that failed looks concerned, before it goes; how long its going takes (s). */
const CHEER = .7, CONCERN = 1.1, AWAY = .4;
/** Bodies kept for the next member, so one that comes as another goes is not made again; bodies made in one frame, at most. */
const SPARE = 6, MAKE_PER_FRAME = 1;
/**
 * The pixel ratio, at most; and the canvas's pixels, at most (about 1920 × 1350): a very large board is drawn at a lower ratio (never under 1), since
 * every frame fills the whole clear canvas and the page composites all of it.
 */
const MAX_DPR = 1.5, MAX_PIXELS = 2.6e6;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const reduced = () => reducedMotion();

/** Where a member stands this frame, in the host's px: the middle of where it stands on its line (x, y), how tall it is drawn, its mood. */
export type CrewTarget = {
  id: string;
  x: number;
  y: number;
  size: number;
  mood: DriveMood;
  /** What it stands on (a page's key): another one is a move (it hops there); the same one moved (a scroll) is followed as it is. */
  place?: string;
  /** Which way it turns to its work: toward the middle of what it stands on (1: right). */
  dir?: 1 | -1;
  /** Not to be seen for now (its place is not on the board): it fades and comes back where it is then, without leaving the crew. */
  hidden?: boolean;
  /** Where it comes in from (host px), when it is new: it flies from there to its place along a high arc (the burst), instead of dropping onto it. */
  from?: { x: number; y: number };
  /** When it sets off from there (`performance.now()` ms): the page staggers a wave (crew-layer.tsx). */
  off?: number;
};
/** How a member goes: its work is done (it cheers, then shrinks away), it failed (it looks concerned, then fades), or it is just gone. */
export type CrewExit = 'done' | 'failed' | 'gone';
/** Where a member is drawn, in the host's px: where it stands now (x, y: off its line while in the air), the top of its head, how much of it shows. */
export type CrewPlace = { x: number; y: number; top: number; alpha: number; leaving: CrewExit | null; drawn: boolean };
export type CrewState = CrewPlace & { phase: 'waiting' | 'arriving' | 'standing' | 'moving' | 'leaving'; mood: DriveMood; size: number; place: string | undefined };

export type CrewOptions = {
  /** The person's character (`readCharacter()`, one drawn in 3D): every member wears it. */
  character: CreatureName;
  /** The drawing was lost (the WebGL context): the page draws its crew another way from now on. */
  lost(): void;
  /** At the start of each frame, before it is drawn: the page gives the frame's targets now (`setTargets`), so they are never a frame late. */
  frame?(): void;
  /** After each frame drawn: where each member is, for what the page puts beside it (its label). */
  drawn?(placed: ReadonlyMap<string, CrewPlace>): void;
  /** A member is in its place: landed from its flight or its hop, its drop over, or come in where it is not seen fly (reduced motion, out of sight). */
  landed?(id: string, place: string | undefined): void;
};

/** A body and what is drawn around it: its glow, its sparks, its shadow and the light on the ground under it (lineup.ts draws the same). */
type Parts = ReturnType<typeof makeParts>;
type Member = {
  id: string;
  parts: Parts | null;
  inp: DriveInput;
  drv: ReturnType<typeof createDriver>;
  /** Where its place is (host px), and where it stands now; how high it is in the air (px) and how fast it rises (px/s). */
  tx: number; ty: number; x: number; y: number; air: number; vy: number;
  place: string | undefined;
  /** On its way (`t` of `dur` s, from where, how high it goes; `grow`: a flight, growing from a spark); under reduced motion it fades out there and in here (`swap`). */
  hop: { t: number; dur: number; fx: number; fy: number; peak: number; grow: boolean } | null;
  swap: boolean;
  /** It is coming to a place: the page is told once it is there (`landed`). */
  coming: boolean;
  /** Since its landing (s; -1: none): its ring of sparks. Where it was while it flew (world units, and when: the crew's clock), for its trail. */
  dust: number;
  trail: { x: number; y: number; z: number; t: number }[];
  /** How tall it is drawn (px) and how tall it should be; how much of it shows and how much should. */
  size: KilnSpring; want: number; alpha: number; fadeTo: number;
  mood: DriveMood; dir: 1 | -1; hidden: boolean; burst: number;
  /** When it comes in (s of the crew's clock; -1: it is in), and not before when it sets off (`performance.now()` ms), where it flies in from (the burst); its going, how and for how long. */
  enterAt: number;
  offAt: number;
  from: { x: number; y: number } | null;
  exit: { how: CrewExit; t: number } | null;
  /** It was drawn last frame (on the board): only those set the pace. */
  drawn: boolean;
};

/**
 * The materials of a body, faded together: the plain ones by their opacity (a body may set one itself every frame: what it set is kept), the
 * glass (Gather's, a ShaderMaterial) by a number its shader is given, so a body can come and go as a fade.
 */
function fader(obj: THREE.Object3D) {
  const fade = { value: 1 };
  const plain: { m: THREE.Material; base: number; wrote: number; transparent: boolean }[] = [];
  obj.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      const sm = m as THREE.ShaderMaterial;
      if (sm.isShaderMaterial) {
        if (sm.uniforms.uCrewFade) continue;
        sm.uniforms.uCrewFade = fade;
        sm.fragmentShader = `uniform float uCrewFade;\n${sm.fragmentShader.replace(/\}\s*$/, '  gl_FragColor *= uCrewFade;\n}')}`;   // premultiplied: all four
        sm.needsUpdate = true;
      } else if (!plain.some((p) => p.m === m)) plain.push({ m, base: m.opacity, wrote: m.opacity, transparent: m.transparent });
    }
  });
  let was = 1;
  return (a: number) => {
    fade.value = a;
    const flip = (a < 1) !== (was < 1);
    if (a === 1 && was === 1) return;
    for (const p of plain) {
      if (p.m.opacity !== p.wrote) p.base = p.m.opacity;   // the body set it this frame
      p.m.opacity = p.wrote = p.base * a;
      if (flip) { p.m.transparent = a < 1 || p.transparent; p.m.needsUpdate = true; }
    }
    was = a;
  };
}

function makeParts(name: CreatureName, scene: THREE.Scene, tex: { shadow: THREE.Texture; soft: THREE.Texture; glowOf(h: Heat): THREE.Texture }) {
  const body = bodyOf(name)() as CreatureBody;   // (a named body is made at once: `BodyFactory` may also be a promise)
  const heat = body.heat ?? KILN_HEAT, glow = tex.glowOf(heat);
  const h = body.size.height, k = h / 2.2, mid = h / 2 + GAP * h, fit = TALL / h;
  const root = new THREE.Group(), holder = new THREE.Group();
  body.object.position.y = mid; holder.add(body.object); root.add(holder);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false }));
  halo.position.set(0, mid, -1.2 * k); halo.scale.setScalar(5 * k); halo.renderOrder = 2; holder.add(halo);
  const sparkPos = new Float32Array(N_SPARK * 3), sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: heat.spark, size: 3, sizeAttenuation: false, transparent: true, depthWrite: false, toneMapped: false })); sparks.frustumCulled = false; holder.add(sparks);
  const softPos = new Float32Array(N_SPARK * 3), softCol = new Float32Array(N_SPARK * 4), softGeo = new THREE.BufferGeometry();
  softGeo.setAttribute('position', new THREE.BufferAttribute(softPos, 3)); softGeo.setAttribute('color', new THREE.BufferAttribute(softCol, 4));
  const softMat = new THREE.PointsMaterial({ map: tex.soft, vertexColors: true, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const soft = new THREE.Points(softGeo, softMat); soft.frustumCulled = false; soft.renderOrder = 7; soft.visible = false; holder.add(soft);
  const softC = new THREE.Color(mixHex(heat.glow[0], heat.spark, .3));
  const flat = (t: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; root.add(m); return m; };
  const shadow = flat(tex.shadow), floor = flat(glow), caustic = flat(tex.soft);
  (caustic.material as THREE.MeshBasicMaterial).color.set(mixHex('#ffffff', heat.glass[1], .5)); caustic.visible = false;
  // its flight's soft trail and its landing's ring of sparks: soft lights in its heat's colours, in the world (not on its body: they stay where it was)
  const points = (n: number, depthTest: boolean) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const mat = new THREE.PointsMaterial({ map: tex.soft, vertexColors: true, sizeAttenuation: false, transparent: true, depthTest, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; root.add(pts);
    return { pts, pos, col, geo, mat };
  };
  const trail = points(N_TRAIL, true), dust = points(N_DUST, true);
  dust.pts.renderOrder = 6;
  const trailC = new THREE.Color(mixHex(heat.glow[0], heat.spark, .55)), dustC = new THREE.Color(mixHex(heat.spark, '#ffffff', .35));
  const fade = fader(body.object);
  scene.add(root);
  return {
    body, heat, h, k, mid, fit, root, holder, halo, sparks, sparkPos, sparkGeo, soft, softPos, softCol, softGeo, softMat, softC, shadow, floor, caustic, fade, trail, dust, trailC, dustC,
    /** The materials of what is drawn around it whose blending follows the theme. */
    lit: [floor.material as THREE.Material, halo.material, caustic.material as THREE.Material, softMat, trail.mat, dust.mat],
    dispose() {
      scene.remove(root);
      body.dispose(); sparkGeo.dispose(); (sparks.material as THREE.Material).dispose(); softGeo.dispose(); softMat.dispose(); halo.material.dispose();
      for (const m of [shadow, floor, caustic]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      for (const x of [trail, dust]) { x.geo.dispose(); x.mat.dispose(); }
    },
  };
}

/** Throws where WebGL is not to be had: the page then draws Kiln's Cinder for each member. `host` is positioned; the canvas fills it. */
export function createCrew(host: HTMLElement, o: CrewOptions) {
  const M = window.Kiln.motion;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;display:block';
  // (smoothed edges cost by the canvas's pixels: `MAX_PIXELS` keeps a large board's frames whole)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, FAR * 2.5);
  // the light and the room the glaze and the glass reflect, as lineup.ts (and creature/stage.ts) set them up
  const hemi = new THREE.HemisphereLight(0xdfe3ee, 0x55514c, .8), key = new THREE.DirectionalLight(0xfff4e6, 2.1), rim = new THREE.DirectionalLight(0xc8d4ff, 2.4);
  key.position.set(-3, 5, 6); rim.position.set(4, 3, -5); scene.add(hemi, key, rim);
  const room = () => {
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 24, 24), new THREE.MeshBasicMaterial({ color: 0x0b0b0d, side: THREE.BackSide })));
    const panel = (w: number, h: number, col: string, k: number, pos: [number, number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
    panel(5, 3, '#ffffff', 3.2, [-6, 8, 3]); panel(3, 8, '#cfd6e6', 3, [8, 2, -3]); panel(6, 2, '#ff8a4c', 1.2, [0, -7, 3]);
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(s, .04).texture; pm.dispose();
    s.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    return env;
  };
  scene.environment = room();
  const SHADOW = disc([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
  const SOFT = disc([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  const GLOWS = new Map<Heat, THREE.CanvasTexture>();
  const tex = { shadow: SHADOW, soft: SOFT, glowOf: (heat: Heat) => { let t = GLOWS.get(heat); if (!t) GLOWS.set(heat, t = glowDisc(heat)); return t; } };

  const members = new Map<string, Member>();
  const spare: Parts[] = [];
  const placed = new Map<string, CrewPlace>();
  const zoom = REF / TALL;   // px a world unit
  let W = 0, H = 0, light = false, lost = false, dead = false, seen = true, time = 0, lastEnter = -1e9, made = 0;
  let raf = 0, ticking = false, last = 0, acc = 0, blank = true, frames = 0, rendered = 0, cost = 0;

  const relight = (p?: Parts) => {
    if (!p) { hemi.intensity = light ? 1.05 : .8; rim.intensity = light ? .9 : 2.4; scene.environmentIntensity = light ? 1.15 : .9; }
    const add = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (const x of p ? [p] : [...[...members.values()].map((m) => m.parts), ...spare]) {
      if (!x) continue;
      for (const m of x.lit) { m.blending = add; m.needsUpdate = true; }
      x.body.setLight?.(light);
    }
  };
  const take = (): Parts => { const p = spare.pop(); if (p) { p.root.visible = true; return p; } const n = makeParts(o.character, scene, tex); relight(n); return n; };
  const putAway = (p: Parts) => { if (spare.length < SPARE && !lost) { p.root.visible = false; spare.push(p); } else p.dispose(); };

  // the first body's shaders, compiled now (out of sight), as it is drawn and as it is drawn fading (a fade makes a body's plain materials
  // see-through: other programs): the first to come in, or go, does not hold the board up for a frame. It is then the first spare
  try {
    const first = makeParts(o.character, scene, tex); relight(first);
    first.root.position.x = -1e5;
    first.fade(.5);
    void renderer.compileAsync(scene, camera)
      .then(() => { if (dead) return; first.fade(1); return renderer.compileAsync(scene, camera); })
      .catch(() => {})
      .finally(() => { first.fade(1); first.root.position.x = 0; if (dead) first.dispose(); else { relight(first); first.root.visible = false; spare.push(first); } });   // (in the theme of now)
  } catch { /* its shaders are compiled when the first comes in */ }

  const size = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR, Math.max(1, Math.sqrt(MAX_PIXELS / Math.max(1, W * H)))));
    renderer.setSize(Math.max(1, W), Math.max(1, H), false);
    // the camera on the middle of the board, so no body is far off its axis: x is px / zoom from the left, y on the ground is -px / (zoom · cos tilt)
    const cx = W / 2 / zoom, cy = -H / 2 / zoom / COS;
    camera.left = -W / 2 / zoom; camera.right = W / 2 / zoom; camera.top = H / 2 / zoom; camera.bottom = -H / 2 / zoom;
    camera.position.set(cx, cy + Math.sin(TILT) * FAR, Math.cos(TILT) * FAR); camera.lookAt(cx, cy, 0); camera.updateProjectionMatrix();
    wake();
  };

  // (not while a frame is running: it schedules the next itself)
  const wake = () => { if (!raf && !ticking && !dead && !lost) { last = 0; raf = requestAnimationFrame(frame); } };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; wake(); });
  io.observe(host);
  const onVis = () => wake();
  document.addEventListener('visibilitychange', onVis);
  const onLost = (e: Event) => { e.preventDefault(); lost = true; o.lost(); };
  canvas.addEventListener('webglcontextlost', onLost);
  host.append(canvas);
  size();

  /** A member starts its going: a cheer, a concerned look, or none. */
  const leave = (id: string, how: CrewExit = 'done') => {
    const m = members.get(id);
    if (!m || m.exit) return;
    m.exit = { how, t: 0 };
    if (m.enterAt >= 0) { members.delete(id); if (m.parts) putAway(m.parts); return; }   // it never came in
    const rm = reduced();
    if (how === 'done') { if (rm) m.drv.flashHeat(); else { m.drv.poke(1.15); m.burst = .9; } }
    else if (how === 'failed' && !rm) m.drv.startle(.45);
    wake();
  };

  function setTargets(list: readonly CrewTarget[]) {
    const now = new Set<string>();
    for (const t of list) {
      now.add(t.id);
      let m = members.get(t.id);
      if (!m) {
        // (one that flies sets off when the page says, else one after another; one that drops comes one after another)
        const flies = !!t.from && t.off !== undefined;
        const at = flies ? time : Math.max(time, lastEnter + (t.from ? FLY_STAGGER : STAGGER));
        if (!flies) lastEnter = at;
        m = {
          id: t.id, parts: null, drv: createDriver(),
          inp: { mood: t.mood, look: null, dir: t.dir ?? 1, speaking: false, env: 0, point: null, vx: 0, vy: 0, hover: false, pressed: false, carried: false, burst: 0 },
          tx: t.x, ty: t.y, x: t.x, y: t.y, air: 0, vy: 0, place: t.place, hop: null, swap: false, coming: true, dust: -1, trail: [],
          size: M.spring({ value: t.size, response: .32, damping: .8 }), want: t.size, alpha: 0, fadeTo: t.hidden ? 0 : 1,
          mood: t.mood, dir: t.dir ?? 1, hidden: !!t.hidden, burst: 0, enterAt: at, offAt: flies ? t.off! : 0, from: t.from ?? null, exit: null, drawn: false,
        };
        members.set(t.id, m);
      } else if (m.exit) {   // back before it was gone: it stays
        m.exit = null; m.fadeTo = m.hidden ? 0 : 1;
      }
      // another place: it goes there (a hop along the crew's curve, or under reduced motion a fade out and in); hidden, or not in yet, it is simply there
      if (t.place !== m.place && m.enterAt < 0) {
        if (!m.hidden && !t.hidden && m.alpha > .05) {
          m.coming = true;
          if (reduced()) m.swap = true;
          else {
            const d = Math.hypot(t.x - m.x, t.y - (m.y - m.air)), room = Math.min(m.y - m.air, t.y) - m.want * 1.35 - 6;
            m.hop = { t: 0, dur: flightTime(d, true), fx: m.x, fy: m.y, peak: flightPeak(d, room, true) + m.air, grow: false };
            m.air = 0; m.vy = 0; m.drv.hop(2.4);
          }
        } else if (!m.hop) { m.coming = false; o.landed?.(m.id, t.place); }
      }
      if (m.hidden && !t.hidden) { m.x = t.x; m.y = t.y; m.hop = null; }   // back on the board: where its place is now
      m.place = t.place; m.tx = t.x; m.ty = t.y; m.want = t.size; m.mood = t.mood; m.dir = t.dir ?? 1; m.hidden = !!t.hidden;
      if (!m.exit && !m.swap) m.fadeTo = m.hidden ? 0 : 1;
    }
    for (const [id, m] of members) if (!now.has(id) && !m.exit) leave(id);
    if (members.size) wake();
  }

  /**
   * What makes this frame one to draw now rather than at the resting pace: one on the board coming, going or moving, or its place moving (a scroll).
   * Null: nothing (one off the board, or not in yet, keeps to the resting pace: it is not seen).
   */
  let busy: string | null = null;
  const moving = (): string | null => {
    for (const m of members.values()) {
      if (!m.drawn) continue;
      const why = m.exit ? 'leaving' : m.hop || m.swap ? 'moving' : m.air > 0 || m.vy !== 0 ? 'arriving' : m.dust >= 0 || m.trail.length ? 'landing' : Math.abs(m.alpha - m.fadeTo) > .002 ? 'fading'
        : !m.size.settled(.2) ? 'sizing' : m.drv.live ? 'settling' : Math.abs(m.tx - m.x) > .25 || Math.abs(m.ty - m.y) > .25 ? 'following' : null;
      if (why) return why;
    }
    return null;
  };

  /** It is in its place: the page is told (once for each place it comes to). */
  const arrived = (m: Member) => { if (!m.coming) return; m.coming = false; o.landed?.(m.id, m.place); };

  /** One member's place, air, fade, size and going, one step on. False: it is gone. */
  function advance(m: Member, dt: number, rm: boolean): boolean {
    if (m.enterAt >= 0) {
      if (time < m.enterAt || (m.offAt && performance.now() < m.offAt)) return true;
      if (!m.parts) { if (made >= MAKE_PER_FRAME) return true; made++; m.parts = take(); }
      m.enterAt = -1; m.x = m.tx; m.y = m.ty;
      const f = m.from;
      m.from = null;
      if (f && !rm && !m.hidden) {
        // the burst: out of the one it came from, along the crew's curve to its place, flaring as it sets off (a spark at first, growing as it flies)
        const d = Math.hypot(m.tx - f.x, m.ty - f.y);
        m.x = f.x; m.y = f.y;
        // (its arc stays on the canvas: never higher than the room over where it sets off and where it lands)
        const room = Math.min(f.y, m.ty) - m.want * 1.35 - 6;
        m.hop = { t: 0, dur: flightTime(d), fx: f.x, fy: f.y, peak: flightPeak(d, room), grow: true };
        m.size.set(m.want * SPARK); m.alpha = .5; m.burst = .9; m.drv.poke(.6); m.trail.length = 0;
      } else if (!rm && !m.hidden) { m.air = DROP * m.want; m.vy = -160; }
      else arrived(m);   // (reduced motion, or out of sight: it is simply there)
    }
    if (m.hop) {
      const hp = m.hop;
      hp.t += dt;
      const u = Math.min(1, hp.t / hp.dur), F = flightAt(u, hp.peak, hp.grow);
      m.x = hp.fx + (m.tx - hp.fx) * F.k; m.y = hp.fy + (m.ty - hp.fy) * F.k; m.air = F.air;
      // its speed on the screen, for its body to lean and stretch into its flight (the driver's is down the screen, at half: a body leans, it doesn't tip)
      m.inp.vx = (m.tx - hp.fx) * F.dk / hp.dur * .5;
      m.inp.vy = ((m.ty - hp.fy) * F.dk - F.dAir) / hp.dur * .5;
      if (hp.grow) m.size.set(m.want * F.grow);
      if (u >= 1) {
        // it lands: a squash as strong as the speed it came down at, a small settling hop, a ring of sparks at its feet
        const v = landingSpeed(hp.peak, hp.dur);
        m.hop = null; m.air = 0; m.inp.vx = 0; m.inp.vy = 0;
        m.drv.land(v);
        if (!rm) { m.vy = clamp(50 + v * .1, 60, 150); m.air = .001; m.dust = 0; }
        arrived(m);
      }
    } else if (m.swap) {   // reduced motion: out where it was, in where it goes
      m.fadeTo = 0;
      if (m.alpha <= .01) { m.swap = false; m.x = m.tx; m.y = m.ty; m.fadeTo = m.exit || m.hidden ? 0 : 1; arrived(m); }
    } else {
      m.x = m.tx; m.y = m.ty;   // its place moved (a scroll, the board laid out again): it moves with it
      if (m.air > 0 || m.vy !== 0) {
        m.vy -= GRAVITY * dt; m.air += m.vy * dt; m.inp.vy = -m.vy * .5;   // (the driver's is down the screen)
        if (m.air <= 0) { m.drv.land(clamp(-m.vy, 200, 1900)); m.air = 0; m.vy = 0; m.inp.vy = 0; arrived(m); }
      }
    }
    if (m.dust >= 0 && (m.dust += dt) > DUST_S) m.dust = -1;
    if (m.exit) {
      const x = m.exit, wait = x.how === 'done' ? (rm ? .35 : CHEER) : x.how === 'failed' ? CONCERN : 0;
      x.t += dt;
      if (x.t > wait) m.fadeTo = 0;
      if (x.t > wait + AWAY + .06 && m.alpha <= .01) return false;
    }
    // fading: in quickly as it drops, else at the pace of its going
    const rate = m.fadeTo > m.alpha ? (rm ? 5 : 8) : 1 / AWAY;
    m.alpha = m.fadeTo > m.alpha ? Math.min(m.fadeTo, m.alpha + rate * dt) : Math.max(m.fadeTo, m.alpha - rate * dt);
    const shrink = !!m.exit && m.fadeTo === 0 && !rm;
    if (rm) m.size.set(m.want); else { m.size.to(shrink ? m.want * .3 : m.want, shrink ? { response: AWAY * .9, damping: 1 } : undefined); m.size.step(dt); }
    return true;
  }

  function step(dt: number) {
    time += dt; made = 0;
    const rm = reduced();
    placed.clear();
    for (const m of [...members.values()]) {
      if (!advance(m, dt, rm)) { members.delete(m.id); if (m.parts) putAway(m.parts); continue; }
      const p = m.parts;
      const px = m.size.value, gone = m.enterAt >= 0 || !p;
      // off the board, or not to be seen: not drawn (its place is still followed)
      const on = !gone && m.alpha > .004 && m.x > -px && m.x < W + px && m.y - m.air - px * 1.4 < H && m.y > -px * .2;
      // (one fading in counts as drawn from its first frame, so its fade-in sets the pace)
      m.drawn = on || (!gone && m.fadeTo > 0 && m.alpha < .004 && m.x > -px && m.x < W + px && m.y - px * 1.4 < H && m.y > -px * .2);
      if (p) p.root.visible = on;
      const top = m.y - m.air - px * (1 + GAP);
      placed.set(m.id, { x: m.x, y: m.y - m.air, top, alpha: gone ? 0 : m.alpha, leaving: m.exit?.how ?? null, drawn: on });
      if (!on || !p) continue;

      const s = p.fit * px / REF;
      m.inp.mood = m.exit?.how === 'failed' ? 'help' : m.mood;
      m.inp.dir = m.dir;
      m.inp.look = m.inp.mood === 'working' ? [.3 * m.dir, -.5] : null;   // down at its work, on the side it turned to
      m.burst = Math.max(0, m.burst - dt * 1.4); m.inp.burst = m.burst;
      const f = m.drv.step(dt, time, m.inp, p.body.size, p.body.drive);
      f.rest = 'awake'; f.restT = 0; f.emote = null; f.woke = null;   // at work: never drowsy, no emotes
      p.body.draw(f);
      p.fade(m.alpha);

      const X = m.x / zoom, y0 = -m.y / zoom / COS, z = m.y / 2000;
      p.holder.scale.setScalar(s);
      p.holder.position.set(X, y0 + m.air / zoom / COS, z);
      // what is around it, from the frame it drew, as lineup.ts draws it (a frosted body's lighter shadow, its caustic and soft sparks), less
      // the light its own lights would throw on what it stands on
      const fr = p.body.frost, d = p.body.drawn ?? f, heat = d.heat, a = m.alpha;
      const air = (d.lift + p.mid) / p.k + m.air / zoom / s / p.k, fx = fr ? fr.x : 0, refl = fr ? d.glow : 0;
      const gx = X + fx * s;
      p.shadow.position.set(gx, y0, z); p.shadow.scale.setScalar(Math.max(.4, 2.9 - air * .45) * p.k * s);
      (p.shadow.material as THREE.MeshBasicMaterial).opacity = (light ? .2 : .6) * clamp(1.5 - air * .45, .12, 1) * (fr ? .8 : 1) * a;
      p.caustic.visible = !!fr;
      if (fr) {
        p.caustic.position.set(gx + CAUSTIC_X * s, y0 + .004, z); p.caustic.scale.set(1.1 * fr.sx * s, CAUSTIC_D * s, 1);
        (p.caustic.material as THREE.MeshBasicMaterial).opacity = .2 * clamp(1.5 - air * .45, .3, 1) * (1 - .5 * heat) * a;
      }
      p.floor.position.set(gx, y0 + .005, z); p.floor.scale.setScalar((3.4 + heat) * p.k * s);
      (p.floor.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(heat * heat * (light ? .32 : .5) * clamp(1.6 - air * .4, 0, 1), refl * .5)) * a;
      p.floor.visible = !fr || heat > .15 || refl > .02;
      p.halo.position.x = fx; p.halo.material.opacity = heat * heat * (light ? .16 : .3) * a;
      const hot = clamp((heat - .6) / .4, 0, 1), rising = hot > 0 && !rm;
      p.sparks.visible = rising && !fr; p.soft.visible = rising && !!fr; (p.sparks.material as THREE.PointsMaterial).opacity = hot * a;
      if (rising) {
        const pos = fr ? p.softPos : p.sparkPos, col = p.softCol, sc = p.softC;
        if (fr) p.softMat.size = .075 * 1.5 * zoom * s;
        for (let i = 0; i < N_SPARK; i++) {
          const ph = (time * .55 + i / N_SPARK + hash(i) * .4) % 1;
          pos[i * 3] = fx + Math.sin(i * 12.9 + time * 1.3) * .4 * (.25 + ph) * p.k; pos[i * 3 + 1] = p.mid + p.h / 2 * .95 + d.lift + ph * 1.5 * p.k; pos[i * 3 + 2] = Math.cos(i * 7.1) * .3 * p.k;
          if (fr) { col[i * 4] = sc.r; col[i * 4 + 1] = sc.g; col[i * 4 + 2] = sc.b; col[i * 4 + 3] = hot * smooth(0, .15, ph) * (1 - smooth(.6, 1, ph)) * a; }
        }
        if (fr) { p.softGeo.attributes.position.needsUpdate = true; p.softGeo.attributes.color.needsUpdate = true; } else p.sparkGeo.attributes.position.needsUpdate = true;
      }

      // its flight's trail: soft lights where it was (behind it), each fading as it ages; none under reduced motion
      const tr = p.trail, ws = m.trail;
      if (m.hop && !rm && (!ws.length || time - ws[ws.length - 1].t >= .022)) ws.push({ x: X, y: y0 + m.air / zoom / COS + p.mid * s, z: z - .5, t: time });
      while (ws.length && (time - ws[0].t > TRAIL_S || ws.length > N_TRAIL)) ws.shift();
      tr.pts.visible = ws.length > 1;
      if (tr.pts.visible) {
        tr.mat.size = px * (light ? .3 : .42);
        const c = p.trailC;
        for (let i = 0; i < N_TRAIL; i++) {
          const q = ws[i], o4 = i * 4, o3 = i * 3;
          if (!q) { tr.col[o4 + 3] = 0; continue; }
          const age = clamp((time - q.t) / TRAIL_S, 0, 1);
          tr.pos[o3] = q.x; tr.pos[o3 + 1] = q.y; tr.pos[o3 + 2] = q.z;
          tr.col[o4] = c.r; tr.col[o4 + 1] = c.g; tr.col[o4 + 2] = c.b; tr.col[o4 + 3] = (1 - age) * (1 - age) * (light ? .22 : .42) * a;
        }
        tr.geo.attributes.position.needsUpdate = true; tr.geo.attributes.color.needsUpdate = true;
      }
      // its landing's ring of sparks: opening out round its feet on the ground and fading (the half behind it, behind it)
      const du = p.dust;
      du.pts.visible = m.dust >= 0 && !rm;
      if (du.pts.visible) {
        const u = m.dust / DUST_S, r = (.45 + 1.15 * (1 - (1 - u) ** 3)) * px, c = p.dustC;
        du.mat.size = Math.max(2.5, px * .11 * (1 - u * .45));
        for (let i = 0; i < N_DUST; i++) {
          const th = (i / N_DUST) * Math.PI * 2 + hash(i + 3) * .35, j = .82 + hash(i + 11) * .36, o4 = i * 4, o3 = i * 3;
          du.pos[o3] = gx + (Math.cos(th) * r * j) / zoom; du.pos[o3 + 1] = y0 + (Math.sin(th) * r * j * .26 + u * px * .12) / zoom / COS; du.pos[o3 + 2] = z + (Math.sin(th) > 0 ? -.4 : .4);
          du.col[o4] = c.r; du.col[o4 + 1] = c.g; du.col[o4 + 2] = c.b; du.col[o4 + 3] = (1 - u) ** 1.6 * (light ? .5 : .8) * a;
        }
        du.geo.attributes.position.needsUpdate = true; du.geo.attributes.color.needsUpdate = true;
      }
    }
  }

  function frame(now: number) {
    raf = 0;
    if (dead || lost || document.hidden || !seen) return;   // woken again when it can be seen
    ticking = true;
    try { o.frame?.(); } finally { ticking = false; }
    if (!W || !H) return;   // (woken when it has a size)
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    frames++;
    if (!members.size) {   // nothing to draw: asleep until one comes
      if (!blank) { renderer.clear(); blank = true; placed.clear(); o.drawn?.(placed); }
      return;
    }
    raf = requestAnimationFrame(frame);
    acc += dt;
    busy = moving();
    if (!busy && acc < 1 / REST_HZ - .004) return;
    const t0 = performance.now();
    step(acc); acc = 0;
    renderer.render(scene, camera); blank = false; rendered++;
    cost = performance.now() - t0;
    o.drawn?.(placed);
  }

  const crew = {
    canvas,
    /** The members on stage now and where each stands (host px). A new id comes in; an id missing from the list goes (`done`, unless `leave` said otherwise first). */
    setTargets,
    /** `id`'s work is over: how it goes. */
    leave,
    setLight(isLight: boolean) { if (isLight !== light) { light = isLight; relight(); wake(); } },
    /** What a member is doing, for the page and for a test. */
    state(id: string): CrewState | null {
      const m = members.get(id);
      if (!m) return null;
      const at = placed.get(id) ?? { x: m.x, y: m.y - m.air, top: m.y - m.air - m.size.value * (1 + GAP), alpha: m.alpha, leaving: m.exit?.how ?? null, drawn: false };
      const phase = m.enterAt >= 0 ? 'waiting' : m.exit ? 'leaving' : m.hop || m.swap ? 'moving' : m.air > 0 || m.vy !== 0 ? 'arriving' : 'standing';
      return { ...at, phase, mood: m.exit?.how === 'failed' ? 'help' : m.mood, size: m.size.value, place: m.place };
    },
    /**
     * How it is drawing: members, the ones drawn, frames seen and drawn since it was made, the last drawn frame's cost in ms (step and render, on the
     * main thread), what made the last frame one drawn at once (null: the resting pace), spare bodies, the pixel ratio and the canvas's size.
     */
    stats() { return { members: members.size, drawn: [...placed.values()].filter((p) => p.drawn).length, frames, rendered, ms: cost, busy, spare: spare.length, ratio: renderer.getPixelRatio(), size: [W, H] as const }; },
    dispose() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost);
      for (const m of members.values()) m.parts?.dispose();
      for (const p of spare) p.dispose();
      members.clear(); spare.length = 0;
      SHADOW.dispose(); SOFT.dispose(); for (const t of GLOWS.values()) t.dispose(); scene.environment?.dispose();
      if (!lost) { renderer.dispose(); renderer.forceContextLoss(); }
      canvas.remove();
    },
  };
  relight();
  return crew;
}
export type Crew = ReturnType<typeof createCrew>;
