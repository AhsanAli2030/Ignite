'use client';

/**
 * Many products on one canvas (one WebGL context, however many there are):
 * - `cards`: each item drawn into its own card on the page (ProductLineup's grid, Compare3D, MaterialStudy). The canvas
 *   covers them all and draws each item's own scene into its card's rectangle, measured every frame, so nothing lags
 *   behind the scroll;
 * - `ring`: the items stand on a turntable and the chosen one comes to the front (ProductLineup's carousel);
 * - `row`: they stand in a line and the camera glides along it (ProductLineup's shelf).
 */
import { Canvas, createPortal, invalidate, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import type { SiteModelLook } from '../../types';
import type { Palette } from '../internal';
import type { ProductControl } from './control';
import { FOV, frameDistance, paint, type Prepared } from './core';
import { FINISHES, type FinishId } from './finishes';
import { FloorUnder, Lights, useProduct, useWake, type Floor, type Rig } from './stage';

export type MultiItem = {
  el: RefObject<HTMLElement | null>;
  ctl: ProductControl;
  url?: string;
  look?: SiteModelLook | null;
  /** A finish sample instead of a model (MaterialStudy). */
  sample?: { finish: FinishId; color: string };
};

export interface MultiCanvasProps {
  mode: 'cards' | 'ring' | 'row';
  items: MultiItem[];
  /** ring and row: the stage, and the control holding which one is chosen (its `goal.yaw` is the index). */
  stage?: RefObject<HTMLElement | null>;
  pick?: ProductControl;
  palette: Palette;
  still: boolean;
  running: boolean;
  phone: boolean;
  rig?: Rig;
  floor?: Floor;
  onReady: () => void;
  onLost: () => void;
}

const damp = THREE.MathUtils.damp;

/** One item's model in its own scene, turned by its control. */
function ItemModel({ item, still, palette, phone, floor, camera }: { item: MultiItem; still: boolean; palette: Palette; phone: boolean; floor?: Floor; camera: THREE.PerspectiveCamera }) {
  const [look, setLook] = useState(item.look ?? item.ctl.look);
  useEffect(() => item.ctl.subscribe(() => setLook(item.look ?? item.ctl.look)), [item]);
  const prepared = useProduct(item.url!, look);
  useOrbit(item, prepared.radius, still, camera);
  return (
    <>
      <primitive object={prepared.root} />
      <FloorUnder kind={floor} y={-prepared.floor} palette={palette} still={still} phone={phone} />
    </>
  );
}

/** A cushion of a finish, lit from where the pointer is. */
function ItemSample({ item, still, camera }: { item: MultiItem; still: boolean; camera: THREE.PerspectiveCamera }) {
  const mesh = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  useOrbit(item, 1.25, still, camera);
  useEffect(() => {
    const m = mesh.current;
    if (!m || !item.sample) return;
    // the same painting the models get: a base material, painted with the finish
    const base = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    base.name = 'sample';
    m.material = base;
    const prep: Prepared = { root: new THREE.Group(), radius: 1, floor: 0, size: [1, 1, 1], materials: [{ name: 'sample', material: base }], meshes: [m], triangles: 0 };
    paint(prep, { sample: { color: item.sample.color, finish: item.sample.finish } });
    // seen this close, the grain shows more
    const painted = m.material as THREE.MeshPhysicalMaterial;
    if (painted.normalMap) { painted.normalScale.multiplyScalar(3); painted.normalMap.repeat.multiplyScalar(0.7); }
    invalidate();
  }, [item.sample]);
  useFrame((state) => {
    const l = light.current;
    if (!l) return;
    const [px, py] = item.ctl.pointer;
    l.position.set(px * 2.4, -py * 1.8 + 0.6, 2.2);
    // a sample sways rather than spins: it is never seen edge on
    const c = item.ctl;
    if (!still && performance.now() - c.touchedAt > 2200) c.goal.yaw = Math.sin(state.clock.elapsedTime * 0.5) * 0.35;
  });
  const f = item.sample ? FINISHES[item.sample.finish] : null;
  return (
    <>
      <pointLight ref={light} intensity={45} distance={10} decay={2} color="#ffffff" />
      {f && 'transmission' in f
        ? <mesh ref={mesh} rotation={[0.35, -0.5, 0.08]}><sphereGeometry args={[0.95, 96, 96]} /></mesh>
        : <RoundedBox ref={mesh} args={[1.7, 1.7, 0.7]} radius={0.32} smoothness={8} rotation={[0.35, -0.5, 0.08]} />}
    </>
  );
}

/** The camera of one card, orbiting as its control says (and turning slowly on its own while nobody touches it). */
function useOrbit(item: MultiItem, radius: number, still: boolean, camera: THREE.PerspectiveCamera) {
  useFrame((state, dt) => {
    const c = item.ctl;
    const now = performance.now();
    // several cards may share a control (Compare3D): its motion steps once a frame
    if (c.stepAt !== state.clock.elapsedTime) {
      c.stepAt = state.clock.elapsedTime;
      if (!still && c.autoTurn && now - c.touchedAt > 2200) c.goal.yaw -= dt * 0.2;
      if (Math.abs(c.velocity) > 0.01) { c.goal.yaw += c.velocity * dt; c.velocity *= Math.pow(0.04, dt); }
      const l = still ? 1000 : 6;
      c.now.yaw = damp(c.now.yaw, c.goal.yaw, l, dt);
      c.now.pitch = damp(c.now.pitch, c.goal.pitch, l, dt);
      c.now.zoom = damp(c.now.zoom, c.goal.zoom, l, dt);
    }
    const d = frameDistance(radius, camera.aspect || 1, 1.12) / c.now.zoom;
    camera.position.set(Math.sin(c.now.yaw) * Math.cos(c.now.pitch) * d, Math.sin(c.now.pitch) * d, Math.cos(c.now.yaw) * Math.cos(c.now.pitch) * d);
    camera.lookAt(0, 0, 0);
  });
}

/** Draws each card's scene into its card's rectangle, after the scenes have updated. */
function Cards({ items, still, palette, phone, rig, floor }: MultiCanvasProps) {
  const { gl } = useThree();
  const scenes = useMemo(() => items.map(() => new THREE.Scene()), [items]);
  const cameras = useMemo(() => items.map(() => new THREE.PerspectiveCamera(FOV, 1, 0.01, 100)), [items]);
  useEffect(() => {
    const offs = items.map((it) => it.ctl.subscribe(() => invalidate()));
    return () => offs.forEach((off) => off());
  }, [items]);
  useFrame(() => {
    const canvas = gl.domElement.getBoundingClientRect();
    gl.autoClear = false;
    gl.setScissorTest(false);
    gl.clear();
    gl.setScissorTest(true);
    items.forEach((it, i) => {
      const el = it.el.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < canvas.top || r.top > canvas.bottom || r.width < 2 || r.height < 2) return;
      const left = r.left - canvas.left;
      const bottom = canvas.bottom - r.bottom;
      gl.setViewport(left, bottom, r.width, r.height);
      gl.setScissor(left, bottom, r.width, r.height);
      const cam = cameras[i];
      if (Math.abs(cam.aspect - r.width / r.height) > 1e-3) { cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); }
      gl.render(scenes[i], cam);
    });
    gl.setScissorTest(false);
    if (!still) invalidate();
  }, 1);
  return (
    <>
      {items.map((it, i) => (
        <Fragment key={i}>
          {createPortal(
            <Suspense fallback={null}>
              <Lights rig={rig} palette={palette} />
              {it.sample ? <ItemSample item={it} still={still} camera={cameras[i]} /> : <ItemModel item={it} still={still} palette={palette} phone={phone} floor={floor} camera={cameras[i]} />}
            </Suspense>,
            scenes[i],
            { camera: cameras[i] },
          )}
        </Fragment>
      ))}
    </>
  );
}

