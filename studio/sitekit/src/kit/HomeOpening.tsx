import Link from 'next/link';
import type { ReactNode } from 'react';
import { LinkButton } from './Button';
import { cn } from './cn';
import { Marquee } from './Marquee';
import { Photo } from './Photo';
import { Container, Section } from './Section';
import { SplitText } from './SplitText';
import type { SiteLink } from './types';

/**
 * How the home page opens (2026-11-28: nine sites in ten opened on the same left-stacked headline, sentence and button, so a site's variety
 * card picks one of these):
 *   statement  one huge centred statement, little else
 *   caption    a picture filling the screen, the words set small at its foot like a caption
 *   split      words in one half, the picture (or `media`) in the other, full height
 *   overlap    a large picture with a panel of words laid over its corner
 *   collage    three or more pictures scattered and overlapping around the heading
 *   index      the page's own contents as the opening: a large list of where to go
 *   marquee    the heading running across the screen as a slow ticker, the rest below
 *   form       the heading beside the form itself (`aside`), ready to use
 */
export type OpeningLayout = 'statement' | 'caption' | 'split' | 'overlap' | 'collage' | 'index' | 'marquee' | 'form';

export interface HomeOpeningProps {
  layout: OpeningLayout;
  heading: string;
  body?: string;
  eyebrow?: string;
  cta?: SiteLink | null;
  /** A second, quieter action. */
  second?: SiteLink | null;
  /** Photos: `unsplash:…`, `asset:…`. The first leads; collage uses up to four. */
  photos?: { src: string; alt: string }[];
  /** In place of the lead photo: a film (VideoBand, BackgroundVideo), a drawing, the design's mark, a 3D scene. */
  media?: ReactNode;
  /** split and overlap: where the picture sits. */
  side?: 'left' | 'right';
  /** index: where to go, with a short line each (`title`/`text`, the blocks' words, are taken too). */
  items?: { label?: string; title?: string; href: string; note?: string; text?: string }[];
  /** form: the form (SiteForm) beside the heading. Every other layout: a small live piece (a Countdown, a figure) set with the words. */
  aside?: ReactNode;
  /** The heading rises line by line. */
  split?: boolean;
  tone?: 'canvas' | 'surface' | 'ink' | 'accent' | 'cinema';
  className?: string;
  headingClassName?: string;
  bodyClassName?: string;
}

/** Room for a header that floats over the opening. */
const CLEAR = 'pt-[calc(var(--header-flow,0px)+clamp(2rem,6vw,5rem))]';

/** A heading never breaks inside a word (the body's overflow-wrap would split "Cairngorms" in a narrow column). */
function Heading({ text, split, className }: { text: string; split?: boolean; className?: string }) {
  const cls = cn('[overflow-wrap:normal] hyphens-none', className);
  return split ? <SplitText as="h1" by="line" text={text} className={cls} /> : <h1 className={cls}>{text}</h1>;
}

/** A writer's own font sizes, taken out of headingClassName where the layout sets the size (its colour, weight, case and spacing stay). */
const SIZE = /^(?:[a-z0-9]+:)*(?:text-(?:xs|sm|base|lg|[2-9]?xl|display|title|lede|\[[^\]]+\])|leading-\S+)$/;
const sizeless = (cls?: string) => cls?.split(/\s+/).filter((c) => c && !SIZE.test(c)).join(' ');

function Actions({ cta, second, className, extra }: { cta?: SiteLink | null; second?: SiteLink | null; className?: string; extra?: ReactNode }) {
  if (!cta && !second && !extra) return null;
  return (
    <>
      {/* a small live piece handed in as `aside` (a Countdown, a figure) sits with the words in every layout but `form`,
          where `aside` is the form itself: it was dropped without a word before (a gym's countdown never showed) */}
      {extra ? <div className={cn('text-title', className)}>{extra}</div> : null}
      {cta || second ? (
        <div className={cn('flex flex-wrap items-center gap-3', className)}>
          {cta && <LinkButton href={cta.href} size="lg">{cta.label}</LinkButton>}
          {second && <LinkButton href={second.href} size="lg" variant="ghost">{second.label}</LinkButton>}
        </div>
      ) : null}
    </>
  );
}

