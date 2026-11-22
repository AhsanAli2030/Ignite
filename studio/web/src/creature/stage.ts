/**
 * The one renderer, in one small canvas: the camera fitted to whatever body is on, the light, and what the heat does around a body
 * (its shadow on the perch, the glow on the edge, the halo, the sparks). It knows a body only as a `CreatureBody`. Loaded as its own
 * chunk, so three.js is not in the first load.
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type CreatureBody, type CreatureName, type Heat } from './body';
import { BODIES } from './bodies';
import { disc, glowDisc } from './floating';
import { mixHex, placeBits, placeFrost, tintBits } from './frost';
import { clamp, hash, reduced } from './math';
import { BODY_PX, BOX } from './place';

/** How far a body hovers over its shadow, in body heights. */
const GAP = .2;
const FOV = 22;
const N_SPARK = 14;
/**
 * A frosted body's caustic on the perch's edge (contract-gather §3.5): how deep it is on the ground, world units (so that, seen from this camera, it is
 * as thin as the prototype's: 9 px at its 120 px body, 5.7 px at 76), and how far right of the middle it lies (9 of the prototype's px).
 */
const CAUSTIC_D = .73, CAUSTIC_X = 9 / (120 / 2.1);
const NO_BITS: NonNullable<CreatureBody['bits']> = [];
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** live.ts's clip of its layer: `inset(top right bottom left)`, px. */
const INSET = /inset\(([-\d.e]+)px ([-\d.e]+)px ([-\d.e]+)px ([-\d.e]+)px\)/;

/** Where things are in the box, in CSS px from its top-left: the middle of the shadow on the perch's edge, the middle of the body, and px per world unit. `peek`: how many px from the top of the body its eyes are seen through. */
export interface Layout { ground: number; bodyY: number; unit: number; bodyW: number; bodyH: number; peek: number }

export const named = (name: CreatureName, heat?: Heat): CreatureBody => BODIES[name](heat);
const heatOf = (b: CreatureBody): Heat => b.heat ?? KILN_HEAT;

