// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { createElement, type ReactNode } from 'react';
import { LinkButton } from '../Button';
import { cn } from '../cn';
import type { KitTag } from '../internal/motion';
import { Reveal } from '../Reveal';
import { Container, Section } from '../Section';
import { Stagger, StaggerItem } from '../Stagger';
import { FRAME, HEADING_SIZE, LABEL_STYLE, type BlockLayout } from './styles';

export type BlockTone = 'canvas' | 'surface' | 'ink' | 'accent';
export type BlockLink = { label: string; href: string };

/** The small classes that carry a site's own voice into a ready-made section: its heading weight, how titles and figures are set. */
export type BlockClasses = { outer?: string; inner?: string; heading?: string; eyebrow?: string; body?: string; item?: string; title?: string; text?: string; figure?: string };

/** What every block takes: its words, the band it sits in, and how it moves. */
export interface BlockBase extends BlockLayout {
  tone?: BlockTone;
  /** The page's first section is its one h1. */
  as?: 'h1' | 'h2';
  eyebrow?: string;
  heading?: string;
  /** The site's own way of drawing its heading or small label: one of its signature pieces, in place of the plain one. */
  headingNode?: ReactNode;
  eyebrowNode?: ReactNode;
  body?: string;
  cta?: BlockLink | null;
  /** A closing line after the content. */
  note?: string;
  /** The motion moves this section may use: reveal, stagger, count-up, tilt, magnetic, image-reveal, ... */
  motion?: string[];
  classes?: BlockClasses;
}

export const moves = (p: { motion?: string[] }, move: string) => !!p.motion?.includes(move);

/** A list whose items arrive one after another, if this section has that move. */
export function BlockList({ stagger, as = 'ul', className, children }: { stagger?: boolean; as?: KitTag; className?: string; children: ReactNode }) {
  return stagger ? <Stagger as={as} className={className}>{children}</Stagger> : createElement(as, { className }, children);
}

export function BlockItem({ stagger, as = 'li', className, children }: { stagger?: boolean; as?: KitTag; className?: string; children: ReactNode }) {
  return stagger ? <StaggerItem as={as} className={className}>{children}</StaggerItem> : createElement(as, { className }, children);
}

/** A heading, the words beside it and what they lead to, in the site's own treatment. */
function Head(p: BlockBase & { center: boolean }) {
  const { eyebrow, heading, body, as = 'h2', size = 'title', labels = 'sentence-case', classes } = p;
  if (!eyebrow && !heading && !body && !p.headingNode) return null;
  const inner = (
    <>
      {p.eyebrowNode ?? (eyebrow && labels !== 'none' && <p className={cn('mb-4', LABEL_STYLE[labels], classes?.eyebrow)}>{eyebrow}</p>)}
      {p.headingNode ?? (heading && createElement(as, { className: cn(HEADING_SIZE[size], classes?.heading) }, heading))}
      {body && <p className={cn(FRAME.body, p.center ? FRAME.bodyCenter : FRAME.bodyMeasure, classes?.body)}>{body}</p>}
    </>
  );
  return moves(p, 'reveal') ? <Reveal>{inner}</Reveal> : <div>{inner}</div>;
}

export function BlockCta({ cta, motion, variant = 'solid', className }: { cta?: BlockLink | null; motion?: string[]; variant?: 'solid' | 'outline' | 'ghost'; className?: string }) {
  if (!cta?.label) return null;
  return (
    <div className={cn(FRAME.cta, className)}>
      <LinkButton href={cta.href} size="lg" variant={variant} magnetic={!!motion?.includes('magnetic')}>
        {cta.label}
      </LinkButton>
    </div>
  );
}

/** The band a block sits in, its heading placed the way the composer asked, and its content. */
export function Frame(p: BlockBase & { children: ReactNode; footer?: ReactNode }) {
  const { tone = 'canvas', pad = 'md', width = 'default', frame = 'band', head = 'top', cta, motion, classes, children, footer } = p;
  const center = head === 'center';
  const heading = <Head {...p} center={center} />;
  const hasHead = !!(p.heading || p.headingNode || p.body || p.eyebrow) && head !== 'none';
  const after = footer ?? (
    <>
      {p.note && <p className={cn('mt-8 text-muted-foreground', center && 'text-center', classes?.text)}>{p.note}</p>}
      <BlockCta cta={cta} motion={motion} className={center ? 'text-center' : undefined} />
    </>
  );
  const inner = head === 'side' && hasHead ? (
    <div className={FRAME.layoutSide}>
      <div className={FRAME.headSide}>{heading}</div>
      <div className="min-w-0">
        {children}
        {after}
      </div>
    </div>
  ) : (
    <>
      {hasHead && <div className={center ? FRAME.headCenter : FRAME.headTop}>{heading}</div>}
      <div className={cn('min-w-0', hasHead && (center ? FRAME.contentCenter : FRAME.contentTop))}>{children}</div>
      {after}
    </>
  );
  const laid = classes?.inner ? <div className={classes.inner}>{inner}</div> : inner;
  if (frame === 'panel') {
    return (
      <Section tone="canvas" pad="sm" className={classes?.outer}>
        <Container width={width}>
          <Section as="div" tone={tone === 'canvas' ? 'surface' : tone} pad="none" className={FRAME.panel}>
            {laid}
          </Section>
        </Container>
      </Section>
    );
  }
  return (
    <Section tone={tone} pad={pad} className={classes?.outer}>
      <Container width={width}>{laid}</Container>
    </Section>
  );
}