/** The home page's opening section, in one of eight compositions. Its h1 is the page's one heading of that rank. */
export function HomeOpening(p: HomeOpeningProps) {
  const { layout, heading, body, eyebrow, cta, second, photos = [], media, side = 'right', items = [], aside, split, className, headingClassName, bodyClassName } = p;
  const lead = photos[0];
  const picture = (sizes: string, cls = '') =>
    media ?? (lead ? <Photo src={lead.src} alt={lead.alt} fill priority sizes={sizes} className={cls} /> : null);
  const label = eyebrow ? <p className="mb-5 text-sm text-muted">{eyebrow}</p> : null;
  const lede = (cls = '') => (body ? <p className={cn('max-w-[46ch] text-lede text-muted', cls, bodyClassName)}>{body}</p> : null);

  switch (layout) {
    case 'statement':
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('flex min-h-[86svh] items-center', CLEAR, className)}>
          <Container width="wide" className="pb-[clamp(3rem,8vw,6rem)] text-center">
            {label}
            <Heading text={heading} split={split} className={cn('mx-auto max-w-[18ch] text-balance text-[clamp(2.75rem,9vw,8.5rem)] leading-[0.95] tracking-tight', headingClassName)} />
            {lede('mx-auto mt-8')}
            <Actions cta={cta} second={second} extra={aside} className="mt-10 justify-center" />
          </Container>
        </Section>
      );
    case 'caption':
      return (
        <Section tone={p.tone ?? 'cinema'} pad="none" className={cn('relative flex min-h-[92svh] items-end overflow-hidden', className)}>
          <div className="absolute inset-0">{picture('100vw')}</div>
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-canvas/90 via-canvas/45 to-canvas/10" />
          <Container width="wide" className="relative grid gap-6 pb-[clamp(2rem,5vw,4rem)] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-end">
            <div>
              {eyebrow ? <p className="mb-5 text-sm text-ink">{eyebrow}</p> : null}
              <Heading text={heading} split={split} className={cn('max-w-[20ch] text-title text-ink md:text-[clamp(2rem,3.6vw,3.25rem)]', sizeless(headingClassName))} />
            </div>
            <div className="md:justify-self-end">
              {lede('text-ink')}
              <Actions cta={cta} second={second} extra={aside} className="mt-6" />
            </div>
          </Container>
        </Section>
      );
    case 'split':
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('grid min-h-[90svh] md:grid-cols-2', className)}>
          <div className={cn('relative min-h-[55svh] md:min-h-full', side === 'left' ? 'md:order-first' : 'md:order-last')}>{picture('(min-width: 768px) 50vw, 100vw')}</div>
          <div className={cn('flex flex-col justify-center px-[var(--gutter)] py-[clamp(3rem,8vw,6rem)]', CLEAR)}>
            {label}
            <Heading text={heading} split={split} className={cn('text-balance text-[clamp(2.5rem,4.6vw,4.75rem)] leading-[1.02] tracking-tight [overflow-wrap:normal]', sizeless(headingClassName))} />
            {lede('mt-6')}
            <Actions cta={cta} second={second} extra={aside} className="mt-9" />
          </div>
        </Section>
      );
    case 'overlap':
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('pb-[clamp(3rem,8vw,6rem)]', CLEAR, className)}>
          <Container width="wide" className="relative">
            <div className={cn('relative aspect-[4/5] w-full overflow-hidden rounded-site sm:aspect-[16/10] md:w-[78%]', side === 'left' ? '' : 'md:ml-auto')}>{picture('(min-width: 768px) 78vw, 100vw')}</div>
            <div className={cn('relative -mt-16 mx-3 rounded-site border border-rule bg-surface p-6 sm:p-9 md:absolute md:bottom-10 md:mt-0 md:mx-0 md:w-[min(34rem,48%)]', side === 'left' ? 'md:right-0' : 'md:left-0')}>
              {label}
              <Heading text={heading} split={split} className={cn('text-title md:text-[clamp(2rem,3.4vw,3rem)]', sizeless(headingClassName))} />
              {lede('mt-4')}
              <Actions cta={cta} second={second} extra={aside} className="mt-7" />
            </div>
          </Container>
        </Section>
      );
    case 'collage': {
      const pics = photos.slice(0, 4);
      const spots = ['left-0 top-6 w-[42%] rotate-[-3deg]', 'right-2 top-0 w-[34%] rotate-[4deg]', 'left-[8%] bottom-0 w-[30%] rotate-[2deg]', 'right-[6%] bottom-8 w-[38%] rotate-[-2deg]'];
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('overflow-hidden pb-[clamp(3rem,8vw,6rem)]', CLEAR, className)}>
          <Container width="wide" className="relative">
            <div className="relative grid grid-cols-2 gap-3 md:block md:min-h-[78svh]">
              {pics.map((ph, i) => (
                <div key={ph.src} className={cn('relative aspect-[4/5] overflow-hidden rounded-site border border-rule md:absolute', spots[i])}>
                  <Photo src={ph.src} alt={ph.alt} fill priority={i === 0} sizes="(min-width: 768px) 40vw, 50vw" />
                </div>
              ))}
              <div className="relative z-10 col-span-2 py-8 text-center md:absolute md:inset-0 md:flex md:items-center md:justify-center md:py-0">
                <div className="mx-auto w-full max-w-[38rem] rounded-site border border-rule bg-canvas/92 px-6 py-7 backdrop-blur-sm md:px-12 md:py-10">
                  {label}
                  <Heading text={heading} split={split} className={cn('text-balance text-[clamp(2.25rem,4.2vw,3.75rem)] leading-[1.02] tracking-tight', sizeless(headingClassName))} />
                  {lede('mx-auto mt-5')}
                  <Actions cta={cta} second={second} extra={aside} className="mt-7 justify-center" />
                </div>
              </div>
            </div>
          </Container>
        </Section>
      );
    }
    case 'index':
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('pb-[clamp(3rem,8vw,6rem)]', CLEAR, className)}>
          <Container width="wide" className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-16">
            <div>
              {label}
              <Heading text={heading} split={split} className={cn('max-w-[14ch] text-title md:text-[clamp(2rem,3.2vw,2.75rem)]', sizeless(headingClassName))} />
              {lede('mt-5')}
              <Actions cta={cta} second={second} extra={aside} className="mt-8" />
            </div>
            <ol className="border-t border-rule">
              {items.map((x) => ({ ...x, label: x.label ?? x.title ?? '', note: x.note ?? x.text })).filter((it) => it.label && it.href).map((it, i) => (
                <li key={it.href} className="border-b border-rule">
                  <Link href={it.href} className="group grid grid-cols-[2.5rem_minmax(0,1fr)] items-baseline gap-x-4 py-5 md:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)] md:py-7">
                    <span className="text-sm tabular-nums text-muted">{String(i + 1).padStart(2, '0')}</span>
                    <span className="font-heading text-[clamp(1.5rem,3.4vw,2.75rem)] leading-tight transition-colors group-hover:text-accent">{it.label}</span>
                    {it.note && <span className="col-start-2 text-muted md:col-start-3">{it.note}</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </Container>
        </Section>
      );
    case 'marquee':
      return (
        <Section tone={p.tone ?? 'canvas'} pad="none" className={cn('overflow-hidden pb-[clamp(3rem,8vw,6rem)]', CLEAR, className)}>
          <h1 className="sr-only">{heading}</h1>
          <div aria-hidden="true">
            <Marquee speed={40} gap={64}>
              <span className={cn('whitespace-nowrap font-heading text-[clamp(4rem,14vw,13rem)] leading-none tracking-tight', headingClassName)}>{heading}</span>
            </Marquee>
          </div>
          <Container width="wide" className="mt-[clamp(2rem,5vw,4rem)] grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-end">
            {media || lead ? <div className="relative aspect-[16/10] overflow-hidden rounded-site">{picture('(min-width: 768px) 50vw, 100vw')}</div> : <span />}
            <div>
              {label}
              {lede()}
              <Actions cta={cta} second={second} extra={aside} className="mt-7" />
            </div>
          </Container>
        </Section>
      );
    case 'form':
      return (
        <Section tone={p.tone ?? 'surface'} pad="none" className={cn('pb-[clamp(3rem,8vw,6rem)]', CLEAR, className)}>
          <Container width="wide" className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start md:gap-16">
            <div className="md:sticky md:top-[calc(var(--header-height,0px)+2rem)]">
              {label}
              <Heading text={heading} split={split} className={cn('text-balance text-[clamp(2.25rem,4.2vw,4.25rem)] leading-[1.02] tracking-tight [overflow-wrap:normal]', sizeless(headingClassName))} />
              {lede('mt-6')}
              <Actions second={second} className="mt-6" />
            </div>
            <div className="rounded-site bg-canvas p-6 sm:p-9">{aside}</div>
          </Container>
        </Section>
      );
  }
}
