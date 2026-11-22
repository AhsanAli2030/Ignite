'use client';

import { motion, useTransform } from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';
import { sitePicture } from './media';

export interface SubjectTitleProps {
  /** `scene:<key>`: a photo Studio prepared, with a clean cut-out of its subject (a person, a product). */
  scene: string;
  /** The giant title that stands behind the subject: one to three short words. */
  title: string;
  as?: 'h1' | 'h2';
  /** frame: the photo draws back into a frame as the page scrolls and the subject stays out over its edge. */
  frame?: boolean;
  /** The line and the action, in front, low on the screen. */
  children?: ReactNode;
  className?: string;
}

/**
 * The subject in front of its own title: the photo's background, then a giant title, then the subject cut out of the
 * same photo, so the words stand behind the person or the thing like a magazine cover. The photo keeps its own shape
 * (a portrait stands whole in a wide screen, the rest of the screen is its background, softened); as the page scrolls the
 * planes part, and with `frame` the photo draws back into a frame while the subject stays out over its edge. The words
 * in `children` sit in front, low down. The same layers, still, without JavaScript and under reduced motion. On the
 * cinema tone. If the photo has no clean cut-out, the title simply sits over it.
 */
export function SubjectTitle({ scene, title, as: Tag = 'h1', frame = true, children, className }: SubjectTitleProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress, lookX } = useDepthCamera(ref);
  const pic = sitePicture(scene);
  const back = useTransform(progress, [0, 1], ['0%', '10%']);
  const titleY = useTransform(progress, [0, 1], ['0%', '40%']);
  const spread = useTransform(progress, [0, 1], ['-0.01em', phone ? '0.02em' : '0.07em']);
  const lift = useTransform(progress, [0, 1], ['0%', '-4%']);
  const grow = useTransform(progress, [0, 1], [1, 1.05]);
  const inset = useTransform(progress, [0, 0.55], ['inset(0% 0% 0% 0% round 0px)', 'inset(10% 7% 0% 7% round var(--radius-site))']);
  const leanX = useTransform(lookX, [-1, 1], [-14, 14]);
  if (!pic) return null;
  const ratio = pic.width / pic.height;
  const cut = pic.cutout;
  // the photo at its own shape, as tall as the screen and standing on its bottom edge: a portrait stands whole in a wide
  // screen; a wide photo on a phone is cropped at the sides, around its subject
  // (a little shorter on a phone, so the head clears the title)
  const tall = phone ? 0.86 : 1;
  const box: CSSProperties = { aspectRatio: `${pic.width} / ${pic.height}`, height: `${tall * 100}%`, left: `${50 - (pic.focal[0] - 0.5) * (ratio > 1 ? 60 : 20)}%` };
  // the title sits just above the subject's head, which covers its lower part: like a cover, it still reads
  const head = (1 - tall + pic.box[1] * tall) * 100;
  const titleTop = `max(9%, calc(${(head + 5).toFixed(1)}% - 0.78 * var(--st-size)))`;
  return (
    <section ref={ref} data-tone="cinema" data-depth="" className={cn('relative isolate flex min-h-[calc(100svh-var(--header-flow,0px))] flex-col justify-end overflow-hidden', className)}>
      {/* the rest of the screen: the background, wide, soft and dark */}
      <div aria-hidden="true" className="absolute inset-0 -z-40">
        <Photo src={cut ? pic.back : pic.photo} alt="" fill sizes="40vw" imgClassName="scale-110 blur-2xl" />
        <span className="absolute inset-0 bg-canvas opacity-60" />
      </div>
      <motion.div aria-hidden="true" className="absolute bottom-0 -z-30 -translate-x-1/2" style={{ ...box, ...(on && frame ? { clipPath: inset } : {}) }}>
        <motion.div className="absolute inset-0" style={on ? { y: back } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cut ? pic.back : pic.photo} alt="" decoding="async" fetchPriority="high" className="h-full w-full object-cover" />
        </motion.div>
        <span className="kit-video-scrim" data-strength="soft" />
      </motion.div>
      {/* the title is the page's real heading; the subject in front hides some of it, as on a cover */}
      <div className="pointer-events-none absolute inset-x-0 -z-20 flex justify-center px-[var(--gutter)] [--st-size:clamp(4rem,1rem+14vw,16rem)]" style={{ top: titleTop }}>
        {/* the subject stands in front of the title on purpose: what is behind its letters is partly the subject */}
        <motion.div data-fit-skip="" style={on ? { y: titleY, x: leanX } : undefined}>
          <Tag className="text-center font-heading text-[length:var(--st-size)] font-bold uppercase leading-[0.82]">
            <motion.span className="block" style={on ? { letterSpacing: spread } : undefined}>{title}</motion.span>
          </Tag>
        </motion.div>
      </div>
      {cut && (
        <motion.div aria-hidden="true" className="pointer-events-none absolute bottom-0 -z-10 -translate-x-1/2" style={{ ...box, ...(on ? { y: lift, scale: grow, transformOrigin: '50% 100%' } : {}) }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pic.subject} alt="" decoding="async" className="h-full w-full object-cover" />
        </motion.div>
      )}
      <div className="kit-subject-foot relative pb-[clamp(2rem,6vh,4rem)] pt-24">{children}</div>
    </section>
  );
}
