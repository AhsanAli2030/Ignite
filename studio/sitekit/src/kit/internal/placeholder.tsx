/**
 * What a section shows until its writer's file lands: its real heading over a calm skeleton, in the site's own colours,
 * so a page reads from the moment the site is up and visibly fills in. Only Studio's generated stubs use this.
 */
import { Container, Section } from '../Section';

const TALL = new Set(['hero', 'gallery', 'story', 'timeline']);

export function SectionPlaceholder({ kind, heading, tone = 'canvas' }: { kind: string; heading?: string; tone?: 'canvas' | 'surface' | 'ink' | 'accent' }) {
  return (
    <Section tone={tone} pad="md" aria-busy="true" data-studio-stub="">
      <Container>
        <div className={TALL.has(kind) ? 'min-h-[52vh]' : 'min-h-[28vh]'}>
          {heading ? <p className="max-w-[24ch] font-heading text-title opacity-40">{heading}</p> : <div className="h-10 w-1/2 animate-pulse rounded-site bg-current opacity-10" />}
          <div className="mt-8 grid gap-3 motion-safe:animate-pulse" aria-hidden>
            <div className="h-3 w-2/3 rounded-site bg-current opacity-10" />
            <div className="h-3 w-1/2 rounded-site bg-current opacity-10" />
            <div className="h-3 w-3/5 rounded-site bg-current opacity-10" />
          </div>
        </div>
      </Container>
    </Section>
  );
}
