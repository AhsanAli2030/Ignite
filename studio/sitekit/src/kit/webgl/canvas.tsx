'use client';

/**
 * The three.js side of the WebGL pieces: loaded only when a scene comes near the screen (Scene3D, Model3D and
 * SceneSection import() it), so a page pays for it only where it draws. Scenes take the site's colours, light themselves
 * with Lightformers (no environment map to download) and, given a scroll progress, move with the page.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Float, Lightformer, MeshDistortMaterial, MeshTransmissionMaterial, PointMaterial, Points, Stage, useGLTF } from '@react-three/drei';
import type { MotionValue } from 'motion/react';
import { Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import type { Palette } from './internal';

export const PRESETS = ['blob', 'glass', 'particles', 'waves', 'terrain', 'orbit', 'ribbons', 'pedestal', 'liquid', 'crystal'] as const;
export type Preset = (typeof PRESETS)[number];

type SceneOpts = { palette: Palette; still: boolean; seed: number; intensity: number; progress?: MotionValue<number>; phone: boolean; pointer: { current: [number, number] } };

/** A small, seeded random: the same scene every visit. */
function seeded(seed: number) {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

const p = (o: SceneOpts) => o.progress?.get() ?? 0;

function Lights({ palette }: { palette: Palette }) {
  return (
    <>
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 6, 5]} intensity={1.4} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.4} color="#ffffff" position={[0, 5, -6]} scale={[12, 4, 1]} />
        <Lightformer form="ring" intensity={3} color={palette.accent} position={[-5, 1, 3]} scale={3} />
        <Lightformer form="rect" intensity={1.6} color={palette.mark} position={[6, 2, 2]} rotation-y={-Math.PI / 2} scale={[5, 7, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" position={[0, -4, 3]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>
    </>
  );
}

function Blob(o: SceneOpts) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (!o.still) m.rotation.y += dt * 0.12;
    m.rotation.x = p(o) * 0.9;
    m.position.y = -p(o) * 0.8;
  });
  return (
    <mesh ref={ref} scale={o.phone ? 1.25 : 1.65}>
      <icosahedronGeometry args={[1, o.phone ? 48 : 96]} />
      <MeshDistortMaterial color={o.palette.accent} distort={0.32 * o.intensity} speed={o.still ? 0 : 1.3} roughness={0.12} metalness={0.3} />
    </mesh>
  );
}

function Glass(o: SceneOpts) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!o.still) g.rotation.y += dt * 0.08;
    g.rotation.x = p(o) * 0.6;
  });
  const mat = { thickness: 0.8, roughness: 0.04, transmission: 1, ior: 1.35, chromaticAberration: 0.06, backside: true, samples: o.phone ? 3 : 6, resolution: o.phone ? 256 : 512 } as const;
  return (
    <group ref={group}>
      {/* something to see through the glass: the accent behind it */}
      <mesh position={[0.6, 0.3, -2.4]}><sphereGeometry args={[1.2, 48, 48]} /><meshStandardMaterial color={o.palette.accent} roughness={0.4} /></mesh>
      <mesh position={[-1.4, -0.6, -2]}><sphereGeometry args={[0.7, 48, 48]} /><meshStandardMaterial color={o.palette.mark} roughness={0.4} /></mesh>
      <Float speed={o.still ? 0 : 1.2} rotationIntensity={0.6} floatIntensity={0.8}>
        <mesh scale={o.phone ? 0.8 : 1}><torusKnotGeometry args={[0.9, 0.32, 220, 32]} /><MeshTransmissionMaterial {...mat} color="#ffffff" /></mesh>
      </Float>
      <Float speed={o.still ? 0 : 1.6} rotationIntensity={1} floatIntensity={1.2}>
        <mesh position={[2.1, 0.9, 0.4]} scale={0.55}><icosahedronGeometry args={[1, 0]} /><MeshTransmissionMaterial {...mat} color="#ffffff" /></mesh>
      </Float>
    </group>
  );
}

