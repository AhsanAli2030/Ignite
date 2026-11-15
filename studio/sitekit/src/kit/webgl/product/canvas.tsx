'use client';

/**
 * One product on a canvas: the inspector (ProductViewer, Configurator3D), the hero that leans towards the pointer
 * (ProductHero), the scroll tour (ModelTour) and the exploded view (ExplodedView). Loaded only when the piece nears the
 * screen; the page's controls drive it through a ProductControl.
 */
import { Canvas, invalidate, useFrame } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SiteModelHotspot } from '../../types';
import type { Palette } from '../internal';
import type { ProductControl } from './control';
import { explodeVectors } from './core';
import { FloorUnder, HotspotTracker, Lights, OrbitCamera, useProduct, useWake, type Floor, type Rig } from './stage';

export type ProductMode = 'viewer' | 'hero' | 'tour' | 'explode';

export interface ProductCanvasProps {
  url: string;
  ctl: ProductControl;
  mode: ProductMode;
  palette: Palette;
  still: boolean;
  running: boolean;
  phone: boolean;
  hotspots?: SiteModelHotspot[];
  rig?: Rig;
  floor?: Floor;
  /** Slides the product across the frame (−1 left … 1 right), for words beside it. */
  offset?: number;
  /** A soft bloom on the highlights, on screens that keep up. */
  fx?: boolean;
  onReady: () => void;
  onLost: () => void;
}

function Scene({ url, ctl, mode, palette, still, phone, hotspots = [], rig, floor, offset }: ProductCanvasProps) {
  const [look, setLook] = useState(ctl.look);
  useEffect(() => ctl.subscribe(() => setLook(ctl.look)), [ctl]);
  useWake(ctl);
  const prepared = useProduct(url, look);
  const holder = useRef<THREE.Group>(null);
  const entered = useRef(still ? 1 : 0);
  const parts = useMemo(() => (mode === 'explode' ? explodeVectors(prepared) : []), [mode, prepared]);
  const spread = useRef(0);

  useFrame((_, dt) => {
    const g = holder.current;
    if (!g) return;
    if (mode === 'hero') {
      // drops in and settles, then leans towards the pointer
      entered.current = still ? 1 : THREE.MathUtils.damp(entered.current, 1, 2.6, dt);
      const e = entered.current;
      g.position.y = (1 - e) * 0.9;
      const [px, py] = ctl.pointer;
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, still ? 0 : py * 0.12, 4, dt);
      g.rotation.z = THREE.MathUtils.damp(g.rotation.z, still ? 0 : -px * 0.05, 4, dt);
      g.rotation.y = (1 - e) * -1.6 + (still ? 0 : px * 0.25);
      if (e < 0.999 || Math.abs(px) + Math.abs(py) > 0) invalidate();
    }
    if (mode === 'explode' && parts.length) {
      spread.current = still ? ctl.explode : THREE.MathUtils.damp(spread.current, ctl.explode, 8, dt);
      for (const p of parts) p.mesh.position.copy(p.home).addScaledVector(p.out, spread.current);
      if (Math.abs(spread.current - ctl.explode) > 1e-3) invalidate();
    }
  });

  const radius = mode === 'explode' ? prepared.radius * 1.9 : prepared.radius;
  return (
    <>
      <group ref={holder}>
        <primitive object={prepared.root} />
      </group>
      <FloorUnder kind={mode === 'explode' ? 'none' : floor} y={-prepared.floor} palette={palette} still={still} phone={phone} />
      <OrbitCamera ctl={ctl} radius={radius} still={still} offset={offset} margin={mode === 'hero' ? 1.02 : mode === 'tour' ? 1.15 : 1.1} autoSpeed={mode === 'hero' ? 0.16 : 0.22} />
      {hotspots.length > 0 && <HotspotTracker ctl={ctl} hotspots={hotspots} space={holder} />}
    </>
  );
}

/** Builds when the first frame is up. */
function Ready({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    requestAnimationFrame(onReady);
  });
  return null;
}

export default function ProductCanvas(props: ProductCanvasProps) {
  const { palette, still, running, phone, rig, fx = true, onLost } = props;
  const [good, setGood] = useState(true);
  return (
    <Canvas
      dpr={[1, phone ? 1.5 : 2]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0.6, 6], fov: 30 }}
      frameloop={!running ? 'never' : still ? 'demand' : 'always'}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); }, { once: true });
      }}
    >
      <PerformanceMonitor onDecline={() => setGood(false)} />
      <Lights rig={rig} palette={palette} />
      <Suspense fallback={null}>
        <Scene {...props} />
        <Ready onReady={props.onReady} />
      </Suspense>
      {fx && good && !phone && !still && (
        <EffectComposer multisampling={4}>
          <Bloom intensity={0.35} luminanceThreshold={0.85} mipmapBlur />
        </EffectComposer>
      )}
    </Canvas>
  );
}
