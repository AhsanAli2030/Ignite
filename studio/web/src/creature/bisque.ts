/**
 * Bisque: fired clay, dipped in glaze. Ported from design/kiln/prototypes/creature.html, made with `floatingBody`.
 * Its `size.peek` is its top down through the bottom of its eyes, wide open, as the face is drawn (31 of its 76 px).
 */
import * as THREE from 'three';
import { KILN_HEAT, type CreatureBody, type Heat } from './body';
import { centred } from './bodies';
import { css, faceMat, floatingBody, heatCol, makeFace, patch, rampOf, type FaceState } from './floating';
import { TAU, clamp, hash } from './math';

const _a = new THREE.Color();

let speckle: THREE.CanvasTexture | null = null;
const SPECKLE = () => {
  if (speckle) return speckle;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#f6f1e8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(70,52,38,${.12 + hash(i) * .34})`; g.beginPath(); g.arc(hash(i + .3) * 256, hash(i + .7) * 256, .5 + hash(i + .9) * 1.3, 0, TAU); g.fill(); }
  speckle = new THREE.CanvasTexture(c); speckle.colorSpace = THREE.SRGBColorSpace; speckle.wrapS = speckle.wrapT = THREE.RepeatWrapping; speckle.repeat.set(3, 2);
  return speckle;
};

function drawBisque(g: CanvasRenderingContext2D, f: FaceState, W: number, H: number, ramp: THREE.Color[]) {
  const col = css(heatCol(.3 + f.heat * .7, _a, ramp));
  g.fillStyle = g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 8 + f.heat * 18; g.lineCap = 'round';
  const cx = W / 2 + f.look[0] * W * .05, cy = H * .42 - f.look[1] * H * .07, ew = W * .092, eh = H * .36 * clamp(f.open, 0, 1.25);
  for (const s of [-1, 1]) {
    const x = cx + s * W * .17;
    if (f.arc > .5) { g.lineWidth = ew * .62; g.beginPath(); g.arc(x, cy + H * .06, W * .062, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
    else if (f.arc < -.5 || eh < H * .035) { g.lineWidth = ew * .5; g.beginPath(); g.arc(x, cy - H * .05, W * .062, Math.PI * .15, Math.PI * .85); g.stroke(); }
    else { g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ew / 2, -eh / 2, ew, eh, ew / 2); g.fill(); g.restore(); }
  }
  const my = H * .76 - f.look[1] * H * .04, mw = W * (.055 + .035 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.02 + .24 * f.mouth);
  if (f.mouth < .06) { g.lineWidth = H * .036; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .1, cx + mw, my); g.stroke(); }
  else { g.beginPath(); g.roundRect(cx - mw, my - mh * .35, mw * 2, mh, Math.min(mw, mh / 2)); g.fill(); }
}
export function bisque(heat: Heat = KILN_HEAT): CreatureBody {
  const ramp = rampOf(heat), { body, inner } = centred(.07), shell = new THREE.Group(); shell.scale.set(1, 1.06, .97); inner.add(shell);
  const clay = new THREE.MeshStandardMaterial({ color: 0xdcd4c6, roughness: .86, map: SPECKLE() });
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x1c1c20, roughness: .34, clearcoat: 1, clearcoatRoughness: .1 });
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), clay));
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 32, 0, TAU, .42, 1.08), glaze));   // the dip: from the lid's seam down to the heat line
  const lid = new THREE.Group(); lid.add(new THREE.Mesh(new THREE.SphereGeometry(1.008, 64, 16, 0, TAU, 0, .37), glaze));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), clay); knob.position.y = 1.09; knob.scale.y = .8; lid.add(knob); shell.add(lid);
  const lineMat = new THREE.MeshBasicMaterial({ color: ramp[0], toneMapped: false });
  const line = new THREE.Mesh(new THREE.TorusGeometry(Math.sin(1.5) * 1.008 + .004, .017, 10, 96), lineMat); line.rotation.x = Math.PI / 2; line.position.y = Math.cos(1.5) * 1.008; shell.add(line);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.4, .46, .14, 48), new THREE.MeshStandardMaterial({ color: 0xb7ad9c, roughness: .9 })); foot.position.y = -1; shell.add(foot);
  const face = makeFace((g, f, W, H) => drawBisque(g, f, W, H, ramp)); shell.add(new THREE.Mesh(patch(1.016, 1.42, .68, .84), faceMat(face.tex)));
  const hand = (flip: number) => {
    const g = new THREE.Group(), m = new THREE.Group(); m.scale.set(flip * 1.3, .92, 1); m.add(new THREE.Mesh(new THREE.SphereGeometry(.2, 24, 16), clay));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.203, 24, 12, 0, TAU, 0, 1.05), glaze); tip.rotation.z = -Math.PI / 2; m.add(tip); g.add(m); return g;
  };
  return floatingBody({
    body, face, colours: heat, hands: [hand(-1), hand(1)], size: { width: 2.05, height: 2.3, peek: .93 }, motion: { bob: .045, hz: .42, squash: .3 },
    heat(h, t, f) {
      heatCol(.06 + h * .86, lineMat.color, ramp);
      const hot = clamp((h - .7) / .3, 0, 1);
      lid.position.y = .035 * f.breathe * (.5 + .5 * Math.sin(t * 1.5)) + Math.abs(Math.sin(t * 23)) * .02 * hot + f.hop * .2;   // it breathes in its sleep, rattles at work, and pops with a hop
      lid.rotation.z = Math.sin(t * 31) * .022 * hot;
    },
  });
}