function Particles(o: SceneOpts) {
  const ref = useRef<THREE.Points>(null);
  const [positions, colors] = useMemo(() => {
    const rnd = seeded(o.seed);
    const n = o.phone ? 3200 : 7000;
    const arr = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const inner = new THREE.Color(o.palette.ink);
    const outer = new THREE.Color(o.palette.accent);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // a spiral galaxy: arms, a bright core, scatter
      const arm = i % 3;
      const r = Math.pow(rnd(), 0.7) * 4.2;
      const a = r * 1.4 + (arm * Math.PI * 2) / 3 + (rnd() - 0.5) * (0.35 + r * 0.12);
      arr.set([Math.cos(a) * r, (rnd() - 0.5) * 0.4 * (1.25 - r / 4.2), Math.sin(a) * r], i * 3);
      c.copy(inner).lerp(outer, Math.min(1, r / 2.6));
      col.set([c.r, c.g, c.b], i * 3);
    }
    return [arr, col];
  }, [o.seed, o.phone, o.palette]);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (!o.still) m.rotation.y += dt * 0.05;
    m.rotation.x = 0.55 + p(o) * 0.5;
  });
  return (
    <group position={[o.phone ? 0 : 1.4, 0, 0]}>
      <Points ref={ref} positions={positions} colors={colors} stride={3}>
        <PointMaterial transparent vertexColors size={o.phone ? 0.06 : 0.05} sizeAttenuation depthWrite={false} blending={THREE.AdditiveBlending} />
      </Points>
    </group>
  );
}

function Waves(o: SceneOpts) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const side = o.phone ? 26 : 40;
  const count = side * side;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colours = useMemo(() => [new THREE.Color(o.palette.mark), new THREE.Color(o.palette.accent), new THREE.Color(o.palette.ink)], [o.palette]);
  const time = useRef(0);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (!o.still) time.current += dt * 0.8;
    const t = time.current + p(o) * 4;
    let i = 0;
    const c = new THREE.Color();
    for (let x = 0; x < side; x++) for (let z = 0; z < side; z++) {
      const h = Math.sin(x * 0.32 + t) * Math.cos(z * 0.28 + t * 0.8) * 0.6 * o.intensity + 0.7;
      dummy.position.set((x - side / 2) * 0.24, h / 2 - 0.6, (z - side / 2) * 0.24);
      dummy.scale.set(1, Math.max(0.05, h), 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      c.copy(colours[0]).lerp(colours[1], Math.min(1, Math.max(0, (h - 0.2) / 1.2)));
      m.setColorAt(i, c);
      i++;
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} rotation={[0.5, 0.6, 0]}>
      <boxGeometry args={[0.2, 1, 0.2]} />
      <meshStandardMaterial roughness={0.35} metalness={0.15} />
    </instancedMesh>
  );
}

function Terrain(o: SceneOpts) {
  const ref = useRef<THREE.Group>(null);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(26, 26, o.phone ? 90 : 160, o.phone ? 90 : 160);
    const rnd = seeded(o.seed);
    const waves = Array.from({ length: 5 }, () => ({ fx: 0.15 + rnd() * 0.5, fy: 0.15 + rnd() * 0.5, ph: rnd() * 6, amp: 0.25 + rnd() * 0.6 }));
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const h = waves.reduce((s, w) => s + Math.sin(x * w.fx + w.ph) * Math.cos(y * w.fy + w.ph) * w.amp, 0);
      pos.setZ(i, h * o.intensity);
    }
    g.computeVertexNormals();
    return g;
  }, [o.seed, o.phone, o.intensity]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (!o.still) g.position.z = (g.position.z + dt * 0.35) % 4;
    g.rotation.z = p(o) * 0.4;
  });
  return (
    <group ref={ref} rotation={[-Math.PI / 2.3, 0, 0]} position={[0, -1.4, 0]}>
      <mesh geometry={geometry}><meshStandardMaterial color={o.palette.surface} roughness={0.9} /></mesh>
      <mesh geometry={geometry} position={[0, 0, 0.005]}><meshBasicMaterial color={o.palette.mark} wireframe transparent opacity={0.55} /></mesh>
    </group>
  );
}

