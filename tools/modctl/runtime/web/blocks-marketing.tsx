'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { api } from './api';
import { imageUrl } from './image';
import type { BlockProps } from './blocks-data';
import { interpolate, TONE_CHIP } from './format';
import { entity as entityOf, linkFor, pathFor, SPEC } from './spec';
import type { PageCtx, Tone } from './types';
import { Avatar, Icon, ImageBox, Stars } from './ui';
import { t, tr } from './text';

type Cta = { label: string; page: string; query?: Record<string, string>; params?: Record<string, string>; icon?: string; style?: 'button' | 'link' };

const fill = (text: string | undefined, ctx: PageCtx) => interpolate(text, { page: ctx.records, params: ctx.params, query: ctx.query });
/** A CTA's URL; `[param]` segments come from its fixed `params`, else from the current page's route params. */
function ctaHref(c: Cta, ctx?: PageCtx): string {
  const base = c.params ? pathFor(c.page, c.params) : (ctx && linkFor({ page: c.page }, null, { params: ctx.params })) || pathFor(c.page);
  return c.query && Object.keys(c.query).length ? `${base}?${new URLSearchParams(c.query).toString()}` : base;
}
/** True when the page lays out edge-to-edge sections (`layout: "full"`). */
export const isFull = (ctx: PageCtx) => SPEC.pages[ctx.pageId]?.layout === 'full';

