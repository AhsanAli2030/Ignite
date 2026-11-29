import type { ReactNode } from 'react';
import { BackgroundVideo } from './BackgroundVideo';
import { Film, type FilmProps } from './cinema/Film';
import { cn } from './cn';
import { type VideoOverlayInput } from './internal/video';
import { Container } from './Section';

const HEIGHT = {
  screen: 'min-h-[calc(100svh-var(--header-flow,0px))]',
  tall: 'min-h-[78svh]',
  band: 'min-h-[56svh]',
  /** A cinema frame: 2.39 to 1, wide and short, like a film still. */
  scope: 'aspect-[2.39/1] min-h-[22rem] max-md:aspect-auto max-md:min-h-[60svh]',
} as const;

const ALIGN = { start: 'justify-start', center: 'justify-center', end: 'justify-end' } as const;
/** Where the words sit, from the words a writer reaches for ('top', 'bottom', 'left-low' …): anything else keeps the default. */
const alignOf = (a: string | undefined): keyof typeof ALIGN => {
  const w = String(a ?? 'end').toLowerCase();
  if (w in ALIGN) return w as keyof typeof ALIGN;
  if (/top|upper|high/.test(w)) return 'start';
  if (/center|centre|middle/.test(w)) return 'center';
  return 'end';
};

export interface VideoBandProps {
  /** `video:<key>`. */
  src: string;
  /** How tall: screen (a hero: the viewport under the header), tall, band (default). */
  height?: keyof typeof HEIGHT;
  /** Where the words sit, top to bottom. */
  align?: keyof typeof ALIGN | 'top' | 'middle' | 'bottom' | (string & {});
  overlay?: VideoOverlayInput;
  position?: string;
  /** The page's first section: its poster loads first. */
  priority?: boolean;
  /** The Container's width. */
  width?: 'narrow' | 'default' | 'wide' | 'full';
  id?: string;
  /** The film over the clip: grain and vignette (`true`), or say which, with cinema bars and light leaks. */
  film?: boolean | FilmProps;
  className?: string;
  children?: ReactNode;
}

/**
 * A whole section on a clip: the ink tone (light words on a dark veil), the video behind, the words in a Container on
 * top. For a hero, `height="screen" priority`. The words are in the HTML and read on the poster alone.
 */
export function VideoBand({ src, height = 'band', align = 'end', overlay = 'soft', position, priority, width = 'default', id, film, className, children }: VideoBandProps) {
  return (
    <section id={id} data-tone="cinema" className={cn('relative isolate flex flex-col overflow-hidden', HEIGHT[height], ALIGN[alignOf(align)], className)}>
      <BackgroundVideo src={src} overlay={overlay} position={position} priority={priority} className="-z-10" />
      {film && <Film {...(film === true ? {} : film)} className="-z-10" />}
      <Container width={width} className="relative py-[clamp(3rem,8vw,7rem)]">
        {children}
      </Container>
    </section>
  );
}