function Orbit(o: SceneOpts) {
  const group = useRef<THREE.Group>(null);
  const shapes = useMemo(() => {
    const rnd = seeded(o.seed);
    const colours = [o.palette.accent, o.palette.mark, o.palette.ink, o.palette.muted];
    return Array.from({ length: o.phone ? 6 : 9 }, (_, i) => ({
      kind: i % 3, colour: colours[i % colours.length],
      pos: [(rnd() - 0.5) * 6, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3] as [number, number, number],
      scale: 0.35 + rnd() * 0.55,
    }));
  }, [o.seed, o.phone, o.palette]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!o.still) g.rotation.y += dt * 0.06;
    g.position.y = p(o) * 1.2;
  });
  return (
    <group ref={group}>
      {shapes.map((s, i) => (
        <Float key={i} speed={o.still ? 0 : 1 + (i % 3) * 0.4} rotationIntensity={1.2} floatIntensity={1.4}>
          <mesh position={s.pos} scale={s.scale}>
            {s.kind === 0 ? <sphereGeometry args={[1, 48, 48]} /> : s.kind === 1 ? <torusGeometry args={[0.8, 0.32, 32, 96]} /> : <boxGeometry args={[1.3, 1.3, 1.3]} />}
            <meshPhysicalMaterial color={s.colour} roughness={0.25} metalness={0.1} clearcoat={1} clearcoatRoughness={0.15} />
          </mesh>
        </Float>
      ))}
      <ContactShadows position={[0, -2.2, 0]} opacity={0.35} scale={14} blur={2.6} far={4} />
    </group>
  );
}

function Ribbons(o: SceneOpts) {
  const group = useRef<THREE.Group>(null);
  const tubes = useMemo(() => {
    const rnd = seeded(o.seed);
    return [o.palette.accent, o.palette.mark, o.palette.ink].map((colour, k) => {
      const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.9 + k * 2.1) * (1.6 + rnd()), (i - 4) * 0.45, Math.sin(i * 0.9 + k * 2.1) * (1.6 + rnd())));
      return { colour, geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.09 + k * 0.03, 20, false) };
    });
  }, [o.seed, o.palette]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!o.still) g.rotation.y += dt * 0.1;
    g.rotation.x = 0.3 + p(o) * 0.6;
  });
  return (
    <group ref={group} scale={o.phone ? 0.75 : 1}>
      {tubes.map((t, i) => <mesh key={i} geometry={t.geometry}><meshPhysicalMaterial color={t.colour} roughness={0.2} metalness={0.2} clearcoat={1} /></mesh>)}
    </group>
  );
}


function Pedestal(o: SceneOpts) {
  const top = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    const g = top.current;
    if (!g) return;
    if (!o.still) g.rotation.y += dt * 0.35;
    g.position.y = 0.55 + (o.still ? 0 : Math.sin(state.clock.elapsedTime * 1.1) * 0.08) - p(o) * 0.4;
  });
  return (
    <group position={[o.phone ? 0 : 1.3, -0.25, 0]} scale={o.phone ? 0.7 : 0.85}>
      <mesh position={[0, -0.75, 0]}><cylinderGeometry args={[1.6, 1.7, 0.4, 96]} /><meshStandardMaterial color={o.palette.surface} roughness={0.5} /></mesh>
      <mesh position={[0, -0.38, 0]}><cylinderGeometry args={[1.15, 1.2, 0.34, 96]} /><meshStandardMaterial color={o.palette.surface} roughness={0.45} /></mesh>
      <group ref={top}>
        <mesh><torusKnotGeometry args={[0.42, 0.15, 220, 32]} /><meshPhysicalMaterial color={o.palette.accent} roughness={0.15} metalness={0.2} clearcoat={1} /></mesh>
      </group>
      <ContactShadows position={[0, -0.2, 0]} opacity={0.45} scale={4} blur={2.4} far={2} />
    </group>
  );
}

