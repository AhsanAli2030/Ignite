import type { ReactNode } from 'react';
import { Container } from '@/kit';

export function PlaneFrame({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <Container width="wide" className="pb-20 md:pb-32">
      <figure>
        <div className="aspect-[16/7] w-full rounded-site border border-rule">{children}</div>
        <figcaption className="mt-3 max-w-[62ch] text-sm text-muted">{caption}</figcaption>
      </figure>
    </Container>
  );
}