import type { Metadata } from 'next';
import { Container, Section } from '@/kit';
import { ClientOnly, Moving } from './bad-client';

export const metadata: Metadata = { title: 'Planted misfits', robots: { index: false } };

/**
 * One bad piece per kind of mistake. Nothing here is ever used: kit-fit must catch every one of them, or nothing else it says
 * can be trusted (studio/builder/src/site/kit-fit.ts, PLANTED).
 */
export default function Planted() {
  return (
    <Section tone="canvas" pad="sm" data-gallery-tone="canvas">
      <Container width="wide">
        <h2 className="text-title font-semibold" data-fit-skip="">Planted misfits</h2>
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          <div data-gallery-piece="hard-colour"><div className="rounded-site p-4" style={{ background: '#ff00aa' }}>A colour that isn&apos;t the site&apos;s</div></div>
          <div data-gallery-piece="low-contrast"><p style={{ color: 'color-mix(in oklab, var(--ink) 18%, var(--canvas))' }}>Words nobody can read against the page</p></div>
          <div data-gallery-piece="tiny-words"><p style={{ fontSize: 7 }}>Words too small to read on any screen</p></div>
          <div data-gallery-piece="faint-mark">
            <svg viewBox="0 0 200 60" width="200" height="60" aria-hidden="true"><rect x="10" y="10" width="180" height="40" style={{ fill: 'var(--chartory-data-primary)', fillOpacity: 0.12 }} /></svg>
          </div>
          <div data-gallery-piece="same-categories">
            <svg viewBox="0 0 200 60" width="200" height="60" aria-hidden="true"><rect x="10" y="10" width="80" height="40" style={{ fill: 'var(--chartory-data-cat-1)' }} /><rect x="110" y="10" width="80" height="40" style={{ fill: 'var(--chartory-data-cat-3)', ['--chartory-data-cat-3' as never]: 'var(--chartory-data-cat-1)' }} /></svg>
          </div>
          <div data-gallery-piece="wrong-font"><p style={{ fontFamily: 'Georgia, serif' }}>A typeface the site doesn&apos;t have</p></div>
          <div data-gallery-piece="hard-radius"><div className="bg-surface p-4" style={{ borderRadius: 13 }}>Corners that aren&apos;t the site&apos;s</div></div>
          <div data-gallery-piece="too-wide"><div className="bg-surface p-4" style={{ width: 1600 }}>Wider than its column</div></div>
          <div data-gallery-piece="clipped-text"><div style={{ width: 90, overflow: 'hidden', whiteSpace: 'nowrap' }}>Words that are cut off at the edge</div></div>
          <div data-gallery-piece="overlapping-labels" className="relative h-10"><span className="absolute top-0 left-0">Label one here</span><span className="absolute top-0 left-4">Label two here</span></div>
          <div data-gallery-piece="hidden-forever"><p style={{ opacity: 0 }}>Words that never appear</p></div>
          <div data-gallery-piece="client-only"><ClientOnly /></div>
          <div data-gallery-piece="moving"><Moving /></div>
        </div>
      </Container>
    </Section>
  );
}