function Liquid(o: SceneOpts) {
  // glossy drops that wobble as they drift, one following the pointer
  const drops = useMemo(() => {
    const rnd = seeded(o.seed);
    return Array.from({ length: o.phone ? 4 : 6 }, (_, i) => ({ ph: rnd() * 6, sp: 0.25 + rnd() * 0.35, r: 0.8 + rnd() * 1.1, size: i === 0 ? 1.05 : 0.28 + rnd() * 0.4, tilt: rnd() * 0.8 }));
  }, [o.seed, o.phone]);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!o.still) t.current += dt;
    const [px, py] = o.pointer.current;
    drops.forEach((d, i) => {
      const m = refs.current[i];
      if (!m) return;
      if (i === 0) {
        m.position.x = THREE.MathUtils.damp(m.position.x, px * 0.5, 2.5, dt);
        m.position.y = THREE.MathUtils.damp(m.position.y, -py * 0.4 - p(o) * 0.5, 2.5, dt);
        return;
      }
      const a = t.current * d.sp + d.ph;
      m.position.set(Math.cos(a) * d.r * 1.3, Math.sin(a * 1.3) * d.r * 0.55 + Math.sin(d.tilt) * 0.3 - p(o) * 0.4, Math.sin(a) * d.r * 0.7);
    });
  });
  return (
    <group position={[o.phone ? 0 : 1.3, 0, 0]}>
      {drops.map((d, i) => (
        <mesh key={i} ref={(m) => { refs.current[i] = m; }} scale={d.size}>
          <sphereGeometry args={[1, o.phone ? 48 : 96, o.phone ? 48 : 96]} />
          <MeshDistortMaterial color={i % 3 === 2 ? o.palette.mark : o.palette.accent} distort={(i === 0 ? 0.35 : 0.25) * o.intensity} speed={o.still ? 0 : 1.6} roughness={0.06} metalness={0.1} />
        </mesh>
      ))}
    </group>
  );
}

function Crystal(o: SceneOpts) {
  const group = useRef<THREE.Group>(null);
  const shards = useMemo(() => {
    const rnd = seeded(o.seed);
    return Array.from({ length: o.phone ? 4 : 6 }, (_, i) => ({
      pos: [(rnd() - 0.5) * 2.8, (rnd() - 0.5) * 2.2, (rnd() - 0.5) * 1.2] as [number, number, number],
      rot: [rnd() * 3, rnd() * 3, rnd() * 3] as [number, number, number],
      scale: 0.3 + rnd() * 0.38, kind: i % 2,
    }));
  }, [o.seed, o.phone]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!o.still) g.rotation.y += dt * 0.07;
    g.rotation.x = p(o) * 0.5;
  });
  const mat = { thickness: 0.6, roughness: 0.02, transmission: 1, ior: 1.5, chromaticAberration: 0.08, backside: true, samples: o.phone ? 3 : 5, resolution: o.phone ? 256 : 512 } as const;
  return (
    <group position={[o.phone ? 0 : 1.3, 0, 0]}>
      <mesh position={[0.4, 0.2, -3]}><sphereGeometry args={[1.2, 48, 48]} /><meshStandardMaterial color={o.palette.accent} emissive={o.palette.accent} emissiveIntensity={0.35} roughness={0.5} /></mesh>
      <group ref={group}>
        {shards.map((s, i) => (
          <Float key={i} speed={o.still ? 0 : 1 + (i % 3) * 0.3} rotationIntensity={0.8} floatIntensity={0.8}>
            <mesh position={s.pos} rotation={s.rot} scale={s.scale}>
              {s.kind ? <octahedronGeometry args={[1, 0]} /> : <icosahedronGeometry args={[1, 0]} />}
              <MeshTransmissionMaterial {...mat} color="#ffffff" distortion={0.15} />
            </mesh>
          </Float>
        ))}
      </group>
    </group>
  );
}

