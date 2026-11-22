// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { createElement } from 'react';
import { cn } from '../cn';
import { ImageReveal } from '../ImageReveal';
import { Photo } from '../Photo';
import { Reveal } from '../Reveal';
import { Container, Section } from '../Section';
import { SplitText } from '../SplitText';
import { BlockCta, moves, type BlockBase } from './Frame';
import { FRAME, HEADING_SIZE } from './styles';

export interface CtaBandProps extends BlockBase {
  variant?: 'stack' | 'split' | 'big' | 'line' | 'picture';
  photo?: { src: string; alt: string };
}

/** The moment a page asks for something. */
export function CtaBand(p: CtaBandProps) {
  const { variant = 'stack', tone = 'canvas', pad = 'md', width = 'default', frame = 'band', head = 'top', heading, body, cta, motion, photo, classes, as = 'h2' } = p;
  const center = head === 'center';
  const size = variant === 'big' ? 'display' : p.size ?? 'title';
  const Heading = () => {
    if (p.headingNode) return <>{p.headingNode}</>;
    if (!heading) return null;
    const className = cn(HEADING_SIZE[size], variant === 'big' && 'max-w-[16ch]', center && 'mx-auto', classes?.heading);
    return moves(p, 'split-text') ? <SplitText as={as} by="line" text={heading} className={className} /> : createElement(as, { className }, heading);
  };
  const Body = () => (body ? <p className={cn(FRAME.body, center ? FRAME.bodyCenter : FRAME.bodyMeasure, classes?.body)}>{body}</p> : null);
  const wrap = (node: React.ReactNode) => (moves(p, 'reveal') ? <Reveal>{node}</Reveal> : node);
  const inner = (() => {
    switch (variant) {
      case 'split':
        return (
          <div className="grid items-end gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-16">
            {wrap(<Heading />)}
            {wrap(<div><Body /><BlockCta cta={cta} motion={motion} /></div>)}
          </div>
        );
      case 'line':
        return wrap(
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3">
            <Heading />
            {cta?.label && <BlockCta cta={cta} motion={motion} variant="ghost" className="mt-0 md:mt-0" />}
          </div>,
        );
      case 'picture':
        return (
          <div className="grid items-center gap-8 md:grid-cols-2 md:gap-16">
            {wrap(<div><Heading /><Body /><BlockCta cta={cta} motion={motion} /></div>)}
            {photo && (moves(p, 'image-reveal') ? <ImageReveal src={photo.src} alt={photo.alt} aspect="4/3" sizes="(min-width: 768px) 50vw, 100vw" className="rounded-[var(--radius-site-value)]" /> : <Photo src={photo.src} alt={photo.alt} aspect="4/3" sizes="(min-width: 768px) 50vw, 100vw" className="rounded-[var(--radius-site-value)]" />)}
          </div>
        );
      default:
        return wrap(
          <div className={cn(center ? 'text-center' : 'max-w-3xl')}>
            <Heading />
            <Body />
            <BlockCta cta={cta} motion={motion} />
          </div>,
        );
    }
  })();
  const laid = classes?.inner ? <div className={classes.inner}>{inner}</div> : inner;
  if (frame === 'panel') {
    return (
      <Section tone="canvas" pad="sm" className={classes?.outer}>
        <Container width={width}>
          <Section as="div" tone={tone === 'canvas' ? 'surface' : tone} pad="none" className={FRAME.panel}>{laid}</Section>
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
