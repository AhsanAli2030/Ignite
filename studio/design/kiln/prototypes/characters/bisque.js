/* Bisque, version 4: version 3, plus what it does when left alone: seven emotes of its own (a servo self-check, a radar sweep, polishing its glaze, tidying a rail
 * bar, a four-beat dance, a robot wave toward the pointer, a recalibration), a low-battery drowsiness, a standby sleep that stays until woken, and a boot wake-up.
 * A picker chooses them by weight, never the same twice running and never one used in the last floor(n/2) picks, each with 3 variants and a jittered speed, so none
 * repeats exactly. The pointer may draw a look in any scene, and near the character it wakes a sleeper. Everything below "v4" markers is new; the body and its look
 * are v3's, with three small additions the face needs (eyes as a thin line, a dim, an eyes-open scan).
 *
 * Version 3, which this builds on: version 2 (today's Bisque, acting like a little android robot), plus light and touch: what glows lights what it nears, and every contact is a hit. A plain script for the motion prototype (THREE and Kiln.motion are globals).
 *
 * The body is today's, exactly: bodies.ts bisque() (the speckled clay, the glaze dip, the lid and its knob, the heat line, the foot, the face painted
 * on a canvas) with its two floating hands (floating.ts floatingBody, placed and turned as it places them, posed as drive.ts poses them), drawn in
 * its manner (manner.ts MANNERS.bisque: hop .6, squash .7, upright .45, sway .13 rad at .07 Hz, tilt .16, reach .88, heat gain .55). The light
 * and the room the glaze reflects are stage.ts's. What it does is new, and the same in every scene:
 *   the hands  small motors: an under-damped short spring (response .14 s, damping .66: about 6% over) that is snapped dead once it is close
 *   the lid    its head: it turns to what Bisque looks at a beat before the body follows, leans toward it, and opens like a hatch on a hinge at
 *              its back when something goes in or out (closed, the lid covers the mouth and the jar is the product's)
 *   the knob   an antenna light with a lens on its front: it blinks in the room's heat when a thought lands and glows softly while it thinks
 * The thoughts are play.css's sparks (Bisque's dab) and the shot is pointing.css's ember, redrawn as sprites so an orbit can pass behind it.
 *
 * Light and touch (new in 3; the host's api.light / api.hit): every thought, the ember, the knob, the eyes and the scan's head is a point light in its
 * own colour; a shot's light runs a beat ahead of it and is on the card, small and bright, before the shot lands; what lands is a pool that cools and
 * fades with its bead. Every shot is a crisp knock (mass 1.5) at its true speed; a trip's arrival is a soft press (the cushion of its hover).
 * Units: the scene is in the pane's CSS px with y up (a DOM point (x, y) is (x, -y)); the body is built in its own units and scaled by S.
 * Physics, not tweens: springs (Kiln.motion) for everything held or aimed; gravity for what flies; the squash conserves volume. */
