import type { ReactNode } from 'react';
import { Container, Reveal } from '@/kit';

export function Clause({ number, heading, children, id, as = 'section' }: { number: string; heading: string; children?: ReactNode; id?: string; as?: 'section' | 'div' }) {
  const Tag = as;
  return (
    <Tag id={id} className="border-t border-rule py-20 md:py-32">
      <Container width="wide">
        <div className="grid gap-x-8 gap-y-3 md:grid-cols-[5rem_1fr]">
          <p className="font-heading text-title text-muted" aria-hidden="true">{number}</p>
          <div className="min-w-0">
            <Reveal as="h2" className="max-w-[22ch] text-title font-heading font-medium">{heading}</Reveal>
            {children ? <div className="mt-6 max-w-[62ch] text-lede">{children}</div> : null}
          </div>
        </div>
      </Container>
    </Tag>
  );
}