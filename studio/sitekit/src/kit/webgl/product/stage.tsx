'use client';

/**
 * The studio a product stands in, shared by every showroom canvas: light rigs made of Lightformers (no environment map
 * to download), floors, the model itself with its look on, a camera that orbits as the visitor turns it, the hotspot
 * dots kept over their points, and the finishing pass (bloom, vignette) on screens that can afford it.
 */
import { invalidate, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, MeshReflectorMaterial, useGLTF } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { SiteModelHotspot, SiteModelLook } from '../../types';
import type { Palette } from '../internal';
import { nearestYaw, type ProductControl } from './control';
import { FOV, frameDistance, paint, prepare, selectVariant, type Paint, type Prepared } from './core';

export const RIGS = ['studio', 'warm', 'cool', 'neon', 'daylight'] as const;
export type Rig = (typeof RIGS)[number];
export const FLOORS = ['shadow', 'plinth', 'mirror', 'none'] as const;
export type Floor = (typeof FLOORS)[number];

/** The light: big soft boxes and rims, tinted by the rig and the site's colours. */
export function Lights({ rig = 'studio', palette }: { rig?: Rig; palette: Palette }) {
  const warm = rig === 'warm' ? '#ffd9b0' : rig === 'cool' ? '#d6e6ff' : '#ffffff';
  const rimA = rig === 'neon' ? palette.accent : warm;
  const rimB = rig === 'neon' ? palette.mark : rig === 'daylight' ? '#cfe3ff' : warm;
  return (
    <>
      <ambientLight intensity={rig === 'neon' ? 0.15 : 0.3} />
      <directionalLight position={[3.5, 6, 4]} intensity={rig === 'daylight' ? 2.2 : 1.3} color={warm} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={rig === 'neon' ? 1.2 : 2.6} color={warm} position={[0, 5, -2]} rotation-x={Math.PI / 2} scale={[10, 6, 1]} />
        <Lightformer form="rect" intensity={rig === 'neon' ? 5 : 2} color={rimA} position={[-5, 1.5, 1]} rotation-y={Math.PI / 2} scale={[4, 8, 1]} />
        <Lightformer form="rect" intensity={rig === 'neon' ? 5 : 1.4} color={rimB} position={[5, 1.5, -1]} rotation-y={-Math.PI / 2} scale={[4, 8, 1]} />
        <Lightformer form="ring" intensity={rig === 'neon' ? 2 : 1.2} color={rig === 'neon' ? palette.accent : '#ffffff'} position={[0, 1, 6]} scale={4} />
        <Lightformer form="rect" intensity={0.6} color="#ffffff" position={[0, -3, 2]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>
    </>
  );
}

/** What the product stands on, at height `y` (its foot). */
export function FloorUnder({ kind = 'shadow', y, palette, still, phone }: { kind?: Floor; y: number; palette: Palette; still: boolean; phone: boolean }) {
  if (kind === 'none') return null;
  if (kind === 'plinth') {
    return (
      <group position={[0, y, 0]}>
        <mesh position={[0, -0.09, 0]} receiveShadow>
          <cylinderGeometry args={[1.25, 1.32, 0.18, 96]} />
          <meshStandardMaterial color={palette.surface} roughness={0.55} metalness={0.05} />
        </mesh>
        <ContactShadows position={[0, 0.002, 0]} opacity={0.5} scale={3} blur={2.2} far={1.6} frames={still ? 1 : 1} resolution={512} />
      </group>
    );
  }
  if (kind === 'mirror' && !phone) {
    return (
      <group position={[0, y, 0]}>
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]}>
          <planeGeometry args={[30, 30]} />
          <MeshReflectorMaterial resolution={512} mixBlur={1} mixStrength={0.6} blur={[300, 80]} roughness={0.75} depthScale={1} color={palette.canvas} metalness={0.4} mirror={0.4} />
        </mesh>
        <ContactShadows position={[0, 0.002, 0]} opacity={0.55} scale={4} blur={2} far={1.5} frames={1} />
      </group>
    );
  }
  return <ContactShadows position={[0, y + 0.002, 0]} opacity={0.5} scale={4} blur={2.4} far={1.6} frames={1} resolution={512} />;
}

/**
 * A model from the site, loaded once (meshopt), its own copy normalised (centred, longest side 2), with a look on: one of
 * its own variants, or its parts painted.
 */
export function useProduct(url: string, look: SiteModelLook | null | undefined): Prepared {
  // meshopt is how Studio compresses every model
  const gltf = useGLTF(url, false, true);
  const prepared = useMemo(() => prepare(gltf.scene.clone(true)), [gltf]);
  useEffect(() => {
    let alive = true;
    selectVariant(gltf as never, prepared.root, look?.variant ?? null).then(() => {
      if (!alive) return;
      paint(prepared, look?.paint as Paint | undefined);
      invalidate();
    });
    return () => { alive = false; };
  }, [gltf, prepared, look]);
  return prepared;
}

/** The model, standing on its foot at y = -floor (so floors and shadows sit at one height). */
export function Product({ prepared }: { prepared: Prepared }) {
  return <primitive object={prepared.root} />;
}