/** The turntable (ring) or the line (row): the chosen item comes forward, the others wait round it. */
function Turntable({ items, pick, still, palette, phone, floor, mode }: MultiCanvasProps) {
  const n = items.length;
  const { camera, size } = useThree();
  const group = useRef<THREE.Group>(null);
  const at = useRef(pick?.goal.yaw ?? 0);
  useWake(pick!);
  const spacing = 2.9;
  const ring = Math.max(2.6, (n * spacing) / (Math.PI * 2));
  useFrame((_, dt) => {
    const goal = pick?.goal.yaw ?? 0;
    at.current = still ? goal : damp(at.current, goal, 4.5, dt);
    const g = group.current;
    if (!g) return;
    g.children.forEach((child, i) => {
      if (mode === 'ring') {
        const a = ((i - at.current) / n) * Math.PI * 2;
        child.position.set(Math.sin(a) * ring * 1.15, 0, (Math.cos(a) - 1) * ring * 1.3);
        const front = Math.max(0, Math.cos(a));
        child.scale.setScalar(0.5 + 0.5 * Math.pow(front, 4));
        child.rotation.y = still ? 0.5 : child.rotation.y + dt * (front > 0.95 ? 0.35 : 0.08);
      } else {
        const off = i - at.current;
        child.position.set(off * spacing, 0, -Math.abs(off) * 0.8);
        const near = Math.max(0, 1 - Math.abs(off));
        child.scale.setScalar(0.62 + 0.38 * near);
        child.rotation.y = 0.55 - off * 0.25;
      }
    });
    const aspect = size.width / Math.max(1, size.height);
    // framed on the chosen one, the others waiting either side
    const d = frameDistance(1.15, aspect, phone ? 1.0 : 1.12);
    camera.position.set(0, d * 0.2, d);
    camera.lookAt(0, -0.05, -0.2);
    if (Math.abs(at.current - goal) > 1e-3) invalidate();
  });
  return (
    <group ref={group}>
      {items.map((it, i) => (
        <group key={i}>
          <Suspense fallback={null}>
            <TurntableItem item={it} palette={palette} phone={phone} still={still} floor={floor} />
          </Suspense>
        </group>
      ))}
    </group>
  );
}

function TurntableItem({ item, palette, phone, still, floor }: { item: MultiItem; palette: Palette; phone: boolean; still: boolean; floor?: Floor }) {
  const prepared = useProduct(item.url!, item.look ?? null);
  return (
    <>
      <primitive object={prepared.root} />
      <FloorUnder kind={floor === 'mirror' ? 'shadow' : floor} y={-prepared.floor} palette={palette} still={still} phone={phone} />
    </>
  );
}

function Ready({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    requestAnimationFrame(onReady);
  });
  return null;
}

export default function MultiCanvas(props: MultiCanvasProps) {
  const { still, running, phone, rig, palette, mode, onLost } = props;
  return (
    <Canvas
      dpr={[1, phone ? 1.5 : 2]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 1, 7], fov: FOV }}
      frameloop={!running ? 'never' : still ? 'demand' : 'always'}
      resize={{ scroll: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); }, { once: true });
      }}
    >
      {mode === 'cards' ? <Cards {...props} /> : (
        <>
          <Lights rig={rig} palette={palette} />
          <Turntable {...props} />
        </>
      )}
      <Ready onReady={props.onReady} />
    </Canvas>
  );
}