/** Eyebrow, title and description above marketing and product sections; centred when the design says so. */
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  center,
}: {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  center?: boolean;
}) {
  if (!eyebrow && !title && !description && !action) return null;
  const centered = center ?? SPEC.design.sections.align === 'center';
  return (
    <div className={cn('mb-8 flex flex-wrap items-end justify-between gap-4', centered && 'mb-10 flex-col items-center text-center')}>
      <div className={cn('max-w-2xl', centered && 'mx-auto')}>
        {eyebrow && <p className="ds-eyebrow mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--ds-accent,var(--primary))]">{eyebrow}</p>}
        {title && <h2 className="ds-display ds-section text-2xl font-semibold tracking-tight sm:text-[30px] sm:leading-9">{title}</h2>}
        {description && <p className={cn('mt-2 text-[15px] text-muted-foreground', centered && 'mt-3')}>{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** A CTA as an underlined text link (`style: "link"`), the editorial alternative to a button. */
function CtaLink({ cta, inverted, ctx }: { cta: Cta; inverted?: boolean; ctx?: PageCtx }) {
  return (
    <Link
      href={ctaHref(cta, ctx)}
      className={cn(
        'ds-nav group inline-flex items-center gap-2 border-b pb-1 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        inverted ? 'border-white/60 text-white hover:border-white' : 'border-foreground/50 text-foreground hover:border-foreground',
      )}
    >
      {cta.icon && <Icon name={cta.icon} className="h-4 w-4" />}
      {cta.label}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function CtaButtons({ primary, secondary, inverted, center, size = 'lg', ctx }: { primary?: Cta; secondary?: Cta; inverted?: boolean; center?: boolean; size?: 'lg' | 'default'; ctx?: PageCtx }) {
  if (!primary && !secondary) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-3', center && 'justify-center', (primary?.style === 'link' || secondary?.style === 'link') && 'gap-8')}>
      {primary?.style === 'link' && <CtaLink cta={primary} inverted={inverted} ctx={ctx} />}
      {primary && primary.style !== 'link' && (
        <Button asChild size={size} className={cn('h-12 rounded-full px-7 text-[15px]', inverted && 'bg-white text-zinc-900 shadow-lg hover:bg-white/90')}>
          <Link href={ctaHref(primary, ctx)}>
            {primary.icon && <Icon name={primary.icon} />}
            {primary.label}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      )}
      {secondary?.style === 'link' && <CtaLink cta={secondary} inverted={inverted} ctx={ctx} />}
      {secondary && secondary.style !== 'link' && (
        <Button asChild size={size} variant="outline" className={cn('h-12 rounded-full px-7 text-[15px]', inverted && 'border-white/40 bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white')}>
          <Link href={ctaHref(secondary, ctx)}>
            {secondary.icon && <Icon name={secondary.icon} />}
            {secondary.label}
          </Link>
        </Button>
      )}
    </div>
  );
}

// ── hero ─────────────────────────────────────────────────────────────────────

export function HeroBlock({ block, ctx }: BlockProps) {
  const heading = fill(block.heading, ctx);
  const sub = fill(block.subheading, ctx);
  const image = fill(block.imageUrl, ctx) || undefined;
  const variant: string = block.variant ?? (image ? 'overlay' : 'centered');
  const tone: Tone = block.tone ?? 'primary';
  const center = block.align === 'center';
  const onImage = variant === 'overlay' || (variant === 'compact' && !!image);
  // Uppercase-label designs set eyebrows as tracked type; the others as a pill.
  const eyebrow =
    block.eyebrow &&
    (SPEC.design.labels === 'upper' ? (
      <span className={cn('ds-eyebrow inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em]', onImage ? 'text-white/85' : 'text-[color:var(--ds-accent,var(--primary))]')}>
        {block.icon && variant !== 'centered' && <Icon name={block.icon} className="h-3.5 w-3.5" />}
        {fill(block.eyebrow, ctx)}
      </span>
    ) : (
      <span
        className={cn(
          'inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold',
          onImage ? 'bg-white/15 text-white ring-1 ring-white/25 backdrop-blur' : 'bg-primary-soft text-primary',
        )}
      >
        {block.icon && variant !== 'centered' && <Icon name={block.icon} className="h-3.5 w-3.5" />}
        {fill(block.eyebrow, ctx)}
      </span>
    ));
  const stats = (block.stats as { value: string; label: string }[] | undefined) ?? [];

  if (variant === 'overlay') {
    return (
      <section className={cn('relative isolate overflow-hidden bg-zinc-900', !isFull(ctx) && 'rounded-3xl')}>
        <ImageBox src={image} alt="" eager width={1800} sizes="100vw" className="absolute inset-0 -z-10 h-full w-full" />
        <div className={cn('absolute inset-0 -z-10', center ? 'bg-gradient-to-t from-black/80 via-black/40 to-black/15' : 'bg-gradient-to-r from-black/80 via-black/50 to-black/5')} />
        <div
          className={cn(
            'mx-auto flex max-w-7xl flex-col px-6 py-20 sm:px-10',
            center ? 'min-h-[600px] items-center justify-end pb-20 text-center sm:pb-24 lg:min-h-[740px]' : 'min-h-[540px] justify-center lg:min-h-[620px]',
          )}
        >
          {eyebrow}
          <h1 className={cn('ds-display ds-hero mt-5 text-[40px] font-semibold leading-[1.05] tracking-tight text-white sm:text-6xl', center ? 'max-w-4xl' : 'max-w-2xl')}>{heading}</h1>
          {sub && <p className={cn('mt-5 max-w-xl text-lg leading-relaxed text-white/80', center && 'mx-auto')}>{sub}</p>}
          <div className="mt-9">
            <CtaButtons primary={block.cta} secondary={block.secondaryCta} inverted center={center} ctx={ctx} />
          </div>
          {stats.length > 0 && (
            <dl className={cn('mt-14 flex flex-wrap gap-x-12 gap-y-6', center && 'justify-center')}>
              {stats.map((s) => (
                <div key={s.label}>
                  <dt className="text-sm text-white/65">{s.label}</dt>
                  <dd className="text-2xl font-semibold text-white">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>
    );
  }
  if (variant === 'split') {
    return (
      <section className="grid items-center gap-10 py-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-10">
        <div>
          {eyebrow}
          <h1 className="ds-display ds-hero mt-5 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-[52px]">{heading}</h1>
          {sub && <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">{sub}</p>}
          <div className="mt-9">
            <CtaButtons primary={block.cta} secondary={block.secondaryCta} ctx={ctx} />
          </div>
          {stats.length > 0 && (
            <dl className="mt-12 flex flex-wrap gap-x-10 gap-y-5 border-t border-border pt-8">
              {stats.map((s) => (
                <div key={s.label}>
                  <dd className="text-2xl font-semibold">{s.value}</dd>
                  <dt className="text-sm text-muted-foreground">{s.label}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="relative">
          <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-tr from-primary-soft to-transparent blur-2xl" />
          <ImageBox src={image} alt={heading} eager width={900} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full rounded-3xl shadow-2xl ring-1 ring-black/5" />
        </div>
      </section>
    );
  }
  if (variant === 'compact') {
    return (
      <section className={cn('relative isolate overflow-hidden rounded-3xl', image ? 'bg-zinc-900' : 'bg-gradient-to-br from-primary-soft via-background to-muted')}>
        {image && (
          <>
            <ImageBox src={image} alt="" eager width={1400} sizes="100vw" className="absolute inset-0 -z-10 h-full w-full" />
            <div className={cn('absolute inset-0 -z-10', center ? 'bg-black/45' : 'bg-gradient-to-r from-black/75 via-black/45 to-black/10')} />
          </>
        )}
        <div className={cn('flex min-h-[220px] flex-col px-6 py-10 sm:min-h-[260px] sm:px-10', center ? 'items-center justify-center text-center' : 'justify-end')}>
          {eyebrow}
          <h1 className={cn('ds-display ds-section mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-[42px] sm:leading-tight', image && 'text-white')}>{heading}</h1>
          {sub && <p className={cn('mt-2 max-w-xl text-[15px]', image ? 'text-white/80' : 'text-muted-foreground')}>{sub}</p>}
        </div>
      </section>
    );
  }
  // centered (e.g. confirmations, simple landing pages)
  return (
    <section className="mx-auto max-w-2xl py-10 text-center sm:py-14">
      {block.icon && (
        <span className={cn('mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full ring-8 ring-muted/60', TONE_CHIP[tone])}>
          <Icon name={block.icon} className="h-8 w-8" />
        </span>
      )}
      {eyebrow && <div className="mb-4 flex justify-center">{eyebrow}</div>}
      <h1 className="ds-display ds-section text-3xl font-semibold tracking-tight sm:text-[44px] sm:leading-tight">{heading}</h1>
      {sub && <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">{sub}</p>}
      <div className="mt-8">
        <CtaButtons primary={block.cta} secondary={block.secondaryCta} center size="default" ctx={ctx} />
      </div>
    </section>
  );
}

// ── features ─────────────────────────────────────────────────────────────────

type Feature = { icon: string; title: string; text?: string; link?: { page: string; query?: Record<string, string>; label?: string } };

export function FeaturesBlock({ block, ctx }: BlockProps) {
  const items = (block.items as Feature[]) ?? [];
  const style: string = block.style ?? 'cards';
  const cols = block.columns ?? Math.min(4, items.length);
  const grid = cols === 2 ? 'sm:grid-cols-2' : cols === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4';
  const head = <SectionHeading eyebrow={fill(block.eyebrow, ctx)} title={fill(block.title, ctx)} description={fill(block.description, ctx)} />;
  if (style === 'bar') {
    return (
      <div className="rounded-2xl border border-border/70 bg-card px-6 py-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:px-8">
        <ul className={cn('grid gap-6', grid)}>
          {items.map((it) => (
            <li key={it.title} className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Icon name={it.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{it.title}</span>
                {it.text && <span className="block text-[13px] text-muted-foreground">{it.text}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (style === 'steps') {
    return (
      <div>
        {head}
        <ol className={cn('grid gap-6', grid)}>
          {items.map((it, i) => (
            <li key={it.title} className="relative rounded-2xl border border-border/70 bg-card p-6">
              <span className="absolute right-5 top-5 text-4xl font-semibold text-muted-foreground/15">{String(i + 1).padStart(2, '0')}</span>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_8px_20px_-8px_var(--primary)]">
                <Icon name={it.icon} className="h-5 w-5" />
              </span>
              <p className="mt-5 font-semibold">{it.title}</p>
              {it.text && <p className="mt-1.5 text-sm text-muted-foreground">{it.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (style === 'list') {
    return (
      <div>
        {head}
        <ul className="grid gap-4">
          {items.map((it) => (
            <li key={it.title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon name={it.icon} />
              </span>
              <span>
                <span className="block text-sm font-semibold">{it.title}</span>
                {it.text && <span className="block text-sm text-muted-foreground">{it.text}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div>
      {head}
      <ul className={cn('grid gap-4', grid)}>
        {items.map((it) => {
          const href = it.link ? ctaHref({ label: '', ...it.link }, ctx) : undefined;
          const body = (
            <>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon name={it.icon} className="h-5 w-5" />
              </span>
              <span className="mt-4 block font-semibold">{it.title}</span>
              {it.text && <span className="mt-1 block text-sm text-muted-foreground">{it.text}</span>}
              {href && (
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                  {it.link?.label ?? t('features.open')} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              )}
            </>
          );
          return (
            <li key={it.title}>
              {href ? (
                <Link href={href} className="group block h-full rounded-2xl border border-border/70 bg-card p-6 outline-none transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_18px_40px_-24px_rgba(16,24,40,0.35)] focus-visible:ring-2 focus-visible:ring-ring">
                  {body}
                </Link>
              ) : (
                <div className="group h-full rounded-2xl border border-border/70 bg-card p-6">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── promo ────────────────────────────────────────────────────────────────────

export function PromoBlock({ block, ctx }: BlockProps) {
  const tone: string = block.tone ?? 'light';
  const right = block.align === 'right';
  return (
    <section
      className={cn(
        'grid overflow-hidden rounded-3xl lg:grid-cols-2',
        tone === 'dark' ? 'bg-zinc-950 text-white' : tone === 'primary' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-muted/50',
      )}
    >
      <div className={cn('relative min-h-[260px] lg:min-h-[440px]', right && 'lg:order-2')}>
        <ImageBox src={block.image} alt={block.heading} width={1000} sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 h-full w-full" />
      </div>
      <div className="flex flex-col justify-center p-8 sm:p-12 lg:p-16">
        {block.eyebrow && <p className={cn('ds-eyebrow text-xs font-semibold uppercase tracking-[0.16em]', tone === 'light' ? 'text-[color:var(--ds-accent,var(--primary))]' : 'opacity-80')}>{fill(block.eyebrow, ctx)}</p>}
        <h2 className="ds-display ds-section mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-[40px]">{fill(block.heading, ctx)}</h2>
        {block.text && <p className={cn('mt-4 max-w-md text-[15px] leading-relaxed', tone === 'light' ? 'text-muted-foreground' : 'opacity-80')}>{fill(block.text, ctx)}</p>}
        {block.cta && (
          <div className="mt-8">
            <CtaButtons primary={block.cta} inverted={tone !== 'light'} ctx={ctx} />
          </div>
        )}
      </div>
    </section>
  );
}

// ── testimonials (from public records, e.g. published reviews) ─────────────────

export function TestimonialsBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const q = useQuery({
    queryKey: ['public', e.name, 'testimonials', block.filter, block.sort, block.limit],
    queryFn: () => api.publicList(e.name, { ...(block.filter ?? {}), ...(block.sort ? { sort: block.sort } : {}), limit: block.limit ?? 3 }),
  });
  const rows: any[] = q.data?.data ?? [];
  if (!q.isLoading && rows.length === 0) return null;
  const prodField = block.product?.field as string | undefined;
  const prodTarget = prodField ? e.fields[prodField]?.target : undefined;
  if (block.style === 'quote') {
    // One large pull quote: the first row the filter and sort select.
    const row = rows[0];
    const product = row && prodField ? row[prodField] : undefined;
    const productHref = block.product?.link && product ? linkFor(block.product.link, product) : undefined;
    return (
      <figure className="mx-auto max-w-4xl text-center">
        {(block.eyebrow || block.title) && <SectionHeading eyebrow={fill(block.eyebrow, ctx)} title={fill(block.title, ctx)} center />}
        {!row ? (
          <div className="mx-auto h-40 max-w-2xl animate-pulse rounded-2xl bg-muted" />
        ) : (
          <>
            {block.rating && (
              <div className="flex justify-center">
                <Stars value={Number(row[block.rating.field])} scale={block.rating.scale ?? 1} size={16} />
              </div>
            )}
            <blockquote className="ds-display mt-6 text-2xl font-medium leading-snug tracking-tight sm:text-[34px] sm:leading-[1.25]">&ldquo;{row[block.quote]}&rdquo;</blockquote>
            <figcaption className="mt-7 text-sm text-muted-foreground">
              <span className="ds-nav font-semibold text-foreground">{row[block.author]}</span>
              {product && prodTarget && (
                <>
                  {' · '}
                  {productHref ? (
                    <Link href={productHref} className="underline-offset-4 hover:text-foreground hover:underline">
                      {product[block.product.title]}
                    </Link>
                  ) : (
                    product[block.product.title]
                  )}
                </>
              )}
            </figcaption>
          </>
        )}
      </figure>
    );
  }
  return (
    <div>
      <SectionHeading eyebrow={fill(block.eyebrow, ctx)} title={fill(block.title, ctx)} description={fill(block.description, ctx)} />
      <div className="grid gap-5 md:grid-cols-3">
        {(q.isLoading ? Array.from({ length: block.limit ?? 3 }, () => null) : rows).map((row, i) => {
          if (!row)
            return <div key={i} className="h-56 animate-pulse rounded-2xl bg-muted" />;
          const product = prodField ? row[prodField] : undefined;
          const productHref = block.product?.link && product ? linkFor(block.product.link, product) : undefined;
          return (
            <figure key={row.id} className="flex h-full flex-col rounded-2xl border border-border/70 bg-card p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              {block.rating && <Stars value={Number(row[block.rating.field])} scale={block.rating.scale ?? 1} size={16} />}
              {block.heading && row[block.heading] && <p className="mt-4 font-semibold">{row[block.heading]}</p>}
              <blockquote className="mt-2 line-clamp-5 flex-1 text-[15px] leading-relaxed text-muted-foreground">&ldquo;{row[block.quote]}&rdquo;</blockquote>
              <figcaption className="mt-6 flex items-center gap-3 border-t border-border/70 pt-4">
                <Avatar name={String(row[block.author] ?? '?')} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{row[block.author]}</span>
                  {product && prodTarget && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {tr('testimonials.on', {
                        product: productHref ? (
                          <Link href={productHref} className="font-medium text-foreground/80 hover:text-primary hover:underline">
                            {product[block.product.title]}
                          </Link>
                        ) : (
                          product[block.product.title]
                        ),
                      })}
                    </span>
                  )}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}

// ── brand strip ──────────────────────────────────────────────────────────────

export function BrandStripBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const q = useQuery({ queryKey: ['public', e.name, 'brands', block.limit], queryFn: () => api.publicList(e.name, { limit: block.limit ?? 12 }) });
  const rows: any[] = q.data?.data ?? [];
  if (!rows.length) return null;
  return (
    <div className="rounded-3xl border border-border/70 bg-card px-6 py-10 sm:px-10">
      {block.title && <p className="ds-eyebrow mb-8 text-center text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{fill(block.title, ctx)}</p>}
      <ul className="flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
        {rows.map((row) => {
          const href = block.link ? linkFor(block.link, row) : undefined;
          const mark = block.logo && row[block.logo] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(String(row[block.logo]), 240)} alt={row[block.name]} className="h-8 w-auto opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0" />
          ) : (
            <span className="ds-display text-xl font-semibold tracking-tight text-muted-foreground/70 transition-colors hover:text-foreground">{row[block.name]}</span>
          );
          return <li key={row.id}>{href ? <Link href={href}>{mark}</Link> : mark}</li>;
        })}
      </ul>
    </div>
  );
}

// ── call to action band ──────────────────────────────────────────────────────

export function CtaBlock({ block, ctx }: BlockProps) {
  const tone: string = block.tone ?? 'primary';
  return (
    <section
      className={cn(
        'relative isolate overflow-hidden rounded-3xl px-6 py-14 sm:px-14 sm:py-16',
        tone === 'dark' ? 'bg-zinc-950 text-white' : tone === 'light' ? 'border border-border/70 bg-muted/50' : 'bg-primary text-primary-foreground',
      )}
    >
      {tone === 'primary' && (
        <div className="pointer-events-none absolute -right-24 -top-24 -z-10 h-80 w-80 rounded-full bg-white/15 blur-3xl" aria-hidden />
      )}
      <div className={cn('grid items-center gap-10', block.image && 'lg:grid-cols-[1.2fr_1fr]')}>
        <div>
          {block.eyebrow && <p className="ds-eyebrow text-xs font-semibold uppercase tracking-[0.16em] opacity-80">{fill(block.eyebrow, ctx)}</p>}
          <h2 className="ds-display ds-section mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-[40px]">{fill(block.heading, ctx)}</h2>
          {block.text && <p className={cn('mt-4 max-w-xl text-[15px] leading-relaxed', tone === 'light' ? 'text-muted-foreground' : 'opacity-85')}>{fill(block.text, ctx)}</p>}
          <div className="mt-8">
            <CtaButtons primary={block.primary} secondary={block.secondary} inverted={tone !== 'light'} ctx={ctx} />
          </div>
        </div>
        {block.image && <ImageBox src={block.image} alt="" width={800} className="hidden aspect-[4/3] w-full rounded-2xl lg:block" />}
      </div>
    </section>
  );
}
