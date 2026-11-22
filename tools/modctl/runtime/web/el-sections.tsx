'use client';

/**
 * Whole sections for public and customer pages, from Studio's kit (./site/blocks): what a business offers, what it costs, what people
 * say, who works there. Written out item by item, or drawn from the app's own records. A section with nothing to show isn't drawn.
 */
import * as React from 'react';
import { part, type ElBase } from './el-kit';
import { CompareTable } from './site/blocks/CompareTable';
import { CtaBand } from './site/blocks/CtaBand';
import { FeatureList } from './site/blocks/FeatureList';
import { LogoWall } from './site/blocks/LogoWall';
import { PriceTable } from './site/blocks/PriceTable';
import { TeamGrid } from './site/blocks/TeamGrid';
import { Testimonials } from './site/blocks/Testimonials';
import { Timeline } from './site/blocks/Timeline';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

type Item = { title?: string; text?: string; price?: string; photo?: string; alt?: string; media?: string; label?: string; to?: string };
type RowItem = { [K in keyof Item]?: (r: ViewRow) => string };

type SectionProps = ElBase & {
  tone?: 'canvas' | 'surface' | 'ink' | 'accent';
  level?: 'h1' | 'h2';
  eyebrow?: string;
  heading?: string;
  body?: string;
  note?: string;
  cta?: { label: string; to: string };
  head?: 'top' | 'side' | 'center' | 'none';
  size?: 'lede' | 'title' | 'display';
  width?: 'narrow' | 'default' | 'wide';
  pad?: 'sm' | 'md' | 'lg';
  frame?: 'band' | 'panel';
  lines?: boolean;
  labels?: 'none' | 'sentence-case' | 'pills' | 'uppercase-tracked';
  motion?: string[];
  items?: Item[];
  source?: ViewQuery;
  item?: RowItem;
};

/** What every block takes, from the element's props. */
function base(p: SectionProps): any {
  const { variant, tone, level, eyebrow, heading, body, note, cta, head, size, width, pad, frame, lines, labels, motion, parts } = p;
  return { variant, tone, as: level, eyebrow, heading, body, note, cta: cta ? { label: cta.label, href: cta.to } : undefined, head, size, width, pad, frame, lines, labels, motion, classes: parts };
}

/** The items, as written or from the records. */
function useItems(p: SectionProps): { items: Item[]; loading: boolean } {
  const list = useViewList(p.items ? null : (p.source ?? null));
  if (p.items) return { items: p.items, loading: false };
  const rows = list.rows.map((r) => Object.fromEntries(Object.entries(p.item ?? {}).map(([k, fn]) => [k, fn?.(r)])) as Item);
  return { items: rows, loading: list.loading };
}

const photoOf = (i: Item) => (i.photo ? { src: i.photo, alt: i.alt ?? '' } : undefined);
const linkOf = (i: Item) => (i.to && i.label ? { label: i.label, href: i.to } : undefined);

function Holder({ name, p, loading, children }: { name: string; p: SectionProps; loading?: boolean; children: React.ReactNode }) {
  if (loading) return <div aria-hidden data-studio={p.studio} className="mx-auto my-10 h-48 w-full max-w-5xl animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />;
  return <div {...part(name, 'root', p.parts, p.className)} data-studio={p.studio}>{children}</div>;
}

export function ElFeatureGrid(p: SectionProps & { columns?: 2 | 3 | 4; aspect?: string }) {
  const { items, loading } = useItems(p);
  if (!loading && !items.length) return null;
  return (
    <Holder name="featureGrid" p={p} loading={loading}>
      <FeatureList {...base(p)} columns={p.columns} aspect={p.aspect} items={items.map((i) => ({ title: i.title ?? '', text: i.text, price: i.price, photo: photoOf(i), link: linkOf(i) }))} />
    </Holder>
  );
}

export function ElCtaBand(p: SectionProps & { photo?: string; alt?: string }) {
  return (
    <Holder name="ctaBand" p={p}>
      <CtaBand {...base(p)} photo={p.photo ? { src: p.photo, alt: p.alt ?? '' } : undefined} />
    </Holder>
  );
}

export function ElPriceTable(p: SectionProps & { highlight?: number; columns?: string[] }) {
  const { items, loading } = useItems(p);
  if (!loading && !items.length) return null;
  return (
    <Holder name="priceTable" p={p} loading={loading}>
      <PriceTable {...base(p)} highlight={p.highlight} columns={p.columns} items={items.map((i) => ({ title: i.title ?? '', text: i.text, price: i.price ?? '', link: linkOf(i) }))} />
    </Holder>
  );
}

export function ElCompareTable(p: SectionProps & { columns: string[]; rows: string[][]; highlight?: number; corner?: string }) {
  return (
    <Holder name="compareTable" p={p}>
      <CompareTable {...base(p)} columns={p.columns} rows={p.rows} highlight={p.highlight} corner={p.corner} />
    </Holder>
  );
}

export function ElTestimonials(p: SectionProps & { columns?: 2 | 3 }) {
  const { items, loading } = useItems(p);
  if (!loading && !items.length) return null;
  return (
    <Holder name="testimonials" p={p} loading={loading}>
      <Testimonials {...base(p)} columns={p.columns} items={items.map((i) => ({ title: i.title ?? '', text: i.text }))} />
    </Holder>
  );
}

export function ElTeamGrid(p: SectionProps & { columns?: 2 | 3 | 4 }) {
  const { items, loading } = useItems(p);
  if (!loading && !items.length) return null;
  return (
    <Holder name="teamGrid" p={p} loading={loading}>
      <TeamGrid {...base(p)} columns={p.columns} items={items.map((i) => ({ title: i.title ?? '', text: i.text, photo: photoOf(i) }))} />
    </Holder>
  );
}

export function ElLogoWall(p: SectionProps & { names: string[] }) {
  return (
    <Holder name="logoWall" p={p}>
      <LogoWall {...base(p)} items={p.names} />
    </Holder>
  );
}

export function ElTimeline(p: SectionProps) {
  const { items, loading } = useItems(p);
  if (!loading && !items.length) return null;
  return (
    <Holder name="timeline" p={p} loading={loading}>
      <Timeline {...base(p)} items={items.map((i) => ({ title: i.title ?? '', text: i.text, media: i.media }))} />
    </Holder>
  );
}