/** Every scene leans a little towards the pointer (or a finger), and the camera drifts with it. */
function Lean({ o, children }: { o: SceneOpts; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const home = useMemo(() => camera.position.clone(), [camera]);
  useFrame((_, dt) => {
    if (o.still || !g.current) return;
    const [px, py] = o.pointer.current;
    g.current.rotation.y = THREE.MathUtils.damp(g.current.rotation.y, px * 0.18, 2.5, dt);
    g.current.rotation.x = THREE.MathUtils.damp(g.current.rotation.x, py * 0.1, 2.5, dt);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, home.x + px * 0.35, 2, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, home.y - py * 0.2, 2, dt);
    camera.lookAt(0, 0, 0);
  });
  return <group ref={g}>{children}</group>;
}

/** The pointer over the page, as -1 … 1 across the scene's own box: the scene sits behind words, so it listens on the window. */
function usePagePointer(still: boolean) {
  const pointer = useRef<[number, number]>([0, 0]);
  const { gl } = useThree();
  useEffect(() => {
    if (still) return;
    const on = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      if (e.clientY < r.top - 100 || e.clientY > r.bottom + 100) return;
      pointer.current = [Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))];
    };
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, [gl, still]);
  return pointer;
}

const SCENES: Record<Preset, (o: SceneOpts) => React.ReactElement> = { blob: Blob, glass: Glass, particles: Particles, waves: Waves, terrain: Terrain, orbit: Orbit, ribbons: Ribbons, pedestal: Pedestal, liquid: Liquid, crystal: Crystal };

function ModelScene({ url, autoRotate, ...o }: SceneOpts & { url: string; autoRotate: boolean }) {
  // meshopt is how Studio compresses every model
  const { scene } = useGLTF(url, false, true);
  const group = useRef<THREE.Group>(null);
  const turn = useRef(0);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (autoRotate && !o.still) turn.current += dt * 0.22;
    g.rotation.y = turn.current + p(o) * Math.PI * 1.1;
  });
  return (
    <Stage environment={null} intensity={0.5} shadows="contact" adjustCamera={1.35}>
      <group ref={group}><primitive object={scene} /></group>
    </Stage>
  );
}

export interface SceneCanvasProps {
  preset?: Preset;
  model?: string;
  palette: Palette;
  still: boolean;
  /** Draw frames (off while the scene is off screen). */
  running: boolean;
  seed?: number;
  intensity?: number;
  autoRotate?: boolean;
  progress?: MotionValue<number>;
  phone: boolean;
  onReady: () => void;
  onLost: () => void;
}

/** One canvas: a procedural preset or a model, lit, transparent over the section's own colour. */
/** The drawn scene, given the page's pointer. */
function Drawn({ preset, ...rest }: Omit<SceneOpts, 'pointer'> & { preset: Preset }) {
  const pointer = usePagePointer(rest.still);
  const o: SceneOpts = { ...rest, pointer };
  const Scene = SCENES[preset] ?? Blob;
  return <Lean o={o}><Scene {...o} /></Lean>;
}

export default function SceneCanvas({ preset = 'blob', model, palette, still, running, seed = 7, intensity = 1, autoRotate = true, progress, phone, onReady, onLost }: SceneCanvasProps) {
  const o = { palette, still, seed, intensity: Math.max(0.2, Math.min(2, intensity)), progress, phone, pointer: { current: [0, 0] as [number, number] } };
  return (
    <Canvas
      dpr={[1, phone ? 1.5 : 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: preset === 'waves' ? [0, 3.2, 6.5] : [0, 0, 6], fov: 40 }}
      frameloop={still ? 'demand' : running ? 'always' : 'never'}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); }, { once: true });
        requestAnimationFrame(onReady);
      }}
    >
      <Lights palette={palette} />
      <Suspense fallback={null}>{model ? <ModelScene url={model} autoRotate={autoRotate} {...o} /> : <Drawn preset={preset} {...o} />}</Suspense>
    </Canvas>
  );
}