/** Re-renders the canvas whenever the page's controls move (needed while it only draws on demand). */
export function useWake(ctl: ProductControl) {
  useEffect(() => ctl.subscribe(() => invalidate()), [ctl]);
}

const damp = THREE.MathUtils.damp;

/**
 * The camera, orbiting the product as the visitor turns it: damped towards the control's goal, flicks decaying, turning
 * slowly on its own after a pause (unless still), coming round to a hotspot it was sent to. `offset` slides the product
 * across the frame (−1 left … 1 right), for words beside it.
 */
export function OrbitCamera({ ctl, radius, still, offset = 0, lift = 0, margin = 1.08, autoSpeed = 0.22 }: { ctl: ProductControl; radius: number; still: boolean; offset?: number; lift?: number; margin?: number; autoSpeed?: number }) {
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3());
  const aim = useRef(new THREE.Vector3());
  useEffect(() => {
    (camera as THREE.PerspectiveCamera).fov = FOV;
    camera.near = 0.01;
    camera.far = 100;
    camera.updateProjectionMatrix();
  }, [camera]);
  useFrame((_, dt) => {
    const now = performance.now();
    if (!still && ctl.autoTurn && !ctl.focus && now - ctl.touchedAt > 2600) ctl.goal.yaw -= dt * autoSpeed;
    if (Math.abs(ctl.velocity) > 0.01 && now - ctl.touchedAt > 30) {
      ctl.goal.yaw += ctl.velocity * dt;
      ctl.velocity *= Math.pow(0.04, dt);
    }
    const lambda = still ? 1000 : 6;
    const n = ctl.now;
    n.yaw = damp(n.yaw, ctl.goal.yaw, lambda, dt);
    n.pitch = damp(n.pitch, ctl.goal.pitch, lambda, dt);
    n.zoom = damp(n.zoom, ctl.goal.zoom, lambda, dt);
    const aspect = size.width / Math.max(1, size.height);
    const d = frameDistance(radius, aspect, margin) / n.zoom;
    aim.current.set(...(ctl.focus ?? [0, 0, 0]));
    target.current.lerp(aim.current, still ? 1 : 1 - Math.exp(-5 * dt));
    camera.position.set(Math.sin(n.yaw) * Math.cos(n.pitch) * d, Math.sin(n.pitch) * d + lift, Math.cos(n.yaw) * Math.cos(n.pitch) * d).add(target.current);
    camera.lookAt(target.current);
    // slide the product across the frame without changing the angle: a view offset
    const cam = camera as THREE.PerspectiveCamera;
    if (offset) cam.setViewOffset(size.width, size.height, -offset * size.width * 0.25, 0, size.width, size.height);
    else if (cam.view) cam.clearViewOffset();
    const moving = Math.abs(n.yaw - ctl.goal.yaw) + Math.abs(n.pitch - ctl.goal.pitch) + Math.abs(n.zoom - ctl.goal.zoom) > 1e-4 || target.current.distanceToSquared(aim.current) > 1e-6;
    if (moving || Math.abs(ctl.velocity) > 0.01) invalidate();
  });
  return null;
}

/** Turns the camera to face a hotspot: round to its side, a little closer, looking at it. */
export function goTo(ctl: ProductControl, h: SiteModelHotspot | null, zoom = 1.7) {
  if (!h) {
    ctl.set({ focus: null, goal: { ...ctl.goal, zoom: 1 } });
    return;
  }
  const [x, y, z] = h.normal;
  const flat = Math.hypot(x, z);
  const yaw = flat < 0.25 ? ctl.goal.yaw : nearestYaw(ctl.goal.yaw, Math.atan2(x, z));
  const pitch = Math.max(-0.1, Math.min(1.2, Math.atan2(y, Math.max(flat, 1e-3)) * 0.7 + 0.15));
  ctl.velocity = 0;
  ctl.touchedAt = performance.now();
  ctl.set({ focus: h.point.map((v) => v * 0.6) as [number, number, number], goal: { yaw, pitch, zoom } });
}

/**
 * Keeps each hotspot's dot (an element in ctl.dots, by id) over its point, and hides the ones facing away. The canvas's
 * own box is the dots' box.
 */
export function HotspotTracker({ ctl, hotspots, space }: { ctl: ProductControl; hotspots: SiteModelHotspot[]; space?: { current: THREE.Object3D | null } }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const n = useMemo(() => new THREE.Vector3(), []);
  const toCam = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const h of hotspots) {
      const el = ctl.dots.get(h.id);
      if (!el) continue;
      // the points are in the model's normalised space: the group holding it (a piece may move or turn that)
      v.set(...h.point);
      n.set(...h.normal);
      const s = space?.current;
      if (s) {
        v.applyMatrix4(s.matrixWorld);
        n.transformDirection(s.matrixWorld);
      }
      toCam.copy(camera.position).sub(v).normalize();
      const shown = n.dot(toCam) > -0.15;
      v.project(camera);
      el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -50%)`;
      el.dataset.hidden = shown && v.z < 1 ? 'false' : 'true';
    }
  });
  return null;
}