export function createStage(first: CreatureBody, on: { lost(): void; restored(): void }) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `display:block;width:${BOX}px;height:${BOX}px`;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });   // throws when there is no WebGL
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
  let ratio = dpr();
  renderer.setPixelRatio(ratio); renderer.setSize(BOX, BOX, false);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .5, 80);
  const hemi = new THREE.HemisphereLight(0xdfe3ee, 0x55514c, .8), key = new THREE.DirectionalLight(0xfff4e6, 2.1), rim = new THREE.DirectionalLight(0xc8d4ff, 2.4);
  key.position.set(-3, 5, 6); rim.position.set(4, 3, -5); scene.add(hemi, key, rim);

  // what the glaze and the glass reflect: a dim room with a soft window, a cool edge behind and a bounce from below in the heat's colour
  const pm = new THREE.PMREMGenerator(renderer);   // one for the stage's life: a heat change rebuilds the room, not the generator
  const env = (h: Heat) => {
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 24, 24), new THREE.MeshBasicMaterial({ color: 0x0b0b0d, side: THREE.BackSide })));
    const panel = (w: number, h: number, col: string, k: number, pos: [number, number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
    panel(5, 3, '#ffffff', 3.2, [-6, 8, 3]); panel(3, 8, '#cfd6e6', 3, [8, 2, -3]); panel(6, 2, h.bounce, 1.2, [0, -7, 3]);
    const tex = pm.fromScene(s, .04).texture;
    s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    return tex;
  };
  scene.environment = env(heatOf(first));

  const SHADOW = disc([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
  const SOFT = disc([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  let glow = glowDisc(heatOf(first));
  const flat = (tex: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; scene.add(m); return m; };
  const shadow = flat(SHADOW), floor = flat(glow), caustic = flat(SOFT);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false })); halo.renderOrder = 2; scene.add(halo);   // under a frosted body (contract-gather H6)
  const sparkPos = new Float32Array(N_SPARK * 3), sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: heatOf(first).spark, size: .075, transparent: true, depthWrite: false, toneMapped: false })); sparks.frustumCulled = false; scene.add(sparks);
  // a frosted body's sparks (contract-gather §3.5): soft, added light, each fading in as it rises and out before it goes, and as large as the prototype's
  // (their colour has an alpha, the fade: three.js then fades each by it, and nothing that has faded out darkens a light page under it)
  const softPos = new Float32Array(N_SPARK * 3), softCol = new Float32Array(N_SPARK * 4), softGeo = new THREE.BufferGeometry();
  softGeo.setAttribute('position', new THREE.BufferAttribute(softPos, 3)); softGeo.setAttribute('color', new THREE.BufferAttribute(softCol, 4));
  const softMat = new THREE.PointsMaterial({ map: SOFT, vertexColors: true, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const soft = new THREE.Points(softGeo, softMat); soft.frustumCulled = false; soft.renderOrder = 7; soft.visible = false; scene.add(soft);
  const softC = new THREE.Color();
  /** The heat's colours a frosted body's extras are drawn in: the caustic in the rim's pale blue, the sparks bluer than the heat's own. */
  const tint = (h: Heat) => {
    (caustic.material as THREE.MeshBasicMaterial).color.set(mixHex('#ffffff', h.glass[1], .5));
    softC.set(mixHex(h.glow[0], h.spark, .3));
  };

  let body = first, light = false, lost = false;
  const layout: Layout = { ground: 0, bodyY: 0, unit: 1, bodyW: 0, bodyH: BODY_PX, peek: BODY_PX };
  let groundY = 0, k = 1;

  /**
   * The stage's own layers on the page, beside the creature's (`live.ts` puts them in the page, one just before its layer and one just after): `backdrop`
   * under the body, where a frosted body's backdrop blur is, and `front` over it, where its bits are. Neither is inside the creature's layer, nor has a
   * clip-path or an opacity of its own, which would make it a backdrop root, blind to the page (contract-gather H1, code-map H6). Each holds a box laid out
   * as the body's is (`BOX` px square) that `follow` moves as live.ts moves the body. The backdrop is clipped as the creature's layer is, by its own size
   * and `overflow: hidden`; the front by a clip-path. Hidden and empty until a body has something to draw in them.
   */
  const layerOf = (cls: string) => {
    const d = document.createElement('div'), box = document.createElement('div');
    d.className = cls; d.hidden = true; d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:var(--layer-creature, var(--layer-cinder, 30))';
    box.style.cssText = `position:absolute;left:0;top:0;width:${BOX}px;height:${BOX}px;will-change:transform`;
    d.append(box);
    return { d, box };
  };
  const back = layerOf('k-creature-backdrop'), fore = layerOf('k-creature-front'), backdrop = back.d, front = fore.d;
  backdrop.style.overflow = 'hidden';
  /**
   * The frost and the bits' box fade in and out with the body, as Kiln fades the body's box and its layer (`.k-creature`, `.k-creature-layer[hidden]`:
   * opacity, 180 ms, ease), so all three go and come together: a timer that steps them would lag while the creature sleeps between frames. When the page
   * hides the layer, live.ts fades the box too, so the body shows the two fades multiplied: `FADE_HIDDEN` follows that product within .016 of opacity
   * (a curve fitted to (1 - ease)²). The frost fades by its own opacity (one on an ancestor would blind its blur), which `placeFrost` alone writes: its
   * outline's `a`, times shown (1) or not (0).
   */
  const FADE = 'opacity 180ms ease', FADE_HIDDEN = 'opacity 180ms cubic-bezier(.3, .425, .1, 1.125)';
  const frostEl = document.createElement('div');
  frostEl.style.cssText = `position:absolute;left:0;top:0;opacity:0;transition:${FADE}`;
  fore.box.style.opacity = '0'; fore.box.style.transition = FADE;
  back.box.append(frostEl);
  /** What `follow` last wrote; whether the body is shown. */
  let followed = '', clipped: string | null = null, shown = false, wasHidden = false;
  /** The frost's outline as drawn, its `a` times shown; whether the body has one, and the opacity it asks. */
  const outline: NonNullable<CreatureBody['frost']> = { x: 0, y: 0, rx: 1, ry: 1, sx: 1, sy: 1, roll: 0, a: 0 };
  let frosted = false, frostA = 1;
  const placeOutline = () => { outline.a = shown ? frostA : 0; placeFrost(frostEl, outline, layout.unit, BOX / 2, layout.bodyY); };

  /** Fits the camera to the body so it is BODY_PX tall in the box, and works out where everything is in the box. */
  function fit() {
    const h = body.size.height, view = BOX / BODY_PX * h;
    k = h / 2.2; groundY = -h / 2 - GAP * h;
    camera.position.set(0, 1.25 * k, view / 2 / Math.tan((FOV * Math.PI) / 360)); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).project(camera);
    const m = at(0, 0), g = at(0, groundY), e = at(1, 0);
    layout.bodyY = (1 - m.y) / 2 * BOX; layout.ground = (1 - g.y) / 2 * BOX; layout.unit = (e.x - m.x) / 2 * BOX;
    layout.bodyW = body.size.width * layout.unit; layout.bodyH = body.size.height * layout.unit; layout.peek = (body.size.peek ?? body.size.height) * layout.unit;
    shadow.position.set(0, groundY, 0); floor.position.set(0, groundY + .005 * k, 0); caustic.position.set(CAUSTIC_X, groundY + .004 * k, 0); halo.position.set(0, 0, -1.2 * k); halo.scale.setScalar(5 * k);
    back.box.style.transformOrigin = fore.box.style.transformOrigin = `${BOX / 2}px ${layout.ground}px`;   // as live.ts sizes the body's box: about the point it stands on
    softMat.size = .075 * 1.5 * layout.unit;   // px: 1.5 times its world size, as the prototype drew them (gather.js:362)
  }
  const relight = () => {
    hemi.intensity = light ? 1.05 : .8; rim.intensity = light ? .9 : 2.4; scene.environmentIntensity = light ? 1.15 : .9;
    const add = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (const m of [floor.material, halo.material, caustic.material, softMat]) { m.blending = add; m.needsUpdate = true; }
    body.setLight?.(light);
  };
  scene.add(body.object); fit(); relight(); tint(heatOf(first)); tintBits(fore.box, heatOf(first));

  // lost, the canvas is blank: the frost and the bits go with it (final review, minor 3). Restored, the next draw shows them as the body has them
  // (the backdrop for a frosted body, the front once it has bits)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; backdrop.hidden = front.hidden = true; on.lost(); });
  canvas.addEventListener('webglcontextrestored', () => { scene.environment = env(heatOf(body)); lost = false; on.restored(); });

  return {
    canvas, layout, backdrop, front,
    get body() { return body; },
    get lost() { return lost; },
    /** Swaps the body in place: the same frame is drawn with the new body next. The old one is freed. */
    setBody(next: CreatureBody) {
      const was = heatOf(body), now = heatOf(next);
      scene.remove(body.object); body.dispose(); body = next; scene.add(body.object);
      if (now !== was) {   // another heat: its glow, its sparks and its bounce
        glow.dispose(); glow = glowDisc(now);
        for (const m of [floor.material, halo.material]) { m.map = glow; m.needsUpdate = true; }
        (sparks.material as THREE.PointsMaterial).color.set(now.spark);
        tint(now); tintBits(fore.box, now);
        if (!lost) { scene.environment?.dispose(); scene.environment = env(now); }   // (lost: the restore rebuilds it from the body it finds)
      }
      fit(); relight();
    },
    setLight(isLight: boolean) { if (isLight !== light) { light = isLight; relight(); } },
    /**
     * Where the body is drawn this frame, as `live.ts` has just placed it: the body's box (`BOX` px square, `.k-creature`) has this `transform` and
     * `opacity`, the creature's layer this clip (`clip-path`, '' for none) and is `hidden` or not. Each frame, drawn or not. The stage's own layers follow it.
     */
    follow(transform: string, opacity: string, clip: string, hidden: boolean) {
      if (transform !== followed) { followed = transform; back.box.style.transform = fore.box.style.transform = transform; }
      if (clip !== clipped) {
        clipped = clip; front.style.clipPath = clip;
        const m = INSET.exec(clip), t = m ? +m[1] : 0, l = m ? +m[4] : 0;   // the backdrop is cut to the same box by its own size
        backdrop.style.inset = m ? `${t}px ${m[2]}px ${m[3]}px ${l}px` : '0';
        back.box.style.left = `${-l}px`; back.box.style.top = `${-t}px`;
      }
      const now = !hidden && opacity !== '0';
      if (now !== shown) {
        frostEl.style.transition = fore.box.style.transition = !now && hidden && !wasHidden ? FADE_HIDDEN : FADE;
        shown = now; fore.box.style.opacity = now ? '1' : '0'; if (frosted) placeOutline();
      }
      wasHidden = hidden;
    },
    /** `sunk`: it is behind its perch's edge, and the contact shadow is not drawn. */
    draw(f: BodyFrame, sunk = false) {
      if (lost) return;
      if (dpr() !== ratio) { ratio = dpr(); renderer.setPixelRatio(ratio); renderer.setSize(BOX, BOX, false); }
      body.draw(f);
      // a frosted body: its backdrop blur under it, and what is around it drawn from the frame it drew (its ways add heat, a lift, a glow on the perch)
      const fr = body.frost, d = fr ? body.drawn ?? f : f, x = fr ? fr.x : 0;
      frosted = !!fr;
      if (fr) {
        outline.x = fr.x; outline.y = fr.y; outline.rx = fr.rx; outline.ry = fr.ry; outline.sx = fr.sx; outline.sy = fr.sy; outline.roll = fr.roll; frostA = fr.a;
        placeOutline();
      }
      if (backdrop.hidden === !!fr) backdrop.hidden = !fr;
      const bits = body.bits ?? NO_BITS;
      if (bits.length && front.hidden) front.hidden = false;
      placeBits(fore.box, bits, layout.unit, BOX / 2, layout.bodyY);   // in the body's box (`front` follows it), outside the canvas: the lineup draws its bits the same way
      shadow.visible = !sunk;
      const h = body.size.height, air = (d.lift - groundY) / k, heat = d.heat, contact = clamp(1.5 - air * .45, .3, 1);
      shadow.position.x = x; shadow.scale.setScalar((2.9 - air * .45) * k);
      (shadow.material as THREE.MeshBasicMaterial).opacity = (light ? .2 : .6) * contact * (fr ? .8 : 1);   // a frosted body casts a lighter shadow (contract-gather §3.5)
      // the light through a frosted body on the edge it hovers over: a soft pale-blue sliver, less as it fills with heat
      caustic.visible = !!fr && !sunk;
      if (fr) { caustic.position.x = x + CAUSTIC_X; caustic.scale.set(1.1 * fr.sx, CAUSTIC_D, 1); (caustic.material as THREE.MeshBasicMaterial).opacity = .2 * contact * (1 - .5 * heat); }
      // the glow on the edge: the heat's; and a frosted body's reflection on it (`glow`, from its ways: Gather's Reflection emote)
      const refl = fr ? d.glow : 0;
      floor.position.x = x; floor.scale.setScalar((3.4 + heat) * k); (floor.material as THREE.MeshBasicMaterial).opacity = Math.max(heat * heat * (light ? .32 : .5), refl * .5);
      floor.visible = !fr || heat > .15 || refl > .02;
      halo.position.x = x; (halo.material as THREE.SpriteMaterial).opacity = heat * heat * (light ? .16 : .3);
      const hot = clamp((heat - .6) / .4, 0, 1), on = hot > 0 && !reduced();
      sparks.visible = on && !fr; soft.visible = on && !!fr; (sparks.material as THREE.PointsMaterial).opacity = hot;
      if (on) {
        const t = f.time, pos = fr ? softPos : sparkPos;
        for (let i = 0; i < N_SPARK; i++) {
          const ph = (t * .55 + i / N_SPARK + hash(i) * .4) % 1;
          pos[i * 3] = x + Math.sin(i * 12.9 + t * 1.3) * .4 * (.25 + ph) * k; pos[i * 3 + 1] = h / 2 * .95 + d.lift + ph * 1.5 * k; pos[i * 3 + 2] = Math.cos(i * 7.1) * .3 * k;
          if (fr) { softCol[i * 4] = softC.r; softCol[i * 4 + 1] = softC.g; softCol[i * 4 + 2] = softC.b; softCol[i * 4 + 3] = hot * smooth(0, .15, ph) * (1 - smooth(.6, 1, ph)); }
        }
        if (fr) { softGeo.attributes.position.needsUpdate = true; softGeo.attributes.color.needsUpdate = true; } else sparkGeo.attributes.position.needsUpdate = true;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      backdrop.remove(); front.remove();
      if (lost) return;   // a lost context took its resources with it: freeing them again only warns
      body.dispose();
      [SHADOW, SOFT, glow].forEach((t) => t.dispose());
      for (const m of [shadow, floor, caustic]) { m.geometry.dispose(); m.material.dispose(); }
      sparkGeo.dispose(); softGeo.dispose(); softMat.dispose(); pm.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
