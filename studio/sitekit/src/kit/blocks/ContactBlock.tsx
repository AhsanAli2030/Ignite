import { createElement } from 'react';
import { site } from '@/site/config';
import { cn } from '../cn';
import { Reveal } from '../Reveal';
import { Container, Section } from '../Section';
import { SiteForm } from '../SiteForm';
import { moves, type BlockBase } from './Frame';
import { FRAME, HEADING_SIZE } from './styles';

export interface ContactBlockProps extends BlockBase {
  variant?: 'split' | 'stack';
  /** A key of src/site/forms.ts. */
  form: string;
  submitLabel?: string;
  /** Show the site's phone, email and address beside the form. */
  details?: boolean;
}

/** A form, ready to use, with what a person needs to reach the site's owner any other way. */
export function ContactBlock(p: ContactBlockProps) {
  const { variant = 'split', tone = 'canvas', pad = 'md', width = 'default', frame = 'band', form, submitLabel, details = true, heading, body, as = 'h2', size = 'title', classes } = p;
  const { phone, email, address } = site.contact;
  const lines = details ? [phone && { label: phone, href: `tel:${phone.replace(/\s+/g, '')}` }, email && { label: email, href: `mailto:${email}` }, address && { label: address }].filter(Boolean) as { label: string; href?: string }[] : [];
  const words = (
    <div>
      {p.headingNode ?? (heading && createElement(as, { className: cn(HEADING_SIZE[size], classes?.heading) }, heading))}
      {body && <p className={cn(FRAME.body, FRAME.bodyMeasure, classes?.body)}>{body}</p>}
      {lines.length > 0 && (
        <ul className="mt-8 space-y-2 text-lede">
          {lines.map((l) => <li key={l.label}>{l.href ? <a href={l.href} className="underline decoration-rule underline-offset-4 hover:decoration-current">{l.label}</a> : l.label}</li>)}
        </ul>
      )}
    </div>
  );
  const entrance = (n: React.ReactNode) => (moves(p, 'reveal') ? <Reveal>{n}</Reveal> : n);
  const formBox = <div className={cn('min-w-0 rounded-site bg-surface p-5 md:p-8', classes?.item)}><SiteForm id={form} submitLabel={submitLabel} /></div>;
  const inner = variant === 'stack' ? (
    <div className="max-w-2xl space-y-8">{entrance(words)}{entrance(formBox)}</div>
  ) : (
    <div className="grid gap-10 md:grid-cols-2 md:gap-16">{entrance(words)}{entrance(formBox)}</div>
  );
  const laid = classes?.inner ? <div className={classes.inner}>{inner}</div> : inner;
  if (frame === 'panel') {
    return (
      <Section tone="canvas" pad="sm" className={classes?.outer}>
        <Container width={width}><Section as="div" tone={tone === 'canvas' ? 'surface' : tone} pad="none" className={FRAME.panel}>{laid}</Section></Container>
      </Section>
    );
  }
  return <Section tone={tone} pad={pad} className={classes?.outer}><Container width={width}>{laid}</Container></Section>;
}
