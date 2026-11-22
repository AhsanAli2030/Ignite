/**
 * The one renderer, in one small canvas: the camera fitted to whatever body is on, the light, and what the heat does around a body
 * (its shadow on the perch, the glow on the edge, the halo, the sparks). It knows a body only as a `CreatureBody`. Loaded as its own
 * chunk, so three.js is not in the first load.
 */
import * as THREE from 'three';
import { KILN_HEAT, type BodyFrame, type CreatureBody, type CreatureName, type Heat } from './body';
import { BODIES } from './bodies';
import { disc, glowDisc } from './floating';
import { placeBits } from './frost';
import { clamp, hash, reduced } from './math';
import { BODY_PX, BOX } from './place';

/** How far a body hovers over its shadow, in body heights. */
const GAP = .2;
const FOV = 22;
const N_SPARK = 14;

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
  let glow = glowDisc(heatOf(first));
  const flat = (tex: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; scene.add(m); return m; };
  const shadow = flat(SHADOW), floor = flat(glow);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false })); scene.add(halo);
  const sparkPos = new Float32Array(N_SPARK * 3), sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: heatOf(first).spark, size: .075, transparent: true, depthWrite: false, toneMapped: false })); sparks.frustumCulled = false; scene.add(sparks);

  let body = first, light = false, lost = false;
  const layout: Layout = { ground: 0, bodyY: 0, unit: 1, bodyW: 0, bodyH: BODY_PX, peek: BODY_PX };
  let groundY = 0, k = 1;

  /** Fits the camera to the body so it is BODY_PX tall in the box, and works out where everything is in the box. */
  function fit() {
    const h = body.size.height, view = BOX / BODY_PX * h;
    k = h / 2.2; groundY = -h / 2 - GAP * h;
    camera.position.set(0, 1.25 * k, view / 2 / Math.tan((FOV * Math.PI) / 360)); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).project(camera);
    const m = at(0, 0), g = at(0, groundY), e = at(1, 0);
    layout.bodyY = (1 - m.y) / 2 * BOX; layout.ground = (1 - g.y) / 2 * BOX; layout.unit = (e.x - m.x) / 2 * BOX;
    layout.bodyW = body.size.width * layout.unit; layout.bodyH = body.size.height * layout.unit; layout.peek = (body.size.peek ?? body.size.height) * layout.unit;
    shadow.position.set(0, groundY, 0); floor.position.set(0, groundY + .005 * k, 0); halo.position.set(0, 0, -1.2 * k); halo.scale.setScalar(5 * k);
  }
  const relight = () => {
    hemi.intensity = light ? 1.05 : .8; rim.intensity = light ? .9 : 2.4; scene.environmentIntensity = light ? 1.15 : .9;
    const add = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    floor.material.blending = add; halo.material.blending = add; floor.material.needsUpdate = halo.material.needsUpdate = true;
    body.setLight?.(light);
  };
  scene.add(body.object); fit(); relight();

  /**
   * The stage's own layers on the page, beside the creature's (`live.ts` puts them in the page, one just before its layer and one just after): `backdrop`
   * under the body (Gather's frost blurs what is behind it there), `front` over it. They are not inside the creature's layer, which a clip or a fade would
   * make a backdrop root (blind to the page). Empty and hidden until a body has something to draw in them; `follow` keeps them where the body is drawn.
   */
  const layerOf = (cls: string) => { const d = document.createElement('div'); d.className = cls; d.hidden = true; d.setAttribute('aria-hidden', 'true'); return d; };
  const backdrop = layerOf('k-creature-backdrop'), front = layerOf('k-creature-front');

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; on.lost(); });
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
        if (!lost) { scene.environment?.dispose(); scene.environment = env(now); }   // (lost: the restore rebuilds it from the body it finds)
      }
      fit(); relight();
    },
    setLight(isLight: boolean) { if (isLight !== light) { light = isLight; relight(); } },
    /**
     * Where the body is drawn this frame, as `live.ts` has just placed it: the body's box (`BOX` px square, `.k-creature`) has this `transform` and
     * `opacity`, the creature's layer this clip (`clip-path`, '' for none) and is `hidden` or not. Each frame, drawn or not. The stage's own layers follow it.
     */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- nothing follows yet: the frost (Gather's) does
    follow(transform: string, opacity: string, clip: string, hidden: boolean) {},
    /** `sunk`: it is behind its perch's edge, and the contact shadow is not drawn. */
    draw(f: BodyFrame, sunk = false) {
      if (lost) return;
      if (dpr() !== ratio) { ratio = dpr(); renderer.setPixelRatio(ratio); renderer.setSize(BOX, BOX, false); }
      body.draw(f);
      const bits = body.bits;
      if (bits) placeBits(front, bits, layout.unit, BOX / 2, layout.bodyY);   // in the body's box (`front` follows it): the lineup draws its bits the same way
      shadow.visible = !sunk;
      const h = body.size.height, air = (f.lift - groundY) / k, heat = f.heat;
      shadow.scale.setScalar((2.9 - air * .45) * k); (shadow.material as THREE.MeshBasicMaterial).opacity = (light ? .2 : .6) * clamp(1.5 - air * .45, .3, 1);
      floor.scale.setScalar((3.4 + heat) * k); (floor.material as THREE.MeshBasicMaterial).opacity = heat * heat * (light ? .32 : .5);
      (halo.material as THREE.SpriteMaterial).opacity = heat * heat * (light ? .16 : .3);
      const hot = clamp((heat - .6) / .4, 0, 1); sparks.visible = hot > 0 && !reduced(); (sparks.material as THREE.PointsMaterial).opacity = hot;
      if (sparks.visible) {
        const t = f.time;
        for (let i = 0; i < N_SPARK; i++) {
          const ph = (t * .55 + i / N_SPARK + hash(i) * .4) % 1;
          sparkPos[i * 3] = Math.sin(i * 12.9 + t * 1.3) * .4 * (.25 + ph) * k; sparkPos[i * 3 + 1] = h / 2 * .95 + f.lift + ph * 1.5 * k; sparkPos[i * 3 + 2] = Math.cos(i * 7.1) * .3 * k;
        }
        sparkGeo.attributes.position.needsUpdate = true;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      backdrop.remove(); front.remove();
      if (lost) return;   // a lost context took its resources with it: freeing them again only warns
      body.dispose();
      [SHADOW, glow].forEach((t) => t.dispose());
      sparkGeo.dispose(); pm.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
