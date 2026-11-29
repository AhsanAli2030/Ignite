'use client';

import { motion, useTransform, type MotionValue } from 'motion/react';
import { useRef } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';

export interface ShutterRevealProps {
  src: string;
  alt?: string;
  /** blinds: slats turning open; iris: a circle opening; curtain: two doors swinging back; shutter: rows flipping; diagonal: a slanted wipe. */
  kind?: 'blinds' | 'iris' | 'curtain' | 'shutter' | 'diagonal';
  /** '4/3', '16/9', '3/4' … */
  aspect?: string;
  sizes?: string;
  className?: string;
}

function Slat({ src, i, n, vertical, progress, sizes }: { src: string; i: number; n: number; vertical: boolean; progress: MotionValue<number>; sizes: string }) {
  // each slat turns on its own share of the way, the first ones first
  const from = (i / n) * 0.45;
  const turn = useTransform(progress, [from, from + 0.55], [vertical ? 90 : -90, 0]);
  const pct = 100 / n;
  return (
    <motion.div
      className="absolute overflow-hidden"
      style={{
        ...(vertical ? { left: `${i * pct}%`, width: `${pct + 0.2}%`, top: 0, bottom: 0, rotateY: turn } : { top: `${i * pct}%`, height: `${pct + 0.2}%`, left: 0, right: 0, rotateX: turn }),
        backfaceVisibility: 'hidden',
      }}
    >
      <div className="absolute" style={vertical ? { left: `${-i * 100}%`, width: `${n * 100}%`, top: 0, bottom: 0 } : { top: `${-i * 100}%`, height: `${n * 100}%`, left: 0, right: 0 }}>
        <Photo src={src} alt="" fill sizes={sizes} />
      </div>
    </motion.div>
  );
}

/**
 * A picture that opens as it comes into view, in depth: slats turning like blinds or shutters, two doors swinging back,
 * an iris, or a slanted wipe. Tied to the scroll, so it opens as fast as the visitor reads. The plain picture without
 * JavaScript and under reduced motion.
 */
export function ShutterReveal({ src, alt = '', kind = 'blinds', aspect = '4/3', sizes = '(min-width: 768px) 50vw, 100vw', className }: ShutterRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { on, phone, raw } = useDepthCamera(ref as never, { offset: ['start end', 'center 55%'], look: false });
  const iris = useTransform(raw, [0, 1], ['circle(0% at 50% 50%)', 'circle(75% at 50% 50%)']);
  const diag = useTransform(raw, [0, 1], ['polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)', 'polygon(0% 0%, 130% 0%, 100% 100%, -30% 100%)']);
  const settle = useTransform(raw, [0, 1], [1.18, 1]);
  const left = useTransform(raw, [0.1, 1], [0, -100]);
  const right = useTransform(raw, [0.1, 1], [0, 100]);
  const box = { aspectRatio: aspect.replace('/', ' / ') };
  if (!on) {
    return <div ref={ref} className={cn('relative overflow-hidden rounded-site', className)} style={box}><Photo src={src} alt={alt} fill sizes={sizes} /></div>;
  }
  const n = phone ? 6 : 9;
  return (
    // overflow-x clip: a curtain swinging open would otherwise reach past a phone's edge and scroll the page sideways
    <div ref={ref} data-depth="" className={cn('relative rounded-site', className)} style={{ ...box, perspective: '1200px', overflowX: 'clip' }} role="img" aria-label={alt || undefined}>
      {(kind === 'blinds' || kind === 'shutter') && (
        <div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }}>
          {Array.from({ length: n }, (_, i) => <Slat key={i} src={src} i={i} n={n} vertical={kind === 'blinds'} progress={raw} sizes={sizes} />)}
        </div>
      )}
      {(kind === 'iris' || kind === 'diagonal') && (
        <motion.div className="absolute inset-0 overflow-hidden rounded-site" style={{ clipPath: kind === 'iris' ? iris : diag }}>
          <motion.div className="absolute inset-0" style={{ scale: settle }}><Photo src={src} alt="" fill sizes={sizes} /></motion.div>
        </motion.div>
      )}
      {kind === 'curtain' && (
        <>
          <div className="absolute inset-0 overflow-hidden rounded-site"><motion.div className="absolute inset-0" style={{ scale: settle }}><Photo src={src} alt="" fill sizes={sizes} /></motion.div></div>
          {/* two doors in the tone's own colour, hinged at the edges, swinging back */}
          <div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }} aria-hidden="true">
            <motion.div className="kit-curtain absolute inset-y-0 left-0 w-1/2" style={{ rotateY: left, transformOrigin: '0% 50%' }} />
            <motion.div className="kit-curtain absolute inset-y-0 right-0 w-1/2" style={{ rotateY: right, transformOrigin: '100% 50%' }} />
          </div>
        </>
      )}
    </div>
  );
}