(function () {
  'use strict';
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* Kiln.motion.spring (kiln-bundle.js), copied for a page without Kiln: the same closed form and units. */
  function ownSpring(o) {
    const s = {
      value: o.value || 0, target: o.target != null ? o.target : o.value || 0, velocity: o.velocity || 0, damping: o.damping != null ? o.damping : 1, response: o.response || .35,
      to(t, p) { s.target = t; if (p) { if (p.damping != null) s.damping = p.damping; if (p.response != null) s.response = p.response; } return s; },
      set(v) { s.value = s.target = v; s.velocity = 0; return s; },
      push(v) { s.velocity += v; return s; },
      settled(eps) { eps = eps || .05; return Math.abs(s.value - s.target) < eps && Math.abs(s.velocity) < eps; },
      step(dt) {
        if (!(dt > 0)) return !s.settled();
        const w = TAU / s.response, z = Math.min(1, Math.max(.05, s.damping)), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
        if (z === 1) { const b = v + w * a; s.value = s.target + (a + b * dt) * e; s.velocity = (b - w * (a + b * dt)) * e; }
        else {
          const wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt);
          s.value = s.target + e * (a * cs + c * sn); s.velocity = e * (v * cs - (a * wd + c * z * w) * sn);
        }
        if (s.settled()) { s.value = s.target; s.velocity = 0; return false; }
        return true;
      },
    };
    return s;
  }

  window.Scenes = window.Scenes || {};
  window.Scenes.bisque = function mount(api) {
    const T3 = window.THREE, pane = api.pane, heat = api.heat, RM = !!api.reduced;
    const M = window.Kiln && window.Kiln.motion && window.Kiln.motion.spring ? window.Kiln.motion : { spring: ownSpring };
    /* Springs work in units where Kiln's .05 settle is invisible: px, degrees, percent. */
    const sp = (value, response, damping) => M.spring({ value, target: value, response, damping });
    const pt = (x, y, response, damping) => ({ x: sp(x, response, damping), y: sp(y, response, damping) });
    const damp = (c, t, rate, dt) => (RM ? t : c + (t - c) * (1 - Math.exp(-rate * dt)));
    const ease = (c, t, rate, dt) => c + (t - c) * (1 - Math.exp(-rate * dt));   // for fades: they run under reduced motion too
    /** Step a spring; under reduced motion it is simply there. */
    const step = (s, dt) => { if (RM) s.set(s.target); else s.step(dt); };
    /** A servo: Kiln's spring, under-damped and short, snapped dead once it is within `hold` and nearly still (the firm stop). */
    const servo = (s, dt, hold) => { step(s, dt); if (Math.abs(s.value - s.target) < hold && Math.abs(s.velocity) < hold * 30) { s.value = s.target; s.velocity = 0; } };

    /* ---------------- the numbers ---------------- */
    const U = 1.15, W = 1.025, REACH = .88;   // half the product's size box (2.05 x 2.3): the units drive.ts poses the hands in; manner.ts reach
    const MID = 1.61;                         // stage.ts: it hovers GAP .2 of its height over its shadow; from the edge up to its middle, units
    const VIEW = .1;                          // stage.ts's camera looks down at its middle by .1 rad
    const K = 2.3 / 2.2;                      // stage.ts k: what the shadow, the glow and the halo are sized in
    const G_SPARK = 1050;                     // play.ts MANNER.bisque.g: its sparks fall at this, px/s²
    const G_HOP = 18;                         // drive.ts: a hop's gravity, half-heights/s²
    const HAND = { response: .14, damping: .66 };   // the hands' servo: ~6% over, settled in about .2 s
    const OMEGA = TAU / 2.6;                  // the orbits: one turn in 2.6 s, the three phase-locked 120° apart
    const FRONT = 130;                        // z, px: in front of the body
    let S = 50;                               // px per unit: foot to knob is 2.4 units, so 120 px (set from the room over the piece in measure())

    /* ---------------- canvas, camera, light (stage.ts) ---------------- */
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    pane.appendChild(canvas);
    const renderer = new T3.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const scene = new T3.Scene(), camera = new T3.OrthographicCamera(0, 1, 0, -1, -3000, 3000);
    let PW = 0, PH = 0, ratio = 0;
    function resize() {
      const w = pane.clientWidth, h = pane.clientHeight, r = Math.min(window.devicePixelRatio || 1, 2);
      if (w === PW && h === PH && r === ratio) return false;
      PW = w; PH = h; ratio = r;
      renderer.setPixelRatio(r); renderer.setSize(w, h, false);
      camera.left = 0; camera.right = w; camera.top = 0; camera.bottom = -h; camera.updateProjectionMatrix();
      return true;
    }
    const hemi = new T3.HemisphereLight(0xdfe3ee, 0x55514c, .8), key = new T3.DirectionalLight(0xfff4e6, 2.1), rimL = new T3.DirectionalLight(0xc8d4ff, 2.4);
    key.position.set(-3, 5, 6); rimL.position.set(4, 3, -5); scene.add(hemi, key, rimL);
    { // what the glaze reflects: a dim room, a soft window, a cool edge behind and a bounce from below in the room's heat
      const pm = new T3.PMREMGenerator(renderer), room = new T3.Scene();
      room.add(new T3.Mesh(new T3.BoxGeometry(24, 24, 24), new T3.MeshBasicMaterial({ color: 0x0b0b0d, side: T3.BackSide })));
      const panel = (w, h, col, k, pos) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ color: new T3.Color(col).multiplyScalar(k), side: T3.DoubleSide })); m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); room.add(m); };
      panel(5, 3, '#ffffff', 3.2, [-6, 8, 3]); panel(3, 8, '#cfd6e6', 3, [8, 2, -3]); panel(6, 2, heat.bounce, 1.2, [0, -7, 3]);
      scene.environment = pm.fromScene(room, .04).texture;
      room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      pm.dispose();
    }

    /* ---------------- the room's heat and its colours ---------------- */
    const ramp = heat.ramp.map((c) => new T3.Color(c));
    const heatCol = (h, out) => { const x = clamp(h, 0, 1) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(x)); return out.copy(ramp[i]).lerp(ramp[i + 1], x - i); };
    const cssOf = getComputedStyle(pane), cssVar = (n, d) => cssOf.getPropertyValue(n).trim() || d;
    const C_SPARK = cssVar('--spark', '#faeffe'), C_EMBER = cssVar('--ember', '#9c80f8'), C_AMBER = cssVar('--amber', '#e3a5f9');
    const _c = new T3.Color(), _v = new T3.Vector3(), _w = new T3.Vector3();
    /* the lights' colours, from the room's heat (the host reads a '#rrggbb' string) */
    const hexOf = (h) => '#' + heatCol(h, _c).getHexString();
    const COOL = heat.glow[0], HOT = heat.spark, C_KNOB = hexOf(.75), C_EYES = hexOf(.62);
    /** The host lights by power · (45/z)²; this asks by the brightness wanted at z instead, which is easier to reason about. */
    const IZ = (z) => (z / 45) * (z / 45);
    const LEAD = .07;   // s: a shot's light is this far ahead of the shot, so it is on the card before the shot is
    const disc = (stops) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; return t;
    };
    const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
    const GLOW = disc([[0, rgba(heat.glow[0], .9)], [.4, rgba(heat.glow[1], .32)], [1, rgba(heat.glow[1], 0)]]);
    const SHADOW = disc([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
    const SOFT = disc([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]);

    /* ---------------- the body (bodies.ts bisque) ---------------- */
    const speckle = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d'); g.fillStyle = '#f6f1e8'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(70,52,38,${.12 + hash(i) * .34})`; g.beginPath(); g.arc(hash(i + .3) * 256, hash(i + .7) * 256, .5 + hash(i + .9) * 1.3, 0, TAU); g.fill(); }
      const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(3, 2); return t;
    })();
    const clay = new T3.MeshStandardMaterial({ color: 0xdcd4c6, roughness: .86, map: speckle });
    const glaze = new T3.MeshPhysicalMaterial({ color: 0x1c1c20, roughness: .34, clearcoat: 1, clearcoatRoughness: .1 });

    // root (its shadow's middle on the edge, scaled to px and tipped to the camera) > object (its middle; turned: floating.ts) > body (bob, lift, squash, pitch, roll)
    const root = new T3.Group(); root.rotation.x = VIEW; scene.add(root);
    const object = new T3.Group(); object.position.y = MID; root.add(object);
    const body = new T3.Group(), inner = new T3.Group(), shell = new T3.Group();
    object.add(body); body.add(inner); inner.add(shell); inner.position.y = -.07; shell.scale.set(1, 1.06, .97);
    shell.add(new T3.Mesh(new T3.SphereGeometry(1, 64, 48, 0, TAU, .37, Math.PI - .37), clay));   // the clay, open under the lid (the lid covers it: closed, this is the product's sphere)
    shell.add(new T3.Mesh(new T3.SphereGeometry(.996, 48, 6, 0, TAU, .37, .16), new T3.MeshStandardMaterial({ color: 0x2b2731, roughness: .9, side: T3.BackSide })));   // the wall inside the mouth
    const mouthMat = new T3.MeshBasicMaterial({ color: 0x0a090d, toneMapped: false });
    const mouth = new T3.Mesh(new T3.CircleGeometry(.48, 40), mouthMat); mouth.rotation.x = -Math.PI / 2; mouth.position.y = .87; shell.add(mouth);
    shell.add(new T3.Mesh(new T3.SphereGeometry(1.008, 64, 32, 0, TAU, .42, 1.08), glaze));   // the dip: from the lid's seam down to the heat line
    // the lid: turned about its own axis (the head); tipped toward what it looks at on its near rim, so its far edge lifts; hinged at its back (the hatch); lifted
    const RIM = Math.sin(.37) * 1.008, SEAT = Math.cos(.37) * 1.008;
    const lidYaw = new T3.Group(), lidLean = new T3.Group(), lidHinge = new T3.Group(), lid = new T3.Group();
    lidYaw.position.y = SEAT; lidLean.position.z = RIM; lidHinge.position.z = -2 * RIM; lid.position.set(0, -SEAT, RIM);
    shell.add(lidYaw); lidYaw.add(lidLean); lidLean.add(lidHinge); lidHinge.add(lid);
    lid.add(new T3.Mesh(new T3.SphereGeometry(1.008, 64, 16, 0, TAU, 0, .37), glaze));
    const under = new T3.Mesh(new T3.CircleGeometry(RIM - .004, 40), clay); under.rotation.x = Math.PI / 2; under.position.y = SEAT - .003; lid.add(under);
    // the knob is the antenna light: clay with a lens on its front (dark when off: then it is the product's knob)
    const lens = (() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
      g.fillStyle = 'rgb(34,34,34)'; g.fillRect(0, 0, 128, 64);   // all of it glows a little; the lens, on its front, shows where the head faces
      const r = g.createRadialGradient(32, 33, 0, 32, 33, 17); r.addColorStop(0, '#fff'); r.addColorStop(.5, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 64);   // u .25 is the sphere's front (+z)
      return new T3.CanvasTexture(c);
    })();
    const knobMat = clay.clone(); knobMat.emissive = new T3.Color(0); knobMat.emissiveMap = lens; knobMat.emissiveIntensity = 0;
    const knob = new T3.Mesh(new T3.SphereGeometry(.13, 24, 16), knobMat); knob.position.y = 1.09; knob.scale.y = .8; lid.add(knob);
    const lineMat = new T3.MeshBasicMaterial({ color: ramp[0], toneMapped: false });
    const line = new T3.Mesh(new T3.TorusGeometry(Math.sin(1.5) * 1.008 + .004, .017, 10, 96), lineMat); line.rotation.x = Math.PI / 2; line.position.y = Math.cos(1.5) * 1.008; shell.add(line);
    const foot = new T3.Mesh(new T3.CylinderGeometry(.4, .46, .14, 48), new T3.MeshStandardMaterial({ color: 0xb7ad9c, roughness: .9 })); foot.position.y = -1; shell.add(foot);

    /* the face: a canvas painted again when it changes (floating.ts makeFace, bodies.ts drawBisque, line for line) */
    const FW = 256, FH = 176, fcv = document.createElement('canvas'); fcv.width = FW; fcv.height = FH;
    const fg = fcv.getContext('2d'), ftex = new T3.CanvasTexture(fcv); ftex.colorSpace = T3.SRGBColorSpace; ftex.anisotropy = 4;
    shell.add(new T3.Mesh(new T3.SphereGeometry(1.016, 32, 24, Math.PI / 2 - .71, 1.42, .68, .84), new T3.MeshBasicMaterial({ map: ftex, transparent: true, depthWrite: false, toneMapped: false })));
    const fs = { open: .9, look: [0, 0], arc: 0, droop: 0, mouth: 0, wide: .5, smile: .31, heat: .08, flat: 0, dim: 0, sweep: -1 }, fkey = [NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], fk = new Array(12);   // v4: flat (a shut eye is a thin line), dim, sweep (eyes scan open, 0 to 1)
    function drawFace(g, f, W, H) {
      const col = '#' + heatCol(.3 + f.heat * .7, _c).getHexString();
      g.fillStyle = g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 8 + f.heat * 18; g.lineCap = 'round';
      if (f.dim > 0) g.globalAlpha = 1 - .55 * f.dim;
      const cx = W / 2 + f.look[0] * W * .05, cy = H * .42 - f.look[1] * H * .07, ew = W * .092, eh = H * .36 * clamp(f.open, 0, 1.25);
      const eyes = (eh) => {
        for (const s of [-1, 1]) {
          const x = cx + s * W * .17;
          if (f.arc > .5) { g.lineWidth = ew * .62; g.beginPath(); g.arc(x, cy + H * .06, W * .062, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
          else if (f.flat) { const hh = Math.max(eh, H * .028), ww = ew * (1 + .3 * clamp(1 - eh / (H * .2), 0, 1)); g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ww / 2, -hh / 2, ww, hh, hh / 2); g.fill(); g.restore(); }   // v4: a narrow or shut eye stays a bar
          else if (f.arc < -.5 || eh < H * .035) { g.lineWidth = ew * .5; g.beginPath(); g.arc(x, cy - H * .05, W * .062, Math.PI * .15, Math.PI * .85); g.stroke(); }
          else { g.save(); g.translate(x, cy); g.rotate(-s * f.droop * .38); g.beginPath(); g.roundRect(-ew / 2, -eh / 2, ew, eh, ew / 2); g.fill(); g.restore(); }
        }
      };
      if (f.sweep >= 0 && f.sweep < 1) {   // v4, boot: a scan line crosses the face; the eyes are bars on one side of it and open on the other
        const x0 = cx - W * .17 - ew, x1 = cx + W * .17 + ew, sx = x0 + (x1 - x0) * f.sweep;
        g.save(); g.beginPath(); g.rect(sx, 0, W, H); g.clip(); eyes(0); g.restore();
        g.save(); g.beginPath(); g.rect(0, 0, sx, H); g.clip(); eyes(eh); g.restore();
        g.fillRect(sx - 1.2, cy - H * .2, 2.4, H * .4);
      } else eyes(eh);
      const my = H * .76 - f.look[1] * H * .04, mw = W * (.055 + .035 * f.wide) + W * .02 * Math.max(0, f.smile), mh = H * (.02 + .24 * f.mouth);
      if (f.mouth < .06) { g.lineWidth = H * .036; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + f.smile * H * .1, cx + mw, my); g.stroke(); }
      else { g.beginPath(); g.roundRect(cx - mw, my - mh * .35, mw * 2, mh, Math.min(mw, mh / 2)); g.fill(); }
    }
    function paintFace() {
      const k = fk; k[0] = fs.open; k[1] = fs.look[0]; k[2] = fs.look[1]; k[3] = fs.arc; k[4] = fs.droop; k[5] = fs.mouth; k[6] = fs.wide; k[7] = fs.smile; k[8] = fs.heat; k[9] = fs.flat; k[10] = fs.dim; k[11] = fs.sweep;
      let same = true;
      for (let i = 0; i < 12; i++) { const r = Math.round(k[i] * 400); if (r !== fkey[i]) { fkey[i] = r; same = false; } }
      if (same) return;
      fg.clearRect(0, 0, FW, FH); fg.save(); drawFace(fg, fs, FW, FH); fg.restore(); ftex.needsUpdate = true;
    }

    /* ---------------- the hands (bodies.ts hand(): clay with a glaze tip; floating.ts places and turns them) ----------------
       Poses in drive.ts's units: x of the half-width, y of the half-height, z of the half-width, from its middle. The hands go there on servos. */
    const POSE = {
      rest: [[-1.2, -.3, .27], [1.2, -.3, .27]],        // drive.ts rest, held still (a motor holds; it does not drift)
      ready: [[-1.16, .5, .34], [1.16, .5, .34]],       // up at its sides while it thinks: where drive.ts juggles, held
      tuck: [[-1.18, -.08, .04], [1.18, -.08, .04]],    // in at its sides for a trip
      proud: [[-1.08, -.42, .4], [1.08, -.42, .4]],
    dock: [[-1.1, -.4, .05], [1.1, -.4, .05]],        // v4: docked flush against its sides, asleep
    mid: [[-1.14, -.2, .12], [1.14, -.2, .12]],       // v4: half unfolded: the stop on the way up from the dock
    };
    const hands = [-1, 1].map((side, i) => {
      const g = new T3.Group(), m = new T3.Group(); m.scale.set(side * 1.3, .92, 1);
      m.add(new T3.Mesh(new T3.SphereGeometry(.2, 24, 16), clay));
      const tip = new T3.Mesh(new T3.SphereGeometry(.203, 24, 12, 0, TAU, 0, 1.05), glaze); tip.rotation.z = -Math.PI / 2; m.add(tip);
      g.add(m); object.add(g);
      const p = POSE.rest[i];
      return { g, side, i, x: sp(p[0] * W * REACH * S, HAND.response, HAND.damping), y: sp(p[1] * U * S, HAND.response, HAND.damping), z: sp(p[2] * W * S, HAND.response, HAND.damping),
        pose: 'rest', aim: null, world: null, off: [0, 0, 0], wx: 0, wy: 0, wz: 0, rz: 0,
        rot: sp(0, .1, .62), flex: sp(0, .1, .6) };   // v4: a wrist turn (degrees) and a flex (percent longer): a servo test
    });
    const handsTo = (name) => { for (const h of hands) { h.pose = name; h.aim = null; h.world = null; } };
    /** The hand that is still: holds the pose. `aim`: a point (DOM px) it points at (drive.ts pointAt); `world`: a point (scene px) it goes to. */
    const handNear = (h, eps = 1.5) => Math.abs(h.x.value - h.x.target) < eps && Math.abs(h.y.value - h.y.target) < eps && Math.abs(h.z.value - h.z.target) < eps * 2 && Math.abs(h.x.velocity) + Math.abs(h.y.velocity) < 60;

    /* what is drawn around it: its contact shadow on the edge, the glow on the edge and the halo behind it (stage.ts) */
    const flat = (tex, add) => new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: add ? T3.AdditiveBlending : T3.NormalBlending }));
    const shadow = flat(SHADOW), floorGlow = flat(GLOW, true); shadow.renderOrder = -3; floorGlow.renderOrder = -2; scene.add(shadow, floorGlow);
    const halo = new T3.Sprite(new T3.SpriteMaterial({ map: GLOW, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: T3.AdditiveBlending })); halo.renderOrder = -2; scene.add(halo);
    const antGlow = new T3.Sprite(new T3.SpriteMaterial({ map: SOFT, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: T3.AdditiveBlending, opacity: 0 })); antGlow.renderOrder = 5; scene.add(antGlow);
    const flash = new T3.Sprite(new T3.SpriteMaterial({ map: SOFT, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: T3.AdditiveBlending, opacity: 0 })); flash.renderOrder = 5; scene.add(flash);
    let flashA = 0;
    const glint = new T3.Sprite(new T3.SpriteMaterial({ map: SOFT, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: T3.AdditiveBlending, opacity: 0 })); glint.renderOrder = 5; glint.visible = false; scene.add(glint);   // v4: the polish's glint

    /* ---------------- the sparks (play.css .s-spark, data-shape "dab") and the ember (pointing.css .s-ember), redrawn ---------------- */
    const BOX = 48, RES = 4;
    function spriteTex(draw) {
      const c = document.createElement('canvas'); c.width = c.height = BOX * RES;
      const g = c.getContext('2d'); g.setTransform(RES, 0, 0, RES, BOX * RES / 2, BOX * RES / 2); draw(g);
      const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; return t;
    }
    /** The dab: border-radius 46% 54% 58% 42% / 56% 44% 56% 44% on a d-px box, about its middle. */
    function dab(g, d) {
      const h = d / 2, tl = [.46 * d, .56 * d], tr = [.54 * d, .44 * d], br = [.58 * d, .56 * d], bl = [.42 * d, .44 * d];
      g.beginPath(); g.moveTo(-h + tl[0], -h); g.lineTo(h - tr[0], -h);
      g.ellipse(h - tr[0], -h + tr[1], tr[0], tr[1], 0, -Math.PI / 2, 0); g.lineTo(h, h - br[1]);
      g.ellipse(h - br[0], h - br[1], br[0], br[1], 0, 0, Math.PI / 2); g.lineTo(-h + bl[0], h);
      g.ellipse(-h + bl[0], h - bl[1], bl[0], bl[1], 0, Math.PI / 2, Math.PI); g.lineTo(-h, -h + tl[1]);
      g.ellipse(-h + tl[0], -h + tl[1], tl[0], tl[1], 0, Math.PI, Math.PI * 1.5); g.closePath();
    }
    const circle = (g, d) => { g.beginPath(); g.arc(0, 0, d / 2, 0, TAU); };
    const TEX = {
      // .s-spark--head[data-shape="dab"]: var(--spark), box-shadow 0 0 0 2px var(--ember), 0 0 18px 4px var(--ember) (the glow drawn as a shadow only)
      spark: spriteTex((g) => {
        g.save(); g.shadowColor = C_EMBER; g.shadowBlur = 18 * RES; g.shadowOffsetX = 1000 * RES; g.translate(-1000, 0); dab(g, 20); g.fillStyle = C_EMBER; g.fill(); g.restore();
        dab(g, 16); g.fillStyle = C_EMBER; g.fill(); dab(g, 12); g.fillStyle = C_SPARK; g.fill();
      }),
      sparkTail: spriteTex((g) => { dab(g, 12); g.fillStyle = C_AMBER; g.fill(); }),   // .s-spark: var(--amber)
      ember: spriteTex((g) => { circle(g, 11); g.fillStyle = C_EMBER; g.fill(); circle(g, 11 * .46); g.fillStyle = C_SPARK; g.fill(); }),   // .s-ember--head, its core inset 27%
      emberTail: spriteTex((g) => { circle(g, 11); g.fillStyle = C_EMBER; g.fill(); }),
    };
    const spriteOf = (tex) => { const s = new T3.Sprite(new T3.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); s.renderOrder = 3; s.visible = false; scene.add(s); return s; };
    /** Something it throws: a head and three fainter ones that follow it in flight (play.ts throwSpark, ember.ts throwEmber). */
    function bit(head, tail, d, tails, op) {
      return {
        el: spriteOf(head), d, base: d, tails: tails.map((td, i) => ({ el: spriteOf(tail), k: td / d, o: op[i], p: pt(0, 0, .035 + .025 * i, 1) })),
        state: 'off', x: 0, y: 0, z: 0, vx: 0, vy: 0, px: 0, py: 0, zt: FRONT, zS: sp(FRONT, .18, 1), kS: sp(0, .12, .7), a: 1, aT: 1,
        p: pt(0, 0, .2, .68), ring: 0, e: sp(0, .55, .78), off: pt(0, 0, .3, .78), locked: false, hand: null, grab: [0, 0], goal: null, touched: false,
        fl: null, age: 0, burst: sp(0, .22, 1), today: false, cool: 0, landed: false,
        lt: api.light(COOL), li: 0, lz: 62, spk: 0, hot: false,
      };
    }
    const sparks = [0, 1, 2].map(() => bit(TEX.spark, TEX.sparkTail, 12, [10, 9, 8], [.55, .38, .21]));
    const ember = bit(TEX.ember, TEX.emberTail, 11, [7, 6, 5], [.55, .38, .21]);
    const BITS = [...sparks, ember];

    /* ---------------- the thoughts' orbits: a tidy ring each, tilted, all turning at OMEGA and phase-locked 120° apart ---------------- */
    const RINGS = [{ R: 1.62, a: 20, b: 13 }, { R: 1.86, a: 27, b: -15 }, { R: 2.08, a: 15, b: 27 }];
    const ringC = pt(0, 0, .22, .82);
    const orbitVS = 'attribute float aAng; varying float vAng; void main() { vAng = aAng; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
    const orbitFS = 'uniform vec3 uCol; uniform float uHead, uA, uTail; varying float vAng;\nvoid main() { float d = mod(uHead - vAng, 6.2831853); float a = uA * (.2 + .8 * uTail * exp(-d / .8)); gl_FragColor = vec4(uCol, a);\n#include <colorspace_fragment>\n}';
    const ringGeo = (() => {
      const n = 160, pos = new Float32Array(n * 3), ang = new Float32Array(n);
      for (let i = 0; i < n; i++) { const a = i / n * TAU; pos[i * 3] = Math.cos(a); pos[i * 3 + 2] = -Math.sin(a); ang[i] = a; }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('aAng', new T3.BufferAttribute(ang, 1)); return g;
    })();
    const ringObj = new T3.Group(); ringObj.rotation.x = VIEW; scene.add(ringObj);
    RINGS.forEach((r) => {
      r.tilt = new T3.Group(); r.tilt.rotation.set(r.a * DEG, 0, r.b * DEG, 'ZYX'); ringObj.add(r.tilt);
      r.mat = new T3.ShaderMaterial({ vertexShader: orbitVS, fragmentShader: orbitFS, uniforms: { uCol: { value: ramp[3].clone() }, uHead: { value: 0 }, uA: { value: 0 }, uTail: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false });
      r.line = new T3.LineLoop(ringGeo, r.mat); r.line.scale.setScalar(r.R); r.line.renderOrder = 2; r.tilt.add(r.line); r.a0 = 0;
      // the point of the ring furthest to each side: where a hand sets a thought onto it (x of R(cos θ, 0, -sin θ) after the tilt)
      const sa = Math.sin(r.a * DEG), cb = Math.cos(r.b * DEG), sb = Math.sin(r.b * DEG), th = Math.atan2(-sa * sb, cb);
      r.side = [th + Math.PI, th];
    });
    /** Where angle θ on ring i is (scene px), into `out`. */
    const ringAt = (i, th, out) => RINGS[i].tilt.localToWorld(out.set(RINGS[i].R * Math.cos(th), 0, -RINGS[i].R * Math.sin(th)));
    const slotOf = (i) => OMEGA * clock + i * TAU / 3;

    /* ---------------- marks on the piece: a small ring and a lock-on bracket, drawn in one quad ---------------- */
    const markVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
    const markFS = `uniform float uSize, uBr, uArm, uW, uBrA, uRot, uRing, uRingA, uRingW; uniform vec3 uColA, uColB; varying vec2 vUv;
float box(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
void main() {
  vec2 p = (vUv - .5) * uSize; float c = cos(uRot), s = sin(uRot); vec2 q = abs(mat2(c, -s, s, c) * p);
  float aa = max(fwidth(p.x), .5);
  float d = min(box(q, vec2(uBr - uArm * .5, uBr), vec2(uArm * .5, uW * .5)), box(q, vec2(uBr, uBr - uArm * .5), vec2(uW * .5, uArm * .5)));
  float br = (1. - smoothstep(-aa, aa, d)) * uBrA;
  float ring = (1. - smoothstep(-aa, aa, abs(length(p) - uRing) - uRingW * .5)) * uRingA;
  float a = 1. - (1. - br) * (1. - ring);
  gl_FragColor = vec4((uColA * br + uColB * ring) / max(br + ring, 1e-4), a);
  #include <colorspace_fragment>
}`;
    const marks = [0, 1, 2, 3].map(() => {
      const u = { uSize: { value: 72 }, uBr: { value: 14 }, uArm: { value: 5 }, uW: { value: 1.6 }, uBrA: { value: 0 }, uRot: { value: 0 }, uRing: { value: 0 }, uRingA: { value: 0 }, uRingW: { value: 1.5 }, uColA: { value: new T3.Color(C_SPARK) }, uColB: { value: heatCol(.7, new T3.Color()) } };
      const m = new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.ShaderMaterial({ vertexShader: markVS, fragmentShader: markFS, uniforms: u, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
      m.scale.set(72, 72, 1); m.renderOrder = 1; m.visible = false; scene.add(m);
      return { m, u, state: 'off', x: 0, y: 0, t: 0, br: sp(14, .2, .6), rot: sp(0, .22, .7), ring: sp(0, .24, .6), brA: 0, ringA: 0, lt: RM ? api.light(COOL) : null };   // reduced motion: no bead lands, so the mark is what is lit
    });
    let markN = 0;
    const markFor = (x, y) => { const k = marks[markN++ % marks.length]; k.x = x; k.y = y; k.state = 'off'; k.brA = 0; k.ringA = 0; return k; };
    /** Brackets come in from wide and turned, and lock tight on the spot. */
    function markAim(k) { k.state = 'aim'; k.t = 0; k.br.set(26); k.br.to(13, { response: .2, damping: .6 }); k.rot.set(45); k.rot.to(0, { response: .22, damping: .7 }); k.ring.set(0); k.ringA = 0; }
    /** It hits: the brackets snap in, a ring opens on a spring and thins as it fades; the brackets hold, then fade. */
    function markHit(k) { if (k.state !== 'aim') markAim(k); k.state = 'hit'; k.t = 0; k.br.to(10, { response: .12, damping: .55 }); k.br.push(-120); k.ring.set(3); k.ring.to(17, { response: .26, damping: .62 }); k.ringA = 1; k.rot.set(0); }
    function stepMarks(dt) {
      for (const k of marks) {
        if (k.lt) k.lt.off();
        if (k.state === 'off') { k.m.visible = false; continue; }
        k.t += dt; step(k.br, dt); step(k.rot, dt); step(k.ring, dt);
        let brA, ringA = 0, rw = 1.5;
        if (k.state === 'aim') brA = k.brA = ease(k.brA, .6, 14, dt);
        else {
          const t = k.t;
          if (RM) { const f = Math.min(1, t / .2) * (1 - smooth((t - 1.6) / .5)); brA = f; ringA = f * .8; }
          else {
            brA = t < .9 ? lerp(1, .8, t / .9) : .8 * (1 - smooth((t - .9) / 1.3));
            ringA = Math.exp(-t / .62) * (t < .02 ? t / .02 : 1); rw = .8 + 1.2 * Math.exp(-t / .5);
          }
          if (t > 2.3) { k.state = 'off'; k.m.visible = false; continue; }
        }
        if (k.lt && k.state === 'hit') k.lt.set(k.x, k.y, 16, brA * .55 * IZ(16));
        k.m.visible = true; k.m.position.set(k.x, -k.y, -200);
        k.u.uBr.value = k.br.value; k.u.uRot.value = k.rot.value * DEG; k.u.uBrA.value = brA; k.u.uRing.value = Math.max(0, k.ring.value); k.u.uRingA.value = ringA; k.u.uRingW.value = rw;
      }
    }

    /* ---------------- the earlier answers (the rail's three bars): each lights as the scan passes ---------------- */
    const barGlow = [], scanHead = document.createElement('div');
    scanHead.style.cssText = `position:absolute;left:0;top:0;width:3px;height:12px;margin:-6px 0 0 -1.5px;border-radius:2px;background:${C_SPARK};box-shadow:0 0 8px 2px ${C_EMBER};opacity:0;pointer-events:none;will-change:transform,opacity`;
    pane.insertBefore(scanHead, canvas);
    const scan = { on: false, bar: -1, x: sp(0, .4, 1), a: 0 }, scanLt = api.light(COOL);

    /* ---------------- where things are on the pane (read at the start of each scene and on resize) ---------------- */
    const L = { hx: 0, hy: 0, px: 0, py: 0, pw: 0, ph: 0, bars: [], blocks: [] };
    function measure() {
      const pr = pane.getBoundingClientRect(), ox = pr.left + pane.clientLeft, oy = pr.top + pane.clientTop;
      const rel = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - ox, y: r.top - oy, w: r.width, h: r.height }; };
      const h = rel(api.home), p = rel(api.target);
      L.hx = h.x + h.w / 2; L.hy = h.y; L.px = p.x; L.py = p.y; L.pw = p.w; L.ph = p.h;
      L.bars = [...api.home.querySelectorAll('i')].map(rel);
      L.blocks = [...api.target.querySelectorAll('.body span')].map(rel);
      S = clamp(Math.floor((L.py - 14) / (MID + 1.3)), 36, 50);   // it stands on the piece's top edge: never taller than the room over it
      root.scale.setScalar(S); ringObj.scale.setScalar(S);
      L.bars.forEach((b, i) => {
        let el = barGlow[i];
        if (!el) { el = barGlow[i] = document.createElement('div'); el.lit = 0; el.a = 0; pane.insertBefore(el, scanHead); }
        el.o = el.cp = ''; el.style.cssText = `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;border-radius:${b.h / 2}px;background:linear-gradient(90deg,${C_EMBER},${C_AMBER});opacity:${el.a};pointer-events:none;will-change:opacity,clip-path`;
      });
    }
    const home = () => [L.hx, L.hy];
    const perch = () => [L.px + W * S + 6, L.py];   // its spot on the piece's top edge nearest home (live.ts seatFor: all of it fits, nearest to where it comes from)
    const shotSpot = () => [L.px + L.pw / 3, L.py + 30 + (L.ph - 30) * .45];
    const thoughtSpot = (n) => { const b = L.blocks[n] || L.blocks[0]; return n === 0 ? [b.x + b.w * .28, b.y + b.h / 2] : [b.x + b.w / 2, b.y + b.h / 2]; };
    const pieceMid = () => [L.px + L.pw * .42, L.py + 40];

    /* ---------------- its state ---------------- */
    let clock = 0, rt = 0, DT = 1 / 60, today = false, gliding = false, peak = 0, anchor = home;
    const pos = pt(0, 0, .4, .86);   // where it stands: the middle of its shadow on an edge, DOM px (live.ts pos)
    const mood = { open: .9, smile: .25, arc: 0, heat: .12, pitch: 0, roll: 0, lift: 0, mouth: 0 };
    const MOODS = ['open', 'smile', 'pitch', 'roll', 'lift', 'mouth'];
    const st = { open: .9, smile: .25, arc: 0, heat: .12, pitch: 0, roll: 0, lift: 0, mouth: 0 };
    let held = .12, flashHeat = 0, lean = 0, leanY = 0, air = 0, airV = 0, wob = 0, wobV = 0, joyUntil = 0, wideUntil = 0;
    let blinkAt = 1.2, blink = 0, sacAt = 0, sac = [0, 0], lx = 0, ly = 0, bodyAim = 0;
    let lookFn = null, headOverride = null;
    const headYaw = sp(0, .16, .62), headLean = sp(0, .18, .64), turnS = sp(0, .3, .85);   // degrees: the lid's servo, its lean, the body's turn after it
    const nodS = sp(0, .2, .55), kickX = sp(0, .26, .6), rollK = sp(0, .24, .6), knobDip = sp(0, .1, .5);
    const hatch = { lift: sp(0, .2, .55), tilt: sp(0, .2, .55), open: 0 };
    const ant = { think: 0, tg: 0, blink: 0, pulse: sp(0, .25, 1) };
    /* v4, left alone. Z is what drowsiness and sleep do to it, each a value that eases to its target (ZT) at its rate (ZR, per second; a short fade under reduced motion):
       eyes (0 open, 1 a thin line), dim (the face and the antenna), sink (it settles lower and bows), stby (the standby LED), droop (the lid bows), lids (a slow blink). */
    const ZK = ['eyes', 'dim', 'sink', 'stby', 'droop', 'lids'];
    const Z = { eyes: 0, dim: 0, sink: 0, stby: 0, droop: 0, lids: 0 }, ZT = { eyes: 0, dim: 0, sink: 0, stby: 0, droop: 0, lids: 0 }, ZR = { eyes: 4, dim: 4, sink: 4, stby: 4, droop: 4, lids: 4 };
    const zTo = (k, t, rate) => { ZT[k] = t; ZR[k] = RM ? 10 : rate; };
    const zSet = (k, v) => { Z[k] = ZT[k] = v; };
    let phase = 'awake', ladT = 0, poked = false, ptrWake = false, dreamP = 0, sweepV = -1, glitch = 0;   // phase: awake | drowsy | asleep | waking
    const ptr = { x: null, y: 0, t: -9, near: false }, ptrLast = [330, 330], ZERO = [0, 0];   // the pointer over the pane (null when it left), and where it last was
    const lidTilt = sp(0, .14, .6);   // degrees: the lid knocked off level, sideways
    const bobOf = () => (RM ? 0 : Math.sin(clock * .42 * TAU) * .045 * U) * (1 - Z.sink * .85);
    const ptrFn = () => ptrLast, ptrOn = () => !RM && phase === 'awake' && ptr.x !== null && rt - ptr.t < 1.6;
    const gl = { t: -1, dur: .55, dir: 1, x: 0, y: 0 };   // the glint that runs across the glaze
    const lookAt = (fn) => { lookFn = typeof fn === 'function' || fn === null ? fn : () => fn; };
    const joy = (sec) => { joyUntil = rt + sec; };
    const blinkAntenna = (k = 1) => { ant.blink = Math.max(ant.blink, k); };
    const hop = (v) => { if (!RM) airV = Math.max(airV, v); };
    const nod = () => { if (RM) { blinkAntenna(.5); return; } nodS.push(260); hop(2.2); };
    function openHatch(liftPx = 6, deg = 34) { hatch.open = 1; hatch.lift.to(liftPx, { response: .18, damping: .5 }); hatch.tilt.to(deg, { response: .2, damping: .5 }); }
    function closeHatch() { hatch.open = 0; hatch.lift.to(0, { response: .14, damping: .75 }); hatch.tilt.to(0, { response: .15, damping: .75 }); }
    /** The lid on its seat: what goes past it is stopped there, with a little bounce: the click. */
    function seat(s, eps) {
      if (s.value < 0) { const v = -s.velocity; s.value = 0; s.velocity = v > 30 ? v * .2 : 0; if (v > 20 && eps) { knobDip.push(-Math.min(60, v * .25)); wobV -= Math.min(.25, v / 900); } return v; }
      return 0;
    }

    // live positions in the scene (y up), from the last frame's transforms
    const antTip = [0, 0, 0], mouthAt = [0, 0, 0], midAt = [0, 0, 0];
    const antRest = () => [antTip[0], antTip[1] + 7];   // a spark sitting on the antenna
    const stackSlot = (k) => [antTip[0] + stackOff * [.06, .35, 1][k], antTip[1] + 7 + k * 13];
    let stackOff = 0, stackV = 0, stackFall = false;
    const faceDom = () => [pos.x.value + kickX.value, pos.y.value - (MID + st.lift * U) * S + 4];

    /* ---------------- the bits: each frame, by what is happening to them ---------------- */
    function release(b) {   // from wherever it is, onto its ring: the angle it is at, its speed along the ring; the rest is an offset that springs away
      let best = 0, bd = Infinity;
      for (let j = 0; j < 48; j++) { const th = j / 48 * TAU; ringAt(b.ring, th, _v); const d = (_v.x - b.x) ** 2 + (_v.y - b.y) ** 2 + (_v.z - b.z) ** 2 * .3; if (d < bd) { bd = d; best = th; } }
      ringAt(b.ring, best, _v); ringAt(b.ring, best + .01, _w);
      const tx = (_w.x - _v.x) / .01, ty = (_w.y - _v.y) / .01, tl = Math.hypot(tx, ty) || 1, w0 = (b.vx * tx + b.vy * ty) / (tl * tl);
      let e0 = ((best - slotOf(b.ring)) / DEG) % 360; if (e0 > 30) e0 -= 360; if (e0 < -330) e0 += 360;
      b.e.set(e0); b.e.velocity = (w0 - OMEGA) / DEG; b.e.to(0, { response: .42 + Math.abs(e0) / 360 * .45, damping: .78 });
      b.off.x.set(b.x - _v.x); b.off.y.set(b.y - _v.y); b.off.x.to(0); b.off.y.to(0); b.off.x.velocity = b.vx - tx * w0; b.off.y.velocity = b.vy - ty * w0; b.offZ = b.z - _v.z;
      b.state = 'orbit'; b.locked = false;
    }
    /** A bit leaves for `goal()` (scene px) on a spring, from where it is at the speed it has. */
    function free(b, goal, response, damping, state = 'free') {
      b.p.x.set(b.x); b.p.y.set(b.y); b.p.x.velocity = b.vx; b.p.y.velocity = b.vy; b.p.x.to(b.x, { response, damping }); b.p.y.to(b.y, { response, damping });
      b.goal = goal; b.state = state;
    }
    /** Fired: straight and fast at (tx, ty) (scene px) in T seconds under true gravity, so it drops a little. */
    function fire(b, tx, ty, T, g) {
      b.fl = { x0: b.x, y0: b.y, vx: (tx - b.x) / T, vy: (ty - b.y + .5 * g * T * T) / T, t: 0, T, g, tx, ty };
      b.state = 'shot'; b.today = today; b.landed = false; b.zt = FRONT + 20; b.spk = .6;   // a flash of light at the hand as it goes
      for (const t of b.tails) { t.p.x.set(b.x); t.p.y.set(b.y); }
    }
    function stepBit(b, dt) {
      if (b.state === 'off') { b.el.visible = false; for (const t of b.tails) t.el.visible = false; return; }
      const ox = b.x, oy = b.y;
      step(b.kS, dt);
      b.zt = FRONT;
      switch (b.state) {
        case 'arrive': {   // it comes down onto the antenna and stops there with a little bounce
          const g = antRest(); b.p.x.to(g[0]); b.p.y.to(g[1]); step(b.p.x, dt); step(b.p.y, dt);
          if (b.p.y.value < g[1]) {
            const v = -b.p.y.velocity; b.p.y.value = g[1]; b.p.y.velocity = v > 25 ? v * .22 : 0;
            if (!b.touched && v > 0) { b.touched = true; blinkAntenna(1); knobDip.push(-Math.min(70, v * .12)); wideUntil = rt + .35; }
          }
          if (b.touched && Math.abs(b.p.y.velocity) < 15 && b.p.y.value - g[1] < .8) b.state = 'antenna';
          b.x = b.p.x.value; b.y = b.p.y.value; break;
        }
        case 'antenna': { const g = antRest(); b.x = g[0]; b.y = g[1]; break; }
        case 'stack': { const g = stackSlot(b.slot); b.x = g[0]; b.y = g[1]; break; }   // set: it is where its slot is, exactly
        case 'held': b.x = b.hand.wx + b.grab[0]; b.y = b.hand.wy + b.grab[1]; b.zt = b.hand.wz + 14; break;
        case 'free': case 'stow': {
          const g = b.goal(); b.p.x.to(g[0]); b.p.y.to(g[1]); step(b.p.x, dt); step(b.p.y, dt); b.x = b.p.x.value; b.y = b.p.y.value;
          if (b.state === 'stow') { b.zt = mouthAt[2]; if (Math.hypot(b.x - g[0], b.y - g[1]) < 4) b.kS.to(0, { response: .1, damping: 1 }); if (b.kS.value < 2) b.state = 'off'; }
          break;
        }
        case 'orbit': {
          step(b.e, dt); step(b.off.x, dt); step(b.off.y, dt); b.offZ *= Math.exp(-dt / .12);
          const th = slotOf(b.ring) + b.e.value * DEG; ringAt(b.ring, th, _v);
          b.x = _v.x + b.off.x.value; b.y = _v.y + b.off.y.value; b.z = _v.z + b.offZ; b.zS.set(b.z); b.th = th;
          if (!b.locked && Math.abs(b.e.value) < 1 && Math.abs(b.e.velocity) < 20) { b.locked = true; blinkAntenna(.4); }
          break;
        }
        case 'shot': {
          const f = b.fl; f.t = Math.min(f.T, f.t + dt);
          b.x = f.x0 + f.vx * f.t; b.y = f.y0 + f.vy * f.t - .5 * f.g * f.t * f.t; b.zt = FRONT + 20;
          if (f.t >= f.T) {
            b.x = f.tx; b.y = f.ty; b.landed = true; b.age = 0; b.spk = 1;
            api.hit(f.tx, -f.ty, f.vx, -(f.vy - f.g * f.T), 1.5);   // a crisp knock, at the speed it had just before (DOM: y down)
            if (b.today) { b.state = 'burst'; b.burst.set(0); b.burst.to(100); }
            else { b.state = 'landed'; b.kS.set(100); b.kS.push(900); b.kS.to(72, { response: .16, damping: .55 }); }
            if (b.onLand) b.onLand(b);
          }
          break;
        }
        case 'landed': b.age += dt; if (b.age > 2.2) b.state = 'off'; break;   // it stays on the spot and cools, then it is gone
        case 'burst': step(b.burst, dt); if (b.burst.settled(.5) && b.burst.value > 50) b.state = 'off'; break;   // today's: it bursts and is gone
        case 'rm': break;   // reduced motion: placed, it only fades
      }
      if (b.state === 'off') { b.el.visible = false; for (const t of b.tails) t.el.visible = false; return; }
      if (b.state !== 'orbit') { b.zS.to(b.zt); step(b.zS, dt); b.z = b.zS.value; }
      b.vx = dt > 0 ? (b.x - ox) / dt : 0; b.vy = dt > 0 ? (b.y - oy) / dt : 0;
      if (Math.hypot(b.vx, b.vy) > 4000) b.vx = b.vy = 0;   // a placement, not a speed
      b.a = ease(b.a, b.aT, 10, dt);
      // drawn: its head (bursting or cooling when it has landed) and, in flight and just after, the three that follow it
      let k = b.kS.value / 100, o = b.a;
      const m = b.el.material;
      if (b.state === 'burst') { const q = b.burst.value / 100; k *= 1 + (b === ember ? 1.6 : 1.8) * q; o *= 1 - q; m.color.setRGB(1, 1, 1); }
      else if (b.state === 'landed') { const c = Math.exp(-b.age / .45); m.color.setRGB(lerp(.62, 1, c), lerp(.5, 1, c), lerp(.98, 1, c)); o *= 1 - smooth((b.age - .9) / 1.3); }   // it cools from white-hot to the room's violet, then fades
      else m.color.setRGB(1, 1, 1);
      b.el.visible = true; b.el.position.set(b.x, b.y, b.z); b.el.scale.set(BOX * k, BOX * k, 1); m.opacity = o;
      const flying = b.state === 'shot' || b.state === 'burst' || b.state === 'landed';
      for (let i = 0; i < b.tails.length; i++) {
        const t = b.tails[i];
        if (!flying) { t.el.visible = false; t.p.x.set(b.x); t.p.y.set(b.y); continue; }
        t.p.x.to(b.x); t.p.y.to(b.y); step(t.p.x, dt); step(t.p.y, dt);
        let to = t.o * b.a;
        if (b.state === 'burst') to *= 1 - b.burst.value / 100; else if (b.state === 'landed') to *= Math.exp(-b.age / .07);
        t.el.visible = to > .01; t.el.position.set(t.p.x.value, t.p.y.value, b.z - 1 - i); t.el.scale.set(BOX * t.k, BOX * t.k, 1); t.el.material.opacity = to;
      }
    }

    /** A thing that glows is a light: it grows as the thing appears, leads a shot onto the card, and cools and fades with a landing. */
    function stepLight(b, dt) {
      const s = b.state;
      let I = 0, z = 62, x = b.x, y = -b.y, rate = 14;
      if (s === 'off') rate = 22;
      else {
        I = .22 * b.a * clamp(b.kS.value / 100, 0, 1);   // a thought on its ring: a faint wash on what is below
        if (s === 'shot') {   // its light runs ahead of it: on the card, at the spot and growing, a beat before the shot gets there
          const f = b.fl, t = Math.min(f.T, f.t + LEAD), p = (t / f.T) ** 2;
          x = f.x0 + f.vx * t; y = -(f.y0 + f.vy * t - .5 * f.g * t * t);
          I = lerp(.22, .9, p) * b.a; z = lerp(78, 18, p); rate = 45;
        } else if (s === 'landed') {   // the bead's own heat and fade (stepBit's c and o)
          const c = Math.exp(-b.age / .45);
          I = (.25 + .65 * c) * (1 - smooth((b.age - .9) / 1.3)) * b.a; z = 18 + 12 * (1 - c); rate = 40;   // 18 opening to 30: at less the pool hides under the ring and bracket
        } else if (s === 'burst') { const q = b.burst.value / 100; I = .9 * (1 - q) * b.a; z = 14 + 10 * q; rate = 40; }   // today's: it bursts and is gone, the light with it
      }
      const hot = b === ember || s === 'shot' || s === 'landed' || s === 'burst';
      if (hot !== b.hot) { b.hot = hot; b.lt.color(hot ? HOT : COOL); }
      b.spk *= Math.exp(-dt / .08);   // the muzzle flash and the impact: a spike that falls away at once
      b.li = ease(b.li, I, rate, dt); b.lz = ease(b.lz, z, rate, dt);
      b.lt.set(x, y, b.lz, Math.min(1, b.li + .35 * b.spk) * IZ(b.lz));
    }

    /* ---------------- the body, each frame (drive.ts, then manner.ts, then floating.ts draws it) ---------------- */
    function aim(p) { const f = faceDom(); return [clamp((p[0] - f[0]) / 240, -1, 1), clamp((f[1] - p[1]) / 240, -1, 1), (p[0] - f[0]) / 150]; }
    function stepBody(dt) {
      // the mood, damped toward (drive.ts RATE 8, the heat at 3)
      for (const k of MOODS) st[k] = RM ? ease(st[k], mood[k], 10, dt) : damp(st[k], mood[k], 8, dt);   // reduced motion: a short fade, not a jump
      for (const k of ZK) Z[k] = ease(Z[k], ZT[k], ZR[k], dt);
      dreamP *= Math.exp(-dt / .14);
      st.arc = damp(st.arc, rt < joyUntil ? 1 : mood.arc, 14, dt);
      st.heat = damp(st.heat, mood.heat, 3, dt);
      flashHeat = Math.max(0, flashHeat - dt * 2.5);
      held = Math.max(st.heat + flashHeat * .45, held - dt / 1);   // manner: the heat it has is kept for a while
      const h = clamp(.02 + .55 * held, 0, 1) * (1 - .6 * Z.dim);
      // blinks and glances (drive.ts)
      if (rt > blinkAt) { blink = .16; blinkAt = rt + 2.2 + Math.random() * 4; }
      blink = Math.max(0, blink - dt);
      if (rt > sacAt) { sac = Math.random() < .35 ? [0, 0] : [(Math.random() - .5) * 1.3, (Math.random() - .5) * .6]; sacAt = rt + 1.4 + Math.random() * 3; }
      const eff = lookFn || (headOverride === null && ptrOn() ? ptrFn : null);   // v4: in any scene the pointer may draw a look, when nothing else does
      let want = RM || Z.eyes > .5 ? ZERO : sac, raw = 0;
      if (eff) { const a = aim(eff()); want = [a[0], a[1]]; raw = a[2]; }
      else if (headOverride !== null) want = [headOverride / 62 * .9, 0];
      lx = damp(lx, want[0], 16, dt); ly = damp(ly, want[1], 16, dt);   // a robot's eyes: quicker than drive.ts's 9
      // the head: the lid turns first, on its servo; the body comes after it, a beat late
      headYaw.to(headOverride !== null ? headOverride : eff ? clamp(raw, -1, 1) * 62 : 0);
      headLean.to(headOverride !== null ? 9 * Math.min(1, Math.abs(headOverride) / 40) : eff ? clamp(9 * Math.abs(want[0]) - 10 * want[1], -9, 12) : 0);
      servo(headYaw, dt, .4); servo(headLean, dt, .3);
      bodyAim = damp(bodyAim, headYaw.value, 6, dt);
      turnS.to(bodyAim * .4); step(turnS, dt);
      // a hop and the squash spring: under-damped and short, then still (no jelly)
      if (air > 0 || airV !== 0) {
        airV -= G_HOP * dt; air += airV * dt;
        if (air <= 0) { if (airV < -1) wobV -= clamp(-airV * .3, .4, 2); air = 0; airV = 0; }
      }
      wobV += (-90 * wob - 11.8 * wobV) * dt; wob += wobV * dt;
      if (RM || (Math.abs(wob) < .006 && Math.abs(wobV) < .08)) wob = wobV = 0;
      const vx = gliding ? pos.x.velocity : 0, vy = gliding ? pos.y.velocity : 0, speed = Math.hypot(vx, vy);
      lean = damp(lean, clamp(-vx / 1100, -.4, .4), 10, dt); leanY = damp(leanY, clamp(vy / 2600, -.16, .16), 10, dt);
      step(nodS, dt); step(kickX, dt); step(rollK, dt); servo(knobDip, dt, .1); servo(lidTilt, dt, .2);
      step(hatch.lift, dt); step(hatch.tilt, dt); seat(hatch.lift, true); seat(hatch.tilt, false);
      // the frame, in Bisque's manner
      const t = clock, bob = bobOf();
      const hopU = air * U * .6, lift = st.lift * U + hopU - Z.sink * .14 * U;   // v4: asleep it settles lower
      const squash = (wob + Math.min(.8, speed / 1800) * .8) * .7;
      const sy = (1 + clamp(squash, -.5, .8) * .14 * .65 + (RM ? 0 : Math.sin(t * 2.4) * .01)) * (1 - .045 * Z.sink), sx = 1 / Math.sqrt(sy);
      const gj = glitch > 0 ? (glitch--, 1) : 0;   // v4: a frame of jitter, the recalibration's glitch
      const pitch = st.pitch - ly * .2 + leanY + nodS.value * DEG * .45 + Z.sink * .1 + Z.droop * .08;
      const roll = (st.roll + lean + (RM ? 0 : Math.sin(t * .7) * .02)) * .45 + .16 * lx + rollK.value * DEG + (gj ? (Math.random() - .5) * .09 : 0);
      const turn = turnS.value * DEG + (RM ? 0 : Math.sin(t * TAU * .07) * .13);
      root.position.set(pos.x.value + kickX.value + (gj ? (Math.random() - .5) * 6 : 0), -pos.y.value, 0);
      body.scale.set(sx, sy, sx); body.position.y = lift + bob; body.rotation.set(pitch, 0, roll);
      object.rotation.y = turn;
      lidYaw.rotation.y = headYaw.value * DEG - turn;   // the lid keeps its own heading while the body turns under it
      const tip = headLean.value + nodS.value * .9 + Z.droop * 16 + Z.sink * 5;   // v4: and its lid bows   // degrees: + tips it toward where it looks (on its near rim); - tips it back (on the hatch's hinge)
      lidYaw.rotation.z = lidTilt.value * DEG;   // v4: knocked off level, it tips about the rim opposite the side that lifts (the pivot turns with the lid's heading)
      { const lta = lidTilt.value * DEG, ltx = -Math.sign(lta) * RIM * (1 - Math.cos(lta)), yw = lidYaw.rotation.y; lidYaw.position.set(ltx * Math.cos(yw), SEAT + RIM * Math.abs(Math.sin(lta)), -ltx * Math.sin(yw)); }
      lidLean.rotation.x = Math.max(0, tip) * DEG;
      lidHinge.rotation.x = -(hatch.tilt.value + Math.max(0, -tip)) * DEG;
      lid.position.y = -SEAT + hatch.lift.value / S + hopU * .2;   // bodies.ts: the lid pops with a hop
      knob.position.y = 1.09 + knobDip.value / S * .5;
      // the face (manner: smile +.06)
      const eyesK = sweepV >= 0 ? 0 : Z.eyes;   // (during the boot scan the face draws the open eyes itself)
      fs.open = st.open * (rt < wideUntil ? 1.18 : 1) * (1 - (blink > 0 ? Math.sin(Math.PI * (1 - blink / .16)) : 0)) * (1 - eyesK) * (1 - Z.lids) * (gj ? .25 + Math.random() * .9 : 1);
      fs.flat = Z.eyes > .015 || Z.lids > .015 || sweepV >= 0 ? 1 : 0; fs.dim = clamp(Z.dim * (1 - dreamP), 0, 1); fs.sweep = sweepV;
      fs.look[0] = lx + (gj ? (Math.random() - .5) * 1.2 : 0); fs.look[1] = ly; fs.arc = st.arc; fs.smile = clamp(st.smile + .06 + st.arc * .4, -1, 1); fs.mouth = st.mouth; fs.heat = clamp(h + dreamP * .35, 0, 1);
      paintFace();
      heatCol(.06 + h * .86, lineMat.color);
      // its shadow, the glow on the edge, the halo (stage.ts)
      const airK = (lift + MID) / K, gx = pos.x.value + kickX.value, gy = -pos.y.value;
      const sd = (2.9 - airK * .45) * K * S;
      shadow.position.set(gx, gy, -500); shadow.scale.set(sd, sd * .215, 1); shadow.material.opacity = .6 * clamp(1.5 - airK * .45, .3, 1);
      const fd = (3.4 + h) * K * S; floorGlow.position.set(gx, gy, -499); floorGlow.scale.set(fd, fd * .215, 1); floorGlow.material.opacity = h * h * .5;
      halo.position.set(gx, gy + (MID + lift) * S, -400); halo.scale.setScalar(5 * K * S); halo.material.opacity = h * h * .3;
      // the mouth glows in the heat while the hatch is open
      heatCol(.5, _c); mouthMat.color.setRGB(.04, .035, .05).lerp(_c, clamp(hatch.lift.value / 6, 0, 1) * .55);
      return lift + bob;
    }

    /** The hands, on their servos (floating.ts places them: x, y + lift + bob · .6, z; the tip turned out and up). */
    function stepHands(dt, lift, bob) {
      const w = W, u = U;
      for (const h of hands) {
        let tx, ty, tz;
        if (h.world) {   // a point in the scene: brought into its turned frame
          const p = h.world(); object.worldToLocal(_v.set(p[0], p[1], p[2] == null ? h.wz : p[2]));
          tx = _v.x * S; ty = (_v.y - lift - bob * .6) * S; tz = _v.z * S;
        } else {
          let p = POSE[h.pose][h.i];
          if (h.aim) {   // drive.ts pointAt: one hand reaches along the direction, 1.85 half-widths out
            const f = faceDom(), a = h.aim(), dx = a[0] - f[0], dy = f[1] - a[1], n = Math.hypot(dx, dy) || 1;
            p = [dx / n * 1.85, dy / n * 1.85 + .15, .32];
          }
          tx = p[0] * w * REACH * S; ty = p[1] * u * S; tz = p[2] * w * S;
        }
        h.x.to(tx + h.off[0], HAND); h.y.to(ty + h.off[1], HAND); h.z.to(tz + h.off[2], HAND);
        servo(h.x, dt, .45); servo(h.y, dt, .45); servo(h.z, dt, .45);
        const x = h.x.value / S, y = h.y.value / S, z = h.z.value / S;
        h.g.position.set(x, y + lift + bob * .6, z);
        h.rz = h.side * Math.atan2(y / u + .1, h.side * x / w) * .8;
        servo(h.rot, dt, .5); servo(h.flex, dt, .6);   // v4: a wrist turn and a flex, the servo test
        h.g.rotation.z = h.rz + h.rot.value * DEG; const fx = 1 + h.flex.value / 100; h.g.scale.set(fx, 1 / Math.sqrt(fx), 1 / Math.sqrt(fx));
        h.g.updateMatrixWorld(true); h.g.getWorldPosition(_v); h.wx = _v.x; h.wy = _v.y; h.wz = _v.z;
      }
    }
    /** Just past a hand's glaze tip, where it holds what it is about to throw (scene px). */
    const tipOf = (h) => { const a = h.rz, s = h.side; return [h.wx + s * Math.cos(a) * 15, h.wy + s * Math.sin(a) * 15, h.wz + 14]; };

    /* ---------------- the antenna light ---------------- */
    const knobLt = api.light(C_KNOB), eyeLt = api.light(C_EYES);   // the knob's blink and the eyes light what is near them
    function stepAntenna(dt) {
      ant.tg = ease(ant.tg, ant.think, 3, dt);
      ant.blink *= Math.exp(-dt / .14); step(ant.pulse, dt);
      const breathing = ant.tg * (.42 + (RM ? 0 : .16 * Math.sin(clock * TAU * .8)));
      const seek = clamp(Math.abs(headYaw.value - turnS.value) / 45, 0, 1) * .3;   // a head turned from its body: the lens is on, dimly (a sensor in use)
      const p = ant.pulse.value / 100, dimA = 1 - .6 * Z.dim;   // v4: drowsy, the antenna dims; asleep it is a standby LED that breathes (3 s) and blinks in a dream
      const stby = Z.stby * (RM ? .12 : .05 + .2 * (.5 - .5 * Math.cos(TAU * clock / 3)));
      const lvl = Math.max(breathing * dimA, ant.blink * (1 - .3 * Z.dim), p * dimA, seek * dimA, stby);
      heatCol(ant.blink > breathing ? .5 + .5 * ant.blink : .62 + .2 * p, _c);
      knobMat.emissive.copy(_c); knobMat.emissiveIntensity = lvl * 2.4;
      knob.getWorldPosition(_v); antGlow.position.set(_v.x, _v.y, _v.z + 30);
      knobLt.set(_v.x, -_v.y, 46, lvl * .9 * IZ(46));   // a blink is a brief flash on what is under it
      antGlow.material.color.copy(_c); antGlow.material.opacity = lvl * .7; antGlow.scale.setScalar(14 + 30 * lvl);
      knob.localToWorld(_v.set(0, .14, 0)); antTip[0] = _v.x; antTip[1] = _v.y; antTip[2] = _v.z;
      shell.localToWorld(_v.set(0, .9, 0)); mouthAt[0] = _v.x; mouthAt[1] = _v.y; mouthAt[2] = _v.z;
      object.getWorldPosition(_v); midAt[0] = _v.x; midAt[1] = _v.y + body.position.y * S; midAt[2] = _v.z;
      eyeLt.set(midAt[0] + lx * 6, -(midAt[1] + 4 - ly * 3), 56, ((.1 + .6 * fs.heat) * clamp((fs.open + (fs.flat ? .12 : 0)) / .9, 0, 1.2) + dreamP * .3) * IZ(56));   // the eyes glow as the face does: faint at rest, up while it thinks, dipped by a blink
    }

    /** v4: the glint runs once across the glaze, a streak that leans with its direction; its light falls faintly on what is under it. */
    const glintLt = api.light(HOT);
    function stepGlint() {
      if (gl.t < 0) return;
      gl.t += DT / gl.dur;
      if (gl.t >= 1) { gl.t = -1; glint.visible = false; glintLt.off(); return; }
      const t = gl.t, a = Math.sin(Math.PI * t);
      gl.x = midAt[0] + gl.dir * (-.62 + 1.24 * t) * S; gl.y = midAt[1] + (.36 + .44 * a) * S;
      glint.visible = true; glint.position.set(gl.x, gl.y, midAt[2] + .9 * S); glint.scale.set(11, 34, 1); glint.material.rotation = -gl.dir * .45; glint.material.opacity = a * .95;
      glintLt.set(gl.x, -gl.y, 70, a * .25 * IZ(70));
    }

    /* ---------------- the orbits and the scan, each frame ---------------- */
    function stepRings(dt) {
      ringC.x.to(midAt[0]); ringC.y.to(midAt[1]);
      if (!ringSet) { ringC.x.set(midAt[0]); ringC.y.set(midAt[1]); ringSet = true; }
      step(ringC.x, dt); step(ringC.y, dt);
      ringObj.position.set(ringC.x.value, ringC.y.value, midAt[2]); ringObj.updateMatrixWorld(true);
      RINGS.forEach((r, i) => {
        const b = sparks.find((s) => s.ring === i && s.state === 'orbit');
        r.a0 = ease(r.a0, b ? (b.locked ? .5 : .3) : 0, b ? 6 : 4, dt);
        r.line.visible = r.a0 > .01; r.mat.uniforms.uA.value = r.a0 * (b ? b.a : 1);
        if (b) { r.mat.uniforms.uHead.value = ((b.th % TAU) + TAU) % TAU; r.mat.uniforms.uTail.value = RM ? 0 : 1; }
      });
    }
    let ringSet = false;
    function stepScan(dt) {
      step(scan.x, dt);
      scan.a = ease(scan.a, scan.on ? 1 : 0, scan.on ? 20 : 8, dt);
      const b = L.bars[scan.bar];
      const ho = (scan.a * (b ? 1 : 0)).toFixed(3);
      if (b && +ho > 0) scanHead.style.transform = `translate3d(${scan.x.value.toFixed(1)}px,${(b.y + b.h / 2).toFixed(1)}px,0)`;
      if (ho !== scanHead.o) scanHead.style.opacity = scanHead.o = ho;
      scanLt.set(scan.x.value, b ? b.y + b.h / 2 : 0, 16, scan.a * (b ? .6 : 0) * IZ(16));   // a small bright pool that rides the scan along the bar
      barGlow.forEach((el, i) => {
        const bb = L.bars[i]; if (!bb) return;
        if (i === scan.bar && scan.on) { el.lit = clamp((scan.x.value - bb.x) / bb.w, 0, 1); el.a = ease(el.a, .85, 24, dt); el.hold = .25; }
        else if ((el.hold = (el.hold || 0) - dt) < 0) el.a = ease(el.a, 0, 2.2, dt);   // it stays lit a moment, then goes out
        const o = el.a < .002 ? '0' : el.a.toFixed(3), cp = `inset(0 ${((1 - el.lit) * 100).toFixed(1)}% 0 0 round ${bb.h / 2}px)`;   // written only when it changes
        if (o !== el.o) el.style.opacity = el.o = o;
        if (cp !== el.cp) el.style.clipPath = el.cp = cp;
      });
    }

    /* ---------------- what it does: a scene is a generator, stepped once a frame; it looks at the scene asked for only where nothing is in flight ---------------- */
    let want = 'rest', current = null, thinkN = 0;
    function* wait(sec, brk) { let t = 0; while (t < sec) { if (brk && want !== current) return false; yield; t += DT; } return true; }
    function* until(ok, max) { let t = 0; while (!ok() && t < max) { yield; t += DT; } }
    /** Until hand h is where it was just sent (one frame first: its servo takes the new target in the next frame). */
    function* reach(h, eps, max) { yield; yield* until(() => handNear(h, eps), max); }
    const say = (t) => api.caption(t);
    const calm = () => { lookAt(null); headOverride = null; handsTo('rest'); mood.heat = .12; mood.arc = 0; mood.smile = .25; mood.open = .9; mood.pitch = 0; mood.lift = 0; ant.think = 0; };
    const live = () => sparks.filter((s) => s.state !== 'off' && s.state !== 'landed' && s.state !== 'burst' && s.state !== 'shot');

    /** A glide (live.ts glideTo): it looks first (the lid, then the body), tucks its hands, unlatches its lid, goes on the position spring, and lands crisply. */
    function* glide(to, then) {
      const t = to();
      lookAt(() => [t[0], t[1] - 70]);
      yield* wait(.3);
      handsTo('tuck'); hatch.lift.to(2.4, { response: .12, damping: .6 });
      yield* wait(.14);
      const dist = Math.hypot(t[0] - pos.x.value, t[1] - pos.y.value), response = clamp(.3 + dist / 2600, .3, .62);
      pos.x.to(t[0], { response, damping: .72 }); pos.y.to(t[1], { response, damping: .72 });   // live.ts: .86; a little less, for one small overshoot
      gliding = true; peak = 0; anchor = to;
      yield* until(() => !gliding, 3);
      closeHatch();   // the lid clicks down
      handsTo(then || 'rest');
    }
    function arrive() {
      gliding = false; const t = anchor(); pos.x.set(t[0]); pos.y.set(t[1]);
      wobV -= clamp(peak / 650, .35, 3);   // drive.ts land(): a squash as big as the speed it came in at
      api.hit(t[0], t[1] + 6, 0, clamp(peak * .22 + 80, 0, 500), 2.5);   // the cushion of its hover: a soft press on the card it lands on
    }

    /** A thought lands at the antenna with a blink; a hand takes it and sets it on its own ring. */
    function* thought(i) {
      const s = sparks[i], side = i % 2 ? -1 : 1, h = hands[side < 0 ? 0 : 1], r = RINGS[i];
      const g = antRest();
      s.ring = i; s.landed = false; s.x = g[0] + side * 6; s.y = g[1] + 74; s.z = FRONT; s.zS.set(FRONT); s.vx = 0; s.vy = 0; s.a = s.aT = 1; s.touched = false;
      s.kS.set(0); s.kS.to(100, { response: .14, damping: .75 });
      free(s, antRest, .2, .62, 'arrive');
      lookAt(() => toDom(s));
      yield* until(() => s.state === 'antenna', 1.4);
      yield* wait(.1);
      h.world = () => { const a = antRest(); return [a[0] + side * 15, a[1] - 2, antTip[2] + 4]; };
      yield* reach(h, 1.2, .6);
      s.hand = h; s.grab = [s.x - h.wx, s.y - h.wy]; s.state = 'held';
      yield* wait(.05);
      // out to where its ring is furthest to that side, and set on it
      const th = r.side[side < 0 ? 0 : 1];
      h.world = () => { ringAt(i, th, _w); return [_w.x - s.grab[0], _w.y - s.grab[1], _w.z - 14]; };
      yield* reach(h, 1.5, .7);
      release(s);
      h.world = null; h.pose = 'ready';
      yield* wait(.25);
      lookAt(() => toDom(s));
    }
    const toDom = (b) => [b.x, -b.y];

    /** The scan: the lid turns down to the earlier answers and the eyes sweep each in turn; each lights as the scan passes. */
    function* scanAnswers() {
      say('Thinking: it scans your earlier answers');
      for (let i = 0; i < L.bars.length; i++) {
        const b = L.bars[i];
        scan.bar = i; scan.x.set(b.x); scan.on = true;
        lookAt(() => [scan.x.value, b.y + b.h / 2]);
        yield* wait(i ? .1 : .22);   // a saccade to its start, a beat
        scan.x.to(b.x + b.w, { response: .3, damping: 1 });
        yield* until(() => scan.x.value > b.x + b.w - 4, .8);
        scan.on = false; blinkAntenna(.35);
      }
      scan.bar = -1;
    }

    /** The stack: the thoughts set precisely over the hatch, dead still; then a tiny wobble, corrected with a servo twitch. */
    function* stackThoughts() {
      say('Thinking: it stacks its thoughts over its hatch');
      const on = sparks.filter((s) => s.state === 'orbit');
      lookAt(() => { const a = stackSlot(1); return [a[0], -a[1]]; });
      stackOff = 0; stackV = 0; stackFall = false;
      for (let k = 0; k < on.length; k++) { const s = on[k], kk = k; free(s, () => stackSlot(kk), .19, .68); yield* wait(.13); }
      yield* until(() => on.every((s, k) => Math.hypot(s.x - stackSlot(k)[0], s.y - stackSlot(k)[1]) < .8), 1);
      on.forEach((s, k) => { s.state = 'stack'; s.slot = k; });
      blinkAntenna(.5);
      yield* wait(.6);                       // dead still
      stackOff = (Math.random() < .5 ? -1 : 1) * .7; stackFall = true;   // the top one starts to go, and goes faster as it goes (it is balanced on a point)
      yield* until(() => Math.abs(stackOff) > 4.2, 1.4);
      stackFall = false;
      // the servo twitch: the lid jolts against it, the antenna blinks, and the stack is straight again in a frame or two
      rollK.push(-Math.sign(stackOff) * 90); headYaw.push(-Math.sign(stackOff) * 260); blinkAntenna(.8);
      const tw = sp(stackOff, .07, .5); while (Math.abs(tw.value) > .02 || Math.abs(tw.velocity) > .5) { tw.to(0); step(tw, DT); stackOff = tw.value; yield; } stackOff = 0;
      joy(.3);
      yield* wait(.4);
      lookAt(null);
      for (const s of on) { release(s); yield* wait(.08); }
      yield* wait(.2);
      lookAt(() => toDom(sparks[2].state === 'orbit' ? sparks[2] : sparks[0]));
    }

    /** One shot: the lid aims, a hand points, a beat, then straight and fast, with a little recoil; it lands with a mark that stays and fades. */
    function* shootAt(b, spot, then, volley) {
      const h = hands[1], k = markFor(spot[0], spot[1]);
      lookAt(spot);
      if (!today) markAim(k);
      h.world = null; h.aim = () => spot;
      if (b.state !== 'held') {
        free(b, () => tipOf(h), .13, .7);
        yield;
        yield* until(() => { const t = tipOf(h); return Math.hypot(b.x - t[0], b.y - t[1]) < 1.6 && handNear(h, 2); }, .55);
        b.hand = h; b.grab = [b.x - h.wx, b.y - h.wy]; b.state = 'held';
      }
      yield* wait(.12);                       // aimed: a beat
      const dx = spot[0] - (b.x), dy = -spot[1] - b.y, n = Math.hypot(dx, dy) || 1;
      h.off[0] = -dx / n * 5; h.off[1] = -dy / n * 5;   // the hand draws back a hair
      yield* wait(.09);
      const T = clamp(n / 820, .22, .4);
      b.onLand = (x) => {
        if (!x.today) markHit(k);
        joy(.32); blinkAntenna(.9); flashHeat = .6;
        if (then) then();
      };
      fire(b, spot[0], -spot[1], T, G_SPARK);
      // recoil: the hand kicks back, the body gives a little, the lid ticks; a flash at the hand
      h.off[0] = 0; h.off[1] = 0; h.x.push(-dx / n * 380); h.y.push(-dy / n * 380);
      kickX.push(-dx / n * 70); rollK.push(dx / n * 70); headYaw.push(-dx / n * 120); wobV -= .25;
      flash.position.set(b.x, b.y, FRONT + 40); flashA = 1;
      if (volley) { yield* wait(.2); return; }
      yield* until(() => b.landed, T + .3);
      yield* wait(.14);
    }

    /** The thoughts it still has go into it: the hatch opens, each goes in, the lid clicks shut (a wait cut short). */
    function* stow() {
      const left = live();
      if (!left.length) { calm(); return; }
      lookAt(() => [mouthAt[0], -mouthAt[1] - 20]);
      openHatch(7, 26);
      yield* wait(.12);
      for (const s of left) { free(s, () => [mouthAt[0], mouthAt[1] + 2], .17, .75, 'stow'); yield* wait(.1); }
      yield* until(() => left.every((s) => s.state === 'off'), 1.2);
      left.forEach((s) => { s.state = 'off'; });
      closeHatch(); calm();
      yield* wait(.25);
    }

    /* ---------------- the scenes ---------------- */
    function* rest() {
      say('At rest');
      calm();
      if (RM) { while (want === current) yield; return; }
      if (!(yield* wait(1.2, true))) return;
      const fidgets = [lookAround, pulse, tapLid];
      for (let i = 0; want === current; i++) {
        yield* fidgets[i % 3]();
        say('At rest');
        if (!(yield* wait(rnd(2, 2.8), true))) return;
      }
    }
    function* lookAround() {
      say('At rest: it looks around');
      for (const [deg, sec] of [[-50, .6], [44, .7], [0, .25]]) { headOverride = deg; if (!(yield* wait(sec, true))) break; }   // a fidget gives way at once to a scene asked for
      headOverride = null;
    }
    function* pulse() {
      say('At rest: its antenna light pulses once');
      lookAt(() => [antTip[0], -antTip[1] - 10]);
      ant.pulse.to(100, { response: .22, damping: 1 }); yield* wait(.38, true);
      ant.pulse.to(0, { response: .6, damping: 1 }); yield* wait(.5, true);
      lookAt(null);
    }
    function* tapLid() {
      say('At rest: it checks its lid with a tap');
      const h = hands[1];
      lookAt(() => [h.wx, -h.wy]);
      const over = () => [mouthAt[0] + 14, mouthAt[1] + 19, mouthAt[2] + 8];   // just over the lid; a tap brings it down onto it
      h.world = over;
      yield* reach(h, 1, .6);
      for (let n = 0; n < 2 && want === current; n++) {
        h.off[1] = -6; yield* until(() => h.y.value <= h.y.target + .3 || h.y.velocity > 0, .2);
        knobDip.push(-28); blinkAntenna(.45);   // tap: the lid ticks
        h.off[1] = 0; yield* wait(.16);
      }
      yield* wait(.1);
      h.world = null; lookAt(null);
      yield* wait(.2);
      joy(.25);
    }

    function* think() {
      const long = thinkN++ % 2 === 1;
      mood.heat = 1; mood.smile = .15; ant.think = 1; headOverride = null;
      handsTo('ready');
      if (RM) {   // still: it stands at home with its hands up, and the thoughts fade in on their rings, then at the page
        say('Thinking: Studio reads your answer');
        for (let i = 0; i < 3; i++) {
          if (!(yield* wait(i ? 2.4 : 1, true))) break;
          const s = sparks[i]; s.ring = i; ringAt(i, slotOf(i) + .6, _v); s.x = _v.x; s.y = _v.y; s.z = _v.z; s.zS.set(_v.z); s.kS.set(100); s.a = 0; s.aT = 1; s.state = 'rm';
          say(['Thinking: one thought so far', 'Thinking: two thoughts so far', 'Thinking: three thoughts'][i]);
        }
        if (want === current && (yield* wait(2, true))) {
          say('Studio starts writing: its thoughts go to the page');
          sparks.forEach((s, i) => { s.aT = 0; const p = thoughtSpot(i), k = markFor(p[0], p[1]); markHit(k); });
          yield* wait(2.4);
        }
        sparks.forEach((s) => { s.aT = 0; }); yield* wait(.4); sparks.forEach((s) => { s.state = 'off'; });
        calm(); say('Thinking done: back to calm');
        yield* wait(2.5, true);
        return;
      }
      say('Thinking: Studio reads your answer');
      yield* wait(.3);
      yield* thought(0); say('Thinking: one thought so far');
      if (!(yield* wait(.45, true))) return yield* stow();
      yield* thought(1); say('Thinking: two thoughts so far');
      if (!(yield* wait(.15, true))) return yield* stow();
      yield* scanAnswers();
      if (want !== current) return yield* stow();
      yield* thought(2); say('Thinking: three thoughts');
      if (!(yield* wait(.3, true))) return yield* stow();
      yield* stackThoughts();
      if (want !== current) return yield* stow();
      if (long) {
        say('A longer wait: a trip to the Bookings page, its thoughts in tow');
        yield* glide(perch, 'ready');
        lookAt(pieceMid); yield* wait(.5); nod(); yield* wait(.9);
        yield* glide(home, 'ready');
        if (want !== current) return yield* stow();
        lookAt(() => toDom(sparks[0]));
      }
      say('Studio starts writing: it fires its thoughts at the page');
      const order = [2, 1, 0];
      for (let n = 0; n < 3; n++) { const s = sparks[order[n]]; if (s.state !== 'orbit') continue; yield* shootAt(s, thoughtSpot(n), null, n < 2); }
      yield* until(() => sparks.every((s) => s.state === 'off' || s.landed), 1);
      yield* wait(.3);
      calm(); say('Thinking done: back to calm');
      yield* wait(3.2, true);   // a cycle of about 13.5 s: "Play everything" moves on during the calm
    }

    function* move() {
      mood.heat = .3; headOverride = null;
      if (RM) { say('Trip to the Bookings page (reduced motion: it stays home and looks)'); handsTo('rest'); lookAt(pieceMid); while (want === current) yield; calm(); return; }
      say('Trip to the Bookings page');
      yield* glide(perch);
      say('On the Bookings page: a look, and a nod');
      lookAt(pieceMid); yield* wait(.45); nod(); yield* wait(.95);
      say('Back home');
      yield* glide(home);
      lookAt(null); mood.heat = .12;
      yield* wait(3.2, true);
    }

    function* shoot() {
      mood.heat = .42; headOverride = null;
      const spot = shotSpot();
      if (RM) {
        say('The shot (reduced motion: it points, and the mark fades in and out)');
        hands[1].aim = () => spot; lookAt(spot);
        yield* wait(.6, true); markHit(markFor(spot[0], spot[1]));
        yield* wait(3, true); calm(); yield* wait(.5, true);
        return;
      }
      say('The shot: it aims at the Bookings page');
      lookAt(spot);
      yield* wait(.2);
      // the hatch pops, the ember comes out, and the right hand catches it
      const h = hands[1], b = ember;
      openHatch(6, 30);
      yield* wait(.08);
      b.x = mouthAt[0]; b.y = mouthAt[1]; b.z = mouthAt[2]; b.zS.set(b.z); b.a = b.aT = 1; b.kS.set(100);
      const cx = mouthAt[0] + 30, cy = mouthAt[1] + 30, T = .3;
      b.fl = { x0: b.x, y0: b.y, vx: (cx - b.x) / T, vy: (cy - b.y + .5 * G_SPARK * T * T) / T, t: 0, T, g: G_SPARK, tx: cx, ty: cy };
      b.state = 'pop';
      h.world = () => [cx + 14, cy - 4, mouthAt[2] + 6];
      yield* until(() => b.state === 'popped', .6);
      b.hand = h; b.grab = [b.x - h.wx, b.y - h.wy]; b.state = 'held'; h.y.push(-90);   // caught: the hand gives a little
      closeHatch();
      yield* wait(.12);
      h.world = null;
      yield* shootAt(b, spot, () => { say('Hit: the mark stays a moment, then fades'); hop(2.6); });
      yield* wait(.25);
      handsTo('rest'); lookAt(spot);
      yield* wait(.7);
      lookAt(null);
      yield* wait(1.2, true);
    }
    // the ember's pop out of the hatch: a ballistic arc to the hand
    const stepPop = (b, dt) => {
      if (b.state !== 'pop') return;
      const f = b.fl; f.t = Math.min(f.T, f.t + dt);
      b.x = f.x0 + f.vx * f.t; b.y = f.y0 + f.vy * f.t - .5 * f.g * f.t * f.t;
      b.zS.to(FRONT); step(b.zS, dt); b.z = b.zS.value;
      if (f.t >= f.T) b.state = 'popped';
      b.el.visible = true; b.el.position.set(b.x, b.y, b.z); b.el.scale.set(BOX, BOX, 1); b.el.material.opacity = 1; b.el.material.color.setRGB(1, 1, 1);
    };

    /* ================= v4: left alone =================
       The ladder (scene "alone", on the prototype's clock; the product's is in the report): calm about 3 s, then emotes one at a time with calm between (4.5 to 7 s apart),
       drowsy at about 20 s, standby at about 25 s, which stays until the pointer moves near it. A wake-up is its own: a boot from standby, a start from drowsy. */
    const DROWSY_AT = 20;
    const SNAP = { response: .1, damping: .62 }, SNAPQ = { response: .08, damping: .7 };   // a servo that goes there and stops: the wrist, the lid
    const M_SCENE = 1, M_EMOTE = 2, M_WAKE = 4, M_ALL = 7;
    let emoteReq = -1, nextI = 0, again = false;
    /** What should cut what it is doing: the scene changed (or "Left alone" pressed again), the button asked for an emote, the pointer came near a sleeper. */
    const ev = (mask) => (mask & M_SCENE && want !== current ? 'scene' : mask & M_SCENE && again ? 'again' : mask & M_EMOTE && emoteReq >= 0 ? 'emote' : mask & M_WAKE && ptrWake ? 'wake' : null);
    function* napEv(sec, mask) { for (let t = 0; t < sec; t += DT) { const e = ev(mask); if (e) return e; yield; } return null; }
    /** Steps generator g one frame at a time; an event cuts it (its finally and everything it set are put right by whoever called). */
    function* runG(g, mask) { for (;;) { const e = ev(mask); if (e) { g.return(); return e; } if (g.next().done) return null; yield; } }
    const esay = (t) => say((current === 'alone' ? 'Left alone: it ' : 'Emote: it ') + t);
    const sgn = () => (Math.random() < .5 ? -1 : 1);
    const handOf = (s) => hands[s < 0 ? 0 : 1];
    const watch = (h) => lookAt(() => [h.wx, -h.wy]);
    /** A point near its middle, in radii (x right, y up, z toward you): where a hand goes, one array reused each frame. */
    const at = (x, y, z) => { const o = [0, 0, 0]; return () => { o[0] = midAt[0] + x * S; o[1] = midAt[1] + y * S; o[2] = z * S; return o; }; };
    /** What it was doing, put back: every spring that carries a pose goes to its rest. */
    function settle() {
      calm(); closeHatch(); lidTilt.to(0, SNAPQ); sweepV = -1; glitch = 0; gl.t = -1; glint.visible = false; glintLt.off();
      for (const h of hands) { h.world = null; h.aim = null; h.off[0] = h.off[1] = h.off[2] = 0; h.rot.to(0, SNAPQ); h.flex.to(0, SNAPQ); }
    }

    /* ---- the emotes: each a generator the runner steps; each takes its variant (0 to 2) and jitters its speed, size and side ---- */
    /** Servo self-check: each hand in turn is raised, turned through its stops, flexed and snapped still; the antenna blinks with each step. */
    function* selfCheck(v) {
      const k = rnd(.85, 1.15), first = sgn();
      esay('runs a servo self-check');
      if (v === 2) {   // both at once, mirrored: a synchronised test, then three blinks: all clear
        for (const h of hands) h.world = at(h.side * 1.5, .2, .75);
        yield* reach(hands[0], 3, .5);
        for (const d of [65, -65]) { for (const h of hands) h.rot.to(d * h.side, SNAP); blinkAntenna(.6); yield* wait(.2 * k); }
        for (let i = 0; i < 2; i++) { for (const h of hands) h.flex.to(36, SNAP); yield* wait(.12 * k); for (const h of hands) h.flex.to(0, SNAP); yield* wait(.12 * k); }
        for (const h of hands) h.rot.to(0, SNAPQ);
        yield* wait(.15);
        for (let i = 0; i < 3; i++) { blinkAntenna(.9); yield* wait(.14); }
        joy(.3); yield* wait(.25);
        return;
      }
      for (const h of first < 0 ? [hands[0], hands[1]] : [hands[1], hands[0]]) {
        const stops = v === 0 ? [75, -75] : [30, 60, 90, 120];   // 0: swing both ways; 1: four click-stops on the way round
        watch(h); h.world = at(h.side * 1.5, .2, .75);
        yield* reach(h, 3, .5); blinkAntenna(.5); yield* wait(.1);
        for (const d of stops) { h.rot.to(d, SNAP); blinkAntenna(.5); yield* wait((v === 0 ? .2 : .15) * k); }
        for (let i = 0; i < (v === 0 ? 2 : 1); i++) { h.flex.to(36, SNAP); yield* wait(.12 * k); h.flex.to(0, SNAP); yield* wait(.12 * k); }
        h.rot.to(0, SNAPQ); blinkAntenna(.9); yield* wait(.2 * k);   // snapped still
        h.world = null; yield* wait(.12);
      }
      joy(.25); yield* wait(.2);
    }

    /** Radar sweep: the lid turns and tips side to side like a scanner, the antenna pings in time and the eyes follow it. */
    function* radar(v) {
      const k = rnd(.8, 1.2), dir = sgn(), A = [58, 48, 62][v] * rnd(.88, 1.08);
      esay(['sweeps like a radar', 'pings left and right', 'sweeps, then locks on'][v]);
      ant.think = 1; mood.smile = .15;
      yield* wait(.15);
      if (v === 1) {   // stepped: a stop, a ping, the next stop
        for (const f of [-1, -.33, .33, 1, .33, -.33, -1]) { headOverride = dir * A * f; blinkAntenna(.8); yield* wait(.3 / k); }
      } else {
        const T = (v === 2 ? 1.5 : 2) / k, N = (v === 2 ? 1.5 : 2) * T;
        let t = 0, lastC = 1;
        while (t < N) { t += DT; const ph = TAU * t / T; headOverride = dir * A * Math.sin(ph); const c = Math.cos(ph); if (c * lastC < 0) blinkAntenna(.85); lastC = c; yield; }
      }
      headOverride = 0; yield* wait(.25);
      if (v === 2) {   // it found something: it locks on the page, three quick blinks and a nod
        headOverride = null; lookAt(pieceMid); yield* wait(.35);
        for (let i = 0; i < 3; i++) { blinkAntenna(1); yield* wait(.11); }
        nod(); joy(.4); yield* wait(.5);
      }
    }

    /** Polish: a hand rubs its glazed dome in small circles, a glint runs across the glaze, and it sits up a little prouder. */
    function* polish(v) {
      const s = sgn(), h = handOf(s), k = rnd(.85, 1.15), o = [0, 0, 0];
      const cx = s * [.4, .12, .36][v], cy = [.62, .78, .55][v];
      let th = 0;
      h.world = () => {   // a circle on the dome: z follows the surface of the clay, a hand's depth in front of it
        const x = cx + .17 * Math.cos(th), y = cy + .17 * .75 * Math.sin(th), q = Math.max(.05, 1 - x * x - ((y + .07) / 1.06) ** 2);
        o[0] = midAt[0] + x * S; o[1] = midAt[1] + y * S; o[2] = (.97 * Math.sqrt(q) + .2) * S; return o;
      };
      esay('polishes its glaze');
      mood.pitch = -.06; lookAt(() => [h.wx, -h.wy - 6]);   // its eyes go up to the hand
      if (v === 2) { mood.mouth = .22; yield* wait(.35); mood.mouth = 0; }   // a breath on it first
      yield* reach(h, 3, .6);
      const w = 8.5 * k; let a = 0;
      while (a < [2.5, 3, 2][v] * TAU) { th += w * DT; a += w * DT; yield; }
      h.world = null; lookAt(null); mood.pitch = 0;
      yield* wait(.15);
      gl.dir = sgn(); gl.t = 0; gl.dur = .55 / k;   // the glint: across the glaze, the eyes follow it
      lookAt(() => [gl.x, -gl.y]);
      yield* wait(.6);
      lookAt(null);
      mood.lift = .1; mood.pitch = -.08; mood.smile = .6; handsTo('proud'); joy(.7);   // sits up a little prouder
      yield* wait(.55); nod(); yield* wait(.8);
    }

    /** Tidy: a hand reaches down and nudges a rail bar straight (a hit, so the bar gives and settles); then one satisfied nod. */
    function* tidy(v) {
      const i = Math.floor(Math.random() * L.bars.length), b = L.bars[i];
      if (!b) return;
      const x0 = b.x + b.w * rnd(.6, .85), y = b.y + b.h / 2, h = handOf(x0 < pos.x.value ? -1 : 1), tgt = [0, 0, 0];
      let tx = x0, ty = y - 26;
      esay('straightens a rail bar');
      lookAt([x0, y]);
      h.world = () => { tgt[0] = tx; tgt[1] = -ty; tgt[2] = 15; return tgt; };   // above the bar, then onto it
      yield* wait(.2); yield* reach(h, 4, .7);
      const dir = x0 < pos.x.value ? 1 : -1;
      const press = function* (px, vx, vy) {   // onto the bar, the knock, and lift
        tx = px; ty = y - 3; yield; yield* until(() => handNear(h, 5), .3);
        api.hit(px, y, vx, vy, 1.2); blinkAntenna(.6); knobDip.push(-20);
        yield* wait(.1); ty = y - 24; yield* wait(.14);
      };
      if (v === 0) yield* press(x0, dir * 150, 240);
      else if (v === 1) { yield* press(x0, dir * 120, 220); yield* wait(.1); yield* press(x0 - dir * 8, dir * 150, 260); }
      else {   // it smooths along the bar: three small presses, the bar settling under each
        for (let n = 0; n < 3; n++) yield* press(clamp(x0 - dir * (n - 1) * 26, b.x + 12, b.x + b.w - 8), dir * 90, 170);
      }
      lookAt(null); h.world = null;
      yield* wait(.25); nod(); joy(.5); yield* wait(.7);
    }

    /** Dance: four crisp stepped beats of hands and lid, then a held pose. Each pose is [left hand, right hand, lid degrees] (mirrored at random). */
    const DANCE = [
      [[[-1.55, .75, .4], [1.55, .75, .4], 45], [[-1.15, -.75, .3], [1.15, -.75, .3], -45], [[-1.4, .95, .3], [1.5, -.1, .35], 45], [[-1.5, -.1, .35], [1.4, .95, .3], -45]],
      [[[-.55, -.4, .95], [.55, -.4, .95], 0], [[-1.5, .6, .4], [1.5, .6, .4], 50], [[-.55, -.4, .95], [.55, -.4, .95], 0], [[-1.5, .6, .4], [1.5, .6, .4], -50]],
      [[[-1.5, .9, .35], [1.2, -.5, .3], 40], [[-1.2, -.5, .3], [1.5, .9, .35], -40], [[-1.5, .9, .35], [1.5, .9, .35], 0], [[-1.15, -.75, .3], [1.15, -.75, .3], 0]],
    ];
    const HELD = [[[-1.6, .85, .4], [1.6, .85, .4], 0], [[-1.2, .95, .35], [1.6, .2, .4], -28], [[-1.6, -.2, .4], [1.6, -.2, .4], 0]];
    function* dance(v) {
      const k = rnd(.82, 1.18), m = sgn(), beat = .4 / k, tp = [[0, 0, 0], [0, 0, 0]], os = [[0, 0, 0], [0, 0, 0]];
      esay(['dances', 'does a stepped dance', 'dances a little jig'][v]);
      mood.smile = .5;
      hands.forEach((h, i) => { h.world = () => { const p = tp[i], o = os[i]; o[0] = midAt[0] + p[0] * S; o[1] = midAt[1] + p[1] * S; o[2] = p[2] * S; return o; }; });
      const pose = (pl, pr, lid) => {
        const l = m > 0 ? pl : [-pr[0], pr[1], pr[2]], r = m > 0 ? pr : [-pl[0], pl[1], pl[2]];
        for (let i = 0; i < 3; i++) { tp[0][i] = l[i]; tp[1][i] = r[i]; }
        headOverride = lid * m;
      };
      const first = DANCE[v][0]; pose(first[0], first[1], 0); yield* wait(.22);   // a beat in, in time
      for (const p of DANCE[v]) { pose(p[0], p[1], p[2]); blinkAntenna(.7); knobDip.push(-16); hop(1.2); yield* wait(beat); }
      const hd = HELD[v]; pose(hd[0], hd[1], hd[2]); blinkAntenna(1); joy(.9); hop(2); yield* wait(1);   // held
    }

    /** Wave (pointer-aware): a crisp robot wave toward the pointer; with no pointer, toward whoever is there. */
    function* wave(v) {
      const aware = ptr.x !== null && rt - ptr.t < 2.5, k = rnd(.85, 1.15);
      const s = aware ? (ptrLast[0] < faceDom()[0] ? -1 : 1) : sgn(), h = handOf(s);
      if (aware) say((current === 'alone' ? 'Left alone: ' : 'Emote: ') + 'it waves at the pointer'); else esay('waves');
      if (aware) lookAt(ptrFn); else headOverride = s * 26;
      mood.smile = .55;
      if (v === 2) {   // a salute: up to the lid, a beat, and away
        h.world = at(s * .75, 1.2, .55); yield* reach(h, 3, .5); blinkAntenna(.8); yield* wait(.45);
        h.world = at(s * 1.6, .9, .3); yield* wait(.3); joy(.3); yield* wait(.3);
        return;
      }
      h.world = at(s * 1.55, .95, .5); yield* reach(h, 3, .5); blinkAntenna(.7);
      const n = v === 0 ? 4 : 2, d = v === 0 ? 26 : 38;
      for (let i = 0; i < n; i++) { h.rot.to(i % 2 ? -d : d, SNAP); blinkAntenna(.45); yield* wait((v === 0 ? .15 : .22) / k); }
      h.rot.to(0, SNAPQ); joy(.4); yield* wait(.4);
    }

    /** Recalibrate: a tiny glitch twitch (a frame of jitter, its lid knocked off level), an error blink or two, then a precise snap back to level. */
    function* recalibrate(v) {
      const s = sgn(), a = rnd(18, 24) * s;
      esay('recalibrates');
      yield* wait(.25);
      glitch = 3; lidTilt.set(a); knobDip.push(-30); blinkAntenna(1);   // the glitch
      yield* wait(.4);
      if (v === 1) { glitch = 2; lidTilt.set(-a * .8); blinkAntenna(1); yield* wait(.3); }   // twice
      mood.open = .55; blinkAntenna(.7); yield* wait(.14); blinkAntenna(.7); yield* wait(.25);
      if (v === 2) {   // a hand comes up and taps it level
        const h = handOf(-s); h.world = at(-s * .9, 1.15, .55); yield* reach(h, 3, .5); h.off[1] = -4; yield* wait(.12);
      }
      lidTilt.to(0, SNAPQ); mood.open = .9; blinkAntenna(1); nodS.push(120); wideUntil = rt + .3;   // the precise snap
      yield* wait(.35); joy(.3); yield* wait(.25);
    }

    const EMOTES = [
      { id: 'check', w: 1, dur: 3.4, run: selfCheck }, { id: 'radar', w: .8, dur: 3.6, run: radar }, { id: 'polish', w: .45, dur: 4.4, run: polish },
      { id: 'tidy', w: .5, dur: 3.4, run: tidy }, { id: 'dance', w: .3, dur: 3.8, run: dance }, { id: 'wave', w: .6, dur: 2.6, run: wave }, { id: 'recal', w: 1, dur: 2.6, run: recalibrate },
    ];   // in the order "Next emote" plays them; w: how often (big ones are rarer); dur: the longest it takes, s
    const lastV = {}, hist = [];
    const variant = (id) => { let v = Math.floor(Math.random() * 3); if (v === lastV[id]) v = (v + 1 + Math.floor(Math.random() * 2)) % 3; lastV[id] = v; return v; };
    /** The next emote: by weight, never the one before it, never one of the last floor(n/2); if the pointer is near and moving a pointer-aware one comes first. */
    function pick(room) {
      const recent = hist.slice(-Math.floor(EMOTES.length / 2));
      let e = null;
      if (ptr.x !== null && ptr.near && rt - ptr.t < 1.2 && hist[hist.length - 1] !== 'wave' && room >= EMOTES[5].dur) e = EMOTES[5];
      else {
        const bag = EMOTES.filter((x) => x.dur <= room && !recent.includes(x.id));
        let r = Math.random() * bag.reduce((t, x) => t + x.w, 0);
        for (const x of bag) { r -= x.w; if (r <= 0) { e = x; break; } }
        if (!e && bag.length) e = bag[bag.length - 1];
      }
      if (e) { hist.push(e.id); if (hist.length > 12) hist.shift(); }
      return e;
    }
    /** Plays one emote until it ends or something cuts it; whichever, it is put back to rest. Returns the event that cut it, or null. */
    function* playEmote(e) {
      emoteReq = -1;
      const r = yield* runG(e.run(variant(e.id)), M_SCENE | M_EMOTE);
      settle();
      return r;
    }
    /** The emotes the button asked for, one after another (a press during one cuts it and starts the next). */
    function* runRequested() {
      while (emoteReq >= 0) { const e = EMOTES[emoteReq]; hist.push(e.id); const r = yield* playEmote(e); if (r === 'scene' || r === 'again') return r; }
      return null;
    }
    const requestEmote = (i) => { emoteReq = i == null ? nextI++ % EMOTES.length : i; if (want !== 'alone') want = 'emote'; };

    /* ---- drowsy, asleep and waking ("low battery", "standby", "boot") ---- */
    function* slowBlink() { zTo('lids', 1, 4); yield* wait(.45); zTo('lids', 0, 3.5); yield* wait(.4); }
    function* yawn() {   // a power-down yawn: the hatch opens a crack, glows inside, and shuts
      zTo('eyes', .6, 4); mood.lift = .05; mood.pitch = -.06;
      hatch.open = 1; hatch.lift.to(3, { response: .55, damping: .9 }); hatch.tilt.to(11, { response: .6, damping: .9 });
      ant.pulse.to(55, { response: .5, damping: 1 });
      yield* wait(1.05);
      ant.pulse.to(0, { response: .5, damping: 1 }); zTo('eyes', .35, 2.5); mood.lift = 0; mood.pitch = 0;
      hatch.open = 0; hatch.lift.to(0, { response: .4, damping: .85 }); hatch.tilt.to(0, { response: .45, damping: .85 });
      yield* wait(.5);
    }
    function* drowsyAct() {
      phase = 'drowsy'; say('Getting drowsy');
      mood.heat = .05; mood.smile = .12; ant.think = 0;
      zTo('eyes', .3, 2); zTo('dim', .4, 1.4);
      yield* wait(.4);
      hands[0].off[1] = -S * .1; blinkAntenna(.3); yield* wait(.3);   // the hands go down in small servo steps
      yield* slowBlink();
      hands[1].off[1] = -S * .1; blinkAntenna(.3); yield* wait(.2);
      say('Getting drowsy: a power-down yawn');
      yield* yawn();
      say('Getting drowsy');
      hands[0].off[1] = -S * .2; yield* wait(.15);
    }
    function* powerDown() {   // standby: the hands dock, the eyes go to a line, the antenna to a LED, it sinks a little and the lid seats
      say('Going to standby');
      hands[0].off[1] = 0; hands[0].pose = 'dock'; blinkAntenna(.3); knobDip.push(-18);
      zTo('eyes', 1, 3.2); zTo('dim', 1, 2.4); mood.heat = 0; mood.smile = 0;
      yield* wait(.35);
      hands[1].off[1] = 0; hands[1].pose = 'dock'; blinkAntenna(.3); knobDip.push(-18);
      yield* wait(.3);
      zTo('sink', 1, 3); zTo('droop', .3, 2.4);
      yield* wait(.45);
      knobDip.push(-34); wobV -= .35;   // the lid seats: a click
      yield* wait(.25);
      zTo('stby', 1, 2.2);
      yield* wait(.25);
      phase = 'asleep'; say('Asleep (move the pointer over it to wake it)');
    }
    /** A dream moment: a tiny blink pattern (a short, a long) that the eye line answers; now and then a hand twitches. */
    function* dream() {
      say('Asleep: a dream, a tiny blink pattern');
      const pat = [[.12, .14, .12], [.1, .16, .4, .16, .1], [.4, .15, .1, .12, .1]][Math.floor(Math.random() * 3)];
      if (Math.random() < .35) { const h = hands[Math.random() < .5 ? 0 : 1]; h.y.push(-170); rollK.push(18 * h.side); }
      for (let i = 0; i < pat.length; i++) { if (i % 2 === 0) { blinkAntenna(.85); dreamP = 1; } yield* wait(pat[i]); }
      yield* wait(.3);
      say('Asleep (move the pointer over it to wake it)');
    }
    function* asleepAct() {
      let next = rnd(3, 5);   // the first dream comes sooner here so the 30 s tour shows one; then every 6 to 10 s
      for (;;) {
        const e = yield* napEv(next, M_ALL);
        if (e) return e;
        const r = yield* runG(dream(), M_ALL);
        if (r) return r;
        next = rnd(6, 10);
      }
    }
    /** The wake-up. `final`: 'look' ends with a look at the pointer, 'go' lets the scene asked for begin at once. */
    function* boot(final) {   // from standby: three antenna blinks, the eyes scan open left to right, the lid lifts, the hands unfold with click-stops, a look around
      say('Waking up: booting');
      const dir = sgn(), order = dir < 0 ? [hands[0], hands[1]] : [hands[1], hands[0]];
      zTo('stby', 0, 9); zTo('lids', 0, 9);
      for (let i = 0; i < 3; i++) { blinkAntenna(1); yield* wait(.19); }
      zTo('dim', 0, 6);
      for (let t = 0; t < .5; t += DT) { sweepV = t / .5; yield; }   // the eyes scan open
      sweepV = -1; zSet('eyes', 0); blinkAntenna(.6);
      hatch.open = 1; hatch.lift.to(3.2, { response: .12, damping: .6 }); zTo('sink', 0, 4.5); zTo('droop', 0, 5);   // the lid lifts a hair; it comes up
      yield* wait(.16); closeHatch(); mood.heat = .12; mood.smile = .25;
      say('Waking up: unfolding');
      for (const h of order) { h.pose = 'mid'; blinkAntenna(.35); knobDip.push(-14); yield* wait(.2); h.pose = 'rest'; knobDip.push(-14); yield* wait(.2); }   // a stop on the way, and a stop
      say('Waking up: systems on');
      for (const [deg, sec] of final === 'go' ? [[-40 * dir, .35], [0, .2]] : [[-50 * dir, .45], [44 * dir, .5], [0, .22]]) { headOverride = deg; yield* wait(sec); }
      headOverride = null;
      if (final === 'look') { say('Waking up: it looks at the pointer'); lookAt(ptrFn); yield* wait(.9); lookAt(null); }
      nod(); joy(.4); yield* wait(.3);
    }
    function* startled(final) {   // from drowsy: a small embarrassed start, a sheepish look away, a look back
      say('Waking up: a small start');
      const dir = sgn();
      zTo('droop', 0, 26); zTo('eyes', 0, 9); zTo('dim', 0, 5); zTo('lids', 0, 12); wideUntil = rt + .6;
      for (const h of hands) { h.off[0] = h.off[1] = h.off[2] = 0; h.pose = 'rest'; }
      hatch.open = 0; closeHatch(); hop(2.2); blinkAntenna(1); headYaw.push(-dir * 220); wobV -= .5; mood.heat = .12; mood.smile = .05;
      yield* wait(.45);
      headOverride = dir * 34; yield* wait(.5);   // looks away, a little embarrassed
      headOverride = null; mood.smile = .35;
      if (final === 'look') { lookAt(ptrFn); yield* wait(.7); lookAt(null); }
      blinkAntenna(.5); yield* wait(.2);
    }
    function* wakeUp(final) {
      const deep = Z.sink > .4 || Z.eyes > .8;
      phase = 'waking'; ptrWake = false; lookAt(null); headOverride = null;
      if (RM) { for (const k of ZK) zTo(k, 0, 10); for (const h of hands) { h.off[1] = 0; h.pose = 'rest'; } yield* wait(.35); }
      else if (deep) yield* boot(final);
      else yield* startled(final);
      for (const k of ZK) zSet(k, 0);
      phase = 'awake'; ptrWake = false; poked = false;
      settle(); say('Awake');
    }

    /* ---- the ladder, and the scenes that use it ---- */
    function* awakePhase() {   // calm, then emotes with calm between, until it is time to get drowsy
      let nextAt = rnd(2.7, 3.3), did = 0;
      for (;;) {
        const e = ev(M_SCENE | M_EMOTE);
        if (e) return e;
        if (poked) { poked = false; ladT = Math.min(ladT, 12); }   // someone is about: it will not be drowsy for a while
        if (ladT >= DROWSY_AT) return 'drowsy';
        if (ladT >= nextAt && did < 4) {
          const em = pick(DROWSY_AT - ladT - .3);
          if (!em) nextAt = Infinity;
          else {
            const t0 = ladT, r = yield* playEmote(em); did++;
            if (r) return r;
            nextAt = t0 + Math.max(rnd(4.5, 7), ladT - t0 + 1.2);
            say('Left alone: calm');
          }
        }
        yield;
      }
    }
    function* alone() {
      if (RM) return yield* aloneRM();
      for (;;) {
        ladT = 0; phase = 'awake'; poked = false; ptrWake = false; again = false; settle();
        say('Left alone: calm (it glances at the pointer when it moves)');
        let e = yield* awakePhase();
        if (e === 'drowsy') {
          e = yield* runG(drowsyAct(), M_ALL);
          if (!e) e = yield* runG(powerDown(), M_ALL);
          if (!e) e = yield* asleepAct();
        }
        if (e === 'scene') return;   // the director wakes it, then the scene goes on
        if (phase !== 'awake') yield* wakeUp(e === 'wake' ? 'look' : 'go');
        if (e === 'emote') { const r = yield* runRequested(); if (r === 'scene') return; }
      }
    }
    function* aloneRM() {   // reduced motion: no emotes; it only gets drowsy, sleeps in a still pose, and wakes with a short fade
      for (;;) {
        phase = 'awake'; ptrWake = false; again = false; poked = false; settle();
        say('Left alone (reduced motion: no emotes, it only gets drowsy and sleeps)');
        let e = yield* napEv(3, M_SCENE | M_EMOTE);
        if (!e) { phase = 'drowsy'; say('Getting drowsy'); zTo('eyes', .4, 10); zTo('dim', .35, 10); mood.heat = .05; for (const h of hands) h.off[1] = -S * .15; e = yield* napEv(2.5, M_ALL); }
        if (!e) { phase = 'asleep'; say('Asleep (move the pointer over it to wake it)'); zTo('eyes', 1, 10); zTo('dim', 1, 10); zTo('sink', 1, 10); zTo('stby', 1, 10); mood.heat = 0; mood.smile = 0; for (const h of hands) { h.off[1] = 0; h.pose = 'dock'; } e = yield* napEv(1e9, M_ALL); }
        if (e === 'scene') return;
        again = false;
        if (e === 'emote') { emoteReq = -1; say('Reduced motion: no emotes'); }
        yield* wakeUp('go');
        if (e === 'emote') yield* napEv(1.5, M_SCENE);
      }
    }
    function* emoteScene() {   // "Next emote": it wakes if it must, plays what was asked, and stands calm until the next press
      settle();
      if (RM) { say('Reduced motion: no emotes'); while (want === current) { emoteReq = -1; yield; } return; }
      say('Emote: press Next emote');
      for (;;) {
        if (want !== current) return;
        if (emoteReq >= 0) { const r = yield* runRequested(); if (r === 'scene') return; say('Emote: calm (press Next emote for the next)'); }
        yield;
      }
    }

    const SCENES = { rest, think, move, shoot, alone, emote: emoteScene };
    function* director() {
      for (;;) {
        if (phase !== 'awake') yield* wakeUp('go');   // v4: whatever it was doing, it wakes first, then goes on to the scene asked for
        current = want; measure();
        if (!gliding) { anchor = current === 'move' ? anchor : home; }
        yield* SCENES[current]();
      }
    }

    /* ---------------- the frame ---------------- */
    let last = 0, raf = 0;
    const run = director();
    measure(); { const h = home(); pos.x.set(h[0]); pos.y.set(h[1]); }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(1 / 15, (now - last) / 1000) : 1 / 60; last = now; DT = dt;
      rt += dt; if (!RM) clock += dt;
      if (resize()) { measure(); if (!gliding) { const a = anchor(); pos.x.set(a[0]); pos.y.set(a[1]); } }
      run.next();
      // where it stands: on its perch, or gliding there (live.ts integrate)
      if (gliding) {
        const t = anchor(); pos.x.to(t[0]); pos.y.to(t[1]); step(pos.x, dt); step(pos.y, dt);
        peak = Math.max(peak, Math.hypot(pos.x.velocity, pos.y.velocity));
        if (Math.hypot(pos.x.value - t[0], pos.y.value - t[1]) < 1.2 && Math.hypot(pos.x.velocity, pos.y.velocity) < 30) arrive();
      } else { const a = anchor(); pos.x.set(a[0]); pos.y.set(a[1]); }
      // stack wobble: an inverted pendulum (x'' = x / .25²) while it is falling
      if (stackFall && !RM) { stackV += stackOff / (.25 * .25) * dt; stackOff += stackV * dt; } else stackV = 0;
      const lb = stepBody(dt);
      root.updateMatrixWorld(true);
      const bob = bobOf();
      stepHands(dt, lb - bob, bob);
      ladT += dt; stepGlint();
      stepAntenna(dt);
      stepRings(dt);
      for (const b of BITS) { if (b.state === 'pop' || b.state === 'popped') stepPop(b, dt); else stepBit(b, dt); stepLight(b, dt); }
      stepMarks(dt); stepScan(dt);
      flashA *= Math.exp(-dt / .07); flash.material.opacity = flashA * .9; flash.scale.setScalar(16 + 22 * (1 - flashA)); heatCol(.8, flash.material.color); flash.visible = flashA > .01;
      renderer.render(scene, camera);
    }
    resize(); measure(); raf = requestAnimationFrame(frame);
    new ResizeObserver(() => { if (resize()) { measure(); if (!gliding) { const a = anchor(); pos.x.set(a[0]); pos.y.set(a[1]); } } }).observe(pane);

    api.extra('Next emote', () => requestEmote());
    api.extra("Today's timing", (p) => { today = p; });
    /** v4: the pointer over the pane (pane px; x null when it leaves): it may draw a look, and near the character it wakes a sleeper. */
    function pointer(x, y) {
      if (x == null) { ptr.x = null; return; }
      ptr.x = x; ptr.y = y; ptr.t = rt; ptrLast[0] = x; ptrLast[1] = y;
      const f = faceDom(); ptr.near = Math.hypot(x - f[0], y - f[1]) < 260;
      if (ptr.near) { poked = true; if (phase === 'drowsy' || phase === 'asleep') ptrWake = true; }
    }
    return {
      play(s) { if (SCENES[s] && s !== 'emote') { if (s === 'alone' && want === 'alone') again = true; want = s; } },
      pointer,
      _ladT(t) { ladT = t; },   // for checking: move the ladder's clock
      _pick(room) { const e = pick(room); return e && e.id; },   // for checking the picker
      emote(id) { const i = EMOTES.findIndex((e) => e.id === id); if (i >= 0) requestEmote(i); },   // for checking
    };
  };
})();
