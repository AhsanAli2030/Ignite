import type { ReactNode } from 'react';
import { BackgroundVideo } from './BackgroundVideo';
import { cn } from './cn';
import type { VideoOverlay } from './internal/video';
import { Container } from './Section';

const HEIGHT = {
  screen: 'min-h-[calc(100svh-var(--header-height,0px))]',
  tall: 'min-h-[78svh]',
  band: 'min-h-[56svh]',
} as const;

const ALIGN = { start: 'justify-start', center: 'justify-center', end: 'justify-end' } as const;

export interface VideoBandProps {
  /** `video:<key>`. */
  src: string;
  /** How tall: screen (a hero: the viewport under the header), tall, band (default). */
  height?: keyof typeof HEIGHT;
  /** Where the words sit, top to bottom. */
  align?: keyof typeof ALIGN;
  overlay?: VideoOverlay;
  position?: string;
  /** The page's first section: its poster loads first. */
  priority?: boolean;
  /** The Container's width. */
  width?: 'narrow' | 'default' | 'wide' | 'full';
  id?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * A whole section on a clip: the ink tone (light words on a dark veil), the video behind, the words in a Container on
 * top. For a hero, `height="screen" priority`. The words are in the HTML and read on the poster alone.
 */
export function VideoBand({ src, height = 'band', align = 'end', overlay = 'soft', position, priority, width = 'default', id, className, children }: VideoBandProps) {
  return (
    <section id={id} data-tone="cinema" className={cn('relative isolate flex flex-col overflow-hidden', HEIGHT[height], ALIGN[align], className)}>
      <BackgroundVideo src={src} overlay={overlay} position={position} priority={priority} className="-z-10" />
      <Container width={width} className="relative py-[clamp(3rem,8vw,7rem)]">
        {children}
      </Container>
    </section>
  );
}
