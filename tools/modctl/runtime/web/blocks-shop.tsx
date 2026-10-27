'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CreditCard, Info, Loader2, Lock, MessageSquareText, Minus, PenLine, Plus, Search, SearchX, ShoppingBag, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { fromProcedure, useActionRunner } from './actions';
import { api, errorMessage } from './api';
import { SectionHeading } from './blocks-marketing';
import { useCart } from './cart';
import { bandLabel, fieldLabel, formatDate, formatMoney, interpolate, pluralOf, TONE_CLASS } from './format';
import { CardInput, type CardValue } from './inputs';
import { childEntity, entity as entityOf, hasAny, linkFor, pathFor, readPath, recordEntity, relatedLabel, SPEC } from './spec';
import type { BlockProps } from './blocks-data';
import type { PageCtx, Perk } from './types';
import { Avatar, EmptyState, Icon, ImageBox, Panel, QueryState, Spinner, Stars, ToneBadge, useRoles } from './ui';
import { t, tn, tr } from './text';

const resolve = (v: unknown, ctx: PageCtx) =>
  typeof v === 'string' && v.startsWith('$') ? readPath({ page: ctx.records, query: ctx.query, params: ctx.params }, v.slice(1)) : v;
const fill = (text: string | undefined, ctx: PageCtx) => interpolate(text, { page: ctx.records, params: ctx.params, query: ctx.query });

// ── simple content ────────────────────────────────────────────────────────────

const BANNER_ICON = { success: CircleCheck, warning: TriangleAlert, danger: CircleAlert } as Record<string, typeof Info>;

export function BannerBlock({ block, ctx }: BlockProps) {
  const href = block.link ? linkFor({ page: block.link.page }, null, { params: ctx.params }) : undefined;
  const tone = (block.tone ?? 'info') as keyof typeof TONE_CLASS;
  const IconC = BANNER_ICON[tone] ?? Info;
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-sm', TONE_CLASS[tone])}>
      <span className="flex items-center gap-2.5">
        <IconC className="h-[18px] w-[18px] shrink-0" />
        {fill(block.text, ctx)}
      </span>
      {href && (
        <Button asChild size="sm" variant="outline" className="rounded-full bg-background/70">
          <Link href={href}>{block.link.label}</Link>
        </Button>
      )}
    </div>
  );
}

export function RichTextBlock({ block }: BlockProps) {
  const paragraphs = String(block.markdown ?? '').split(/\n{2,}/);
  return (
    <Panel title={block.title} bare={!block.title}>
      <div className="grid gap-3 text-sm leading-relaxed text-muted-foreground">
        {paragraphs.map((p, i) =>
          /^[-*] /m.test(p) ? (
            <ul key={i} className="list-disc pl-5">
              {p.split('\n').map((l, j) => (
                <li key={j}>{l.replace(/^[-*]\s+/, '')}</li>
              ))}
            </ul>
          ) : (
            <p key={i}>{p}</p>
          ),
        )}
      </div>
    </Panel>
  );
}

// ── catalog ───────────────────────────────────────────────────────────────────

const TILE_ASPECT: Record<string, string> = { portrait: 'aspect-[4/5]', square: 'aspect-square', landscape: 'aspect-[4/3]' };
const TILE_COLS: Record<number, string> = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };

export function CategoryTilesBlock({ block, ctx }: BlockProps) {
  const q = useQuery({ queryKey: ['public', block.entity, 'tiles', block.sort], queryFn: () => api.publicList(block.entity, { sort: block.sort, limit: block.limit ?? 12 }) });
  const rows: any[] = q.data?.data ?? [];
  const caption = block.style === 'caption';
  const aspect = TILE_ASPECT[block.aspect ?? 'portrait'];
  const grid = cn('grid grid-cols-2', TILE_COLS[block.columns ?? 4], caption ? 'gap-x-5 gap-y-10' : 'gap-4');
  return (
    <section>
      <SectionHeading eyebrow={fill(block.eyebrow, ctx)} title={fill(block.title, ctx)} description={fill(block.description, ctx)} />
      {q.isLoading ? (
        <div className={grid}>
          {Array.from({ length: block.columns ?? 4 }, (_, i) => (
            <div key={i} className={cn(aspect, 'animate-pulse rounded-2xl bg-muted')} />
          ))}
        </div>
      ) : (
        <div className={grid}>
          {rows.map((row) => {
            const href = linkFor(block.link, row, { params: ctx.params }) ?? '#';
            const image = (
              <ImageBox
                src={block.imageField ? row[block.imageField] : undefined}
                alt={row[block.titleField]}
                label={row[block.titleField]}
                width={480}
                sizes="(min-width: 640px) 25vw, 50vw"
                className="h-full w-full transition-transform duration-700 group-hover:scale-105"
              />
            );
            if (caption) {
              // Editorial: the photo alone, the name set underneath.
              return (
                <Link key={row.id} href={href} className="group block outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
                  <span className={cn('block overflow-hidden rounded-2xl bg-muted', aspect)}>{image}</span>
                  <span className="mt-4 flex items-center justify-between gap-3">
                    <span className="ds-nav text-sm font-medium">{row[block.titleField]}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </span>
                </Link>
              );
            }
            return (
              <Link key={row.id} href={href} className={cn('group relative overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring', aspect)}>
                {image}
                <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 p-4">
                  <span className="block text-base font-semibold text-white">{row[block.titleField]}</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-white/80 transition-colors group-hover:text-white">
                    {t('categoryTiles.shopNow')} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ProductCard({ row, card, entityName, href }: { row: any; card: any; entityName: string; href?: string }) {
  const e = entityOf(entityName);
  const price = row[card.price];
  const compare = card.compareAt ? row[card.compareAt] : undefined;
  const salePct = card.sale && compare && price && compare > price ? Math.round((1 - price / compare) * 100) : 0;
  const isNew = card.new && row[card.new.field] && Date.now() - new Date(row[card.new.field]).getTime() < card.new.days * 86_400_000;
  const badge = card.badge && row[card.badge.field] ? card.badge.text : undefined;
  const brand = card.brand ? relatedLabel(e, card.brand, row[card.brand]) : '';
  const look = SPEC.design.productCard;
  const aspect = look.image === 'portrait' ? 'aspect-[3/4]' : 'aspect-square';
  if (look.style === 'minimal') {
    // Editorial: an unframed photo, one quiet tag, the name and price set small underneath.
    const centered = SPEC.design.sections.align === 'center';
    const tag = isNew ? t('productGrid.new') : salePct > 0 ? `−${salePct}%` : badge;
    return (
      <Link href={href ?? '#'} className="group flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
        <div className={cn('relative overflow-hidden bg-muted', aspect)}>
          <ImageBox
            src={card.image ? row[card.image] : undefined}
            alt={row[card.title]}
            label={row[card.title]}
            width={560}
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="h-full w-full transition-transform duration-[1200ms] ease-out group-hover:scale-[1.03]"
          />
          {tag && <span className="ds-eyebrow absolute left-3 top-3 bg-background/90 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-foreground">{tag}</span>}
        </div>
        <div className={cn('flex flex-1 flex-col pt-4', centered && 'items-center text-center')}>
          {(brand || card.subtitle) && <p className="ds-eyebrow mb-1.5 truncate text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{brand || interpolate(card.subtitle, {}, row)}</p>}
          <p className="ds-nav line-clamp-2 text-[13px] font-medium leading-snug">{row[card.title]}</p>
          <p className="mt-1.5 flex items-baseline gap-2 text-sm tabular-nums text-muted-foreground">
            {price != null ? <span className="text-foreground">{formatMoney(price)}</span> : <span>{t('productGrid.unavailable')}</span>}
            {compare && compare > (price ?? 0) ? <span className="line-through">{formatMoney(compare)}</span> : null}
          </p>
        </div>
      </Link>
    );
  }
  return (
    <Link href={href ?? '#'} className="group flex flex-col rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
      <div className={cn('relative overflow-hidden rounded-2xl bg-muted', aspect)}>
        <ImageBox
          src={card.image ? row[card.image] : undefined}
          alt={row[card.title]}
          label={row[card.title]}
          width={480}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          className="h-full w-full transition-transform duration-700 group-hover:scale-[1.04]"
        />
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {salePct > 0 && <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">−{salePct}%</span>}
          {isNew && <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background shadow-sm">{t('productGrid.new')}</span>}
          {badge && <span className="rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold text-primary shadow-sm backdrop-blur">{badge}</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col px-0.5 pt-3.5">
        {(brand || card.subtitle) && <p className="mb-1 truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{brand || interpolate(card.subtitle, {}, row)}</p>}
        <p className="line-clamp-2 text-[15px] font-medium leading-snug transition-colors group-hover:text-primary">{row[card.title]}</p>
        {card.rating && Number(row[card.rating.count]) > 0 && (
          <div className="mt-1.5">
            <Stars value={Number(row[card.rating.avg])} scale={card.rating.scale} count={Number(row[card.rating.count])} size={13} />
          </div>
        )}
        <p className="mt-auto flex items-baseline gap-2 pt-2 tabular-nums">
          {price != null ? <span className={cn('text-[15px] font-semibold', salePct > 0 && 'text-danger')}>{formatMoney(price)}</span> : <span className="text-sm text-muted-foreground">{t('productGrid.unavailable')}</span>}
          {compare && compare > (price ?? 0) ? <span className="text-sm text-muted-foreground line-through">{formatMoney(compare)}</span> : null}
        </p>
      </div>
    </Link>
  );
}

function FacetSelect({ entityName, value, onChange }: { entityName: string; value: string; onChange: (v: string) => void }) {
  const q = useQuery({ queryKey: ['public', entityName, 'facet'], queryFn: () => api.publicList(entityName, { limit: 100 }) });
  const e = entityOf(entityName);
  const all = t('productGrid.facetAll', { entities: pluralOf(entityName) });
  return (
    <Select value={value || '__all__'} onValueChange={(v) => onChange(v === '__all__' ? '' : v)}>
      <SelectTrigger className="ds-shape h-10 w-48 rounded-full bg-background" aria-label={e.plural}>
        <SelectValue placeholder={all} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{all}</SelectItem>
        {(q.data?.data ?? []).map((r: any) => (
          <SelectItem key={r.id} value={r.id}>
            {e.labelFields.map((f) => r[f]).join(' ') || r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The product grid's columns and gaps (a minimal card needs more air). */
const productGrid = () => cn('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4', SPEC.design.productCard.style === 'minimal' ? 'gap-x-6 gap-y-12' : 'gap-x-5 gap-y-9');

function ProductSkeletons({ n }: { n: number }) {
  return (
    <div className={productGrid()} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>
          <div className={cn('animate-pulse rounded-2xl bg-muted', SPEC.design.productCard.image === 'portrait' ? 'aspect-[3/4]' : 'aspect-square')} />
          <div className="mt-4 h-3 w-1/3 animate-pulse rounded bg-muted" />
          <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-muted" />
          <div className="mt-3 h-4 w-1/4 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function ProductGridBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const [q, setQ] = React.useState(ctx.query.q ?? '');
  const [dq, setDq] = React.useState(q);
  const [facets, setFacets] = React.useState<Record<string, string>>({});
  // With sort choices but no default, the first choice applies (and the picker shows it).
  const [sort, setSort] = React.useState<string | undefined>(block.sort ?? block.sortOptions?.[0]?.value);
  const [page, setPage] = React.useState(1);
  React.useEffect(() => setQ(ctx.query.q ?? ''), [ctx.query.q]);
  React.useEffect(() => {
    const t = setTimeout(() => setDq(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const filter: Record<string, string> = {};
  for (const [k, raw] of Object.entries(block.filter ?? {})) {
    const v = resolve(raw, ctx);
    if (v === undefined || v === null || v === '') continue;
    const f = e.fields[k];
    filter[f?.type === 'relation' ? f.fk! : k] = String(v);
  }
  const exclude = block.exclude ? resolve(block.exclude, ctx) : undefined;
  const limit = block.limit ?? block.pageSize ?? 12;
  const params = { ...filter, ...facets, ...(block.search && dq ? { q: dq } : {}), sort, exclude, page: block.limit ? 1 : page, limit };
  const query = useQuery({ queryKey: ['public', e.name, params], queryFn: () => api.publicList(e.name, params) });
  const rows = query.data?.data ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const showToolbar = block.search || block.facets?.length || block.sortOptions?.length;
  const noun = pluralOf(e.name).toLowerCase();
  if (!showToolbar && !query.isLoading && rows.length === 0) return null; // an empty "related" shelf adds nothing
  return (
    <section>
      <SectionHeading eyebrow={fill(block.eyebrow, ctx)} title={fill(block.title, ctx)} description={fill(block.description, ctx)} />
      {showToolbar && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-5">
          <p className="text-sm text-muted-foreground">{query.isLoading ? t('common.loading') : tn('productGrid.count', total, { entity: e.label, entities: noun })}</p>
          <div className="flex flex-wrap items-center gap-2">
            {block.search && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(ev) => (setQ(ev.target.value), setPage(1))} placeholder={t('productGrid.search.placeholder', { entities: noun })} className="ds-shape h-10 w-60 rounded-full bg-background pl-10" aria-label={t('productGrid.search.label', { entities: noun })} />
              </div>
            )}
            {(block.facets ?? []).map((name: string) => {
              const f = e.fields[name];
              if (!f || f.type !== 'relation') return null;
              return <FacetSelect key={name} entityName={f.target!} value={facets[f.fk!] ?? ''} onChange={(v) => (setFacets((s) => ({ ...s, [f.fk!]: v })), setPage(1))} />;
            })}
            {block.sortOptions?.length ? (
              <Select value={sort} onValueChange={(v) => (setSort(v), setPage(1))}>
                <SelectTrigger className="ds-shape h-10 w-48 rounded-full bg-background" aria-label={t('productGrid.sort')}>
                  <SelectValue placeholder={t('productGrid.sort')} />
                </SelectTrigger>
                <SelectContent>
                  {block.sortOptions.map((o: { label: string; value: string }) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
        </div>
      )}
      {query.isLoading ? (
        <ProductSkeletons n={Math.min(limit, 8)} />
      ) : (
        <QueryState query={query}>
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title={t('productGrid.empty.title', { entities: noun })}>
              {t('productGrid.empty.text')}
            </EmptyState>
          ) : (
            <div className={productGrid()}>
              {rows.map((row: any) => (
                <ProductCard key={row.id} row={row} card={block.card} entityName={e.name} href={linkFor(block.link, row, { params: ctx.params })} />
              ))}
            </div>
          )}
        </QueryState>
      )}
      {!block.limit && pages > 1 && (
        <nav className="mt-10 flex items-center justify-center gap-3" aria-label={t('productGrid.pagination')}>
          <Button variant="outline" size="sm" className="rounded-full" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronLeft className="mr-1 h-4 w-4" /> {t('productGrid.previous')}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t('productGrid.page', { page, pages })}
          </span>
          <Button variant="outline" size="sm" className="rounded-full" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            {t('productGrid.next')} <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </nav>
      )}
    </section>
  );
}

function QtyStepper({ value, onChange, max, size = 'md' }: { value: number; onChange: (n: number) => void; max: number; size?: 'sm' | 'md' }) {
  const h = size === 'sm' ? 'h-8 w-8' : 'h-11 w-11';
  return (
    <div className="ds-shape inline-flex items-center rounded-full border border-border bg-background">
      <Button type="button" variant="ghost" size="icon" className={cn('rounded-full', h)} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label={t('input.qty.decrease')}>
        <Minus className="h-4 w-4" />
      </Button>
      <span className="w-8 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {value}
      </span>
      <Button type="button" variant="ghost" size="icon" className={cn('rounded-full', h)} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={t('input.qty.increase')}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

function PerkList({ perks, className }: { perks?: Perk[]; className?: string }) {
  if (!perks?.length) return null;
  return (
    <ul className={cn('grid divide-y divide-border/70 rounded-2xl border border-border/70', className)}>
      {perks.map((p) => (
        <li key={p.title} className="flex items-start gap-3 px-4 py-3.5">
          <Icon name={p.icon} className="mt-0.5 h-[18px] w-[18px] text-primary" />
          <span>
            <span className="block text-sm font-medium">{p.title}</span>
            {p.text && <span className="block text-[13px] text-muted-foreground">{p.text}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ProductDetailBlock({ block, ctx }: BlockProps) {
  const row = ctx.records[block.record];
  const titleField = block.title as string;
  const router = useRouter();
  const add = useCart((s) => s.add);
  const v = block.variants;
  const productEntity = recordEntity(ctx, block.record);
  const variantEntity = childEntity(productEntity, v.from);
  const variants: any[] = (row?.[v.from] ?? []) as any[];
  const [selectedId, setSelectedId] = React.useState<string | undefined>(() => (variants.find((x) => x[v.stock] > 0) ?? variants[0])?.id);
  const [qty, setQty] = React.useState(1);
  const [active, setActive] = React.useState(0);
  if (!row) return null;
  const selected = variants.find((x) => x.id === selectedId);
  const stock = Number(selected?.[v.stock] ?? 0);
  const band = selected && variantEntity ? bandLabel(variantEntity.name, v.stock, stock) : undefined;
  const maxQty = Math.max(1, Math.min(v.maxQty ?? 10, stock));
  // gallery: the selected variant's photo, the product photo, then the gallery rows (deduplicated)
  const g = block.gallery;
  const shots: { src: string; alt: string }[] = [];
  const pushShot = (src: unknown, alt: string) => {
    if (typeof src === 'string' && src && !shots.some((s) => s.src === src)) shots.push({ src, alt });
  };
  if (v.image && selected?.[v.image]) pushShot(selected[v.image], `${row[titleField]} — ${selected[v.label]}`);
  if (block.image) pushShot(row[block.image], row[titleField]);
  for (const gr of (g ? (row[g.from] ?? []) : []) as any[]) pushShot(gr[g.url], (g.alt && gr[g.alt]) || row[titleField]);
  const shot = shots[Math.min(active, Math.max(0, shots.length - 1))];
  const optionNames: string[] = (v.options ?? []).filter((o: string) => variants.some((x) => x[o]));
  const swatches: Record<string, string> = v.swatches ?? {};
  const swatchOption = optionNames.length === 1 && variants.every((x) => swatches[x[optionNames[0]]]) ? optionNames[0] : undefined;
  const categoryHref = block.category ? linkFor(block.category.link, row[block.category.field], { params: ctx.params }) : undefined;
  const categoryLabel = block.category && row[block.category.field] ? relatedLabel(productEntity, block.category.field, row[block.category.field]) : '';
  const price = selected?.[v.price];
  const compare = v.compareAt ? selected?.[v.compareAt] : undefined;
  const salePct = compare && price && compare > price ? Math.round((1 - price / compare) * 100) : 0;
  const description = block.description ? row[block.description] : undefined;
  const highlights: string[] = block.highlights && row[block.highlights] ? String(row[block.highlights]).split('\n').filter(Boolean) : [];
  const ratingCount = block.rating ? Number(row[block.rating.count]) : 0;
  const addToCart = (then?: () => void) => {
    add(selected.id, qty);
    if (then) return then();
    toast.success(tn('productDetail.added', qty, { product: row[titleField] }), { action: { label: t('productDetail.viewCart'), onClick: () => router.push(pathFor(block.cart)) } });
  };
  const storeHome = SPEC.surfaces[SPEC.pages[ctx.pageId]?.surface ?? '']?.home;
  const brandLabel = block.brand && row[block.brand] ? relatedLabel(productEntity, block.brand, row[block.brand]) : '';
  return (
    <section>
      {block.breadcrumbs && (
        <nav aria-label={t('breadcrumb.label')} className="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <Link href={storeHome ? pathFor(storeHome) : '/'} className="hover:text-foreground">
            {t('breadcrumb.home')}
          </Link>
          {categoryLabel && (
            <>
              <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden />
              {categoryHref ? (
                <Link href={categoryHref} className="hover:text-foreground">
                  {categoryLabel}
                </Link>
              ) : (
                <span>{categoryLabel}</span>
              )}
            </>
          )}
          <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden />
          <span className="truncate font-medium text-foreground" aria-current="page">
            {row[titleField]}
          </span>
        </nav>
      )}
      <div className="grid gap-10 lg:grid-cols-[1.08fr_1fr] xl:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="relative overflow-hidden rounded-3xl bg-muted">
            <ImageBox key={shot?.src} src={shot?.src} alt={shot?.alt ?? row[titleField]} label={row[titleField]} eager width={900} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-square w-full" />
            {salePct > 0 && <span className="absolute left-4 top-4 rounded-full bg-danger px-2.5 py-1 text-xs font-semibold text-white">−{salePct}%</span>}
          </div>
          {shots.length > 1 && (
            <div className="mt-4 grid grid-cols-5 gap-3" role="tablist" aria-label={t('productDetail.photos')}>
              {shots.slice(0, 5).map((s, i) => (
                <button
                  key={s.src}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  aria-label={t('productDetail.photo', { n: i + 1 })}
                  onClick={() => setActive(i)}
                  className={cn('overflow-hidden rounded-xl bg-muted outline-none ring-offset-2 ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring', i === active ? 'ring-2 ring-primary' : 'opacity-70 hover:opacity-100')}
                >
                  <ImageBox src={s.src} alt="" width={160} className="aspect-square w-full" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col">
          {(brandLabel || categoryLabel) && (
            <div className="ds-eyebrow flex flex-wrap items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.12em]">
              {brandLabel && <span className="text-[color:var(--ds-accent,var(--primary))]">{brandLabel}</span>}
              {brandLabel && categoryLabel && <span className="text-muted-foreground/50">·</span>}
              {categoryLabel &&
                (categoryHref ? (
                  <Link href={categoryHref} className="text-muted-foreground hover:text-foreground">
                    {categoryLabel}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{categoryLabel}</span>
                ))}
            </div>
          )}
          <h1 className="ds-display ds-page mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-[40px]">{row[titleField]}</h1>
          {block.rating && ratingCount > 0 && (
            <a href="#reviews" className="mt-3 inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <Stars value={Number(row[block.rating.avg])} scale={block.rating.scale} size={16} />
              <span>
                {(Number(row[block.rating.avg]) / block.rating.scale).toFixed(1)} · {tn('productDetail.reviews', ratingCount)}
              </span>
            </a>
          )}
          <div className="mt-6 flex flex-wrap items-baseline gap-3 tabular-nums">
            <span className={cn('text-3xl font-semibold', salePct > 0 && 'text-danger')}>{selected ? formatMoney(price) : '—'}</span>
            {compare && compare > (price ?? 0) ? <span className="text-lg text-muted-foreground line-through">{formatMoney(compare)}</span> : null}
            {salePct > 0 && <ToneBadge tone="danger">{t('productDetail.save', { amount: formatMoney(compare - price) })}</ToneBadge>}
          </div>
          {!block.tabs && description && <p className="mt-5 leading-relaxed text-muted-foreground">{description}</p>}
          {variants.length > 1 && (
            <div className="mt-7">
              <p className="mb-3 text-sm">
                <span className="font-medium">{optionNames.length === 1 ? fieldLabel(variantEntity?.fields[optionNames[0]], optionNames[0]) : t('productDetail.option')}</span>
                {selected && <span className="text-muted-foreground"> · {selected[optionNames[0] ?? v.label] ?? selected[v.label]}</span>}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {variants.map((x) => {
                  const out = Number(x[v.stock]) <= 0;
                  const on = x.id === selectedId;
                  const pick = () => (setSelectedId(x.id), setQty(1), setActive(0));
                  if (swatchOption) {
                    return (
                      <button
                        key={x.id}
                        type="button"
                        onClick={pick}
                        aria-label={out ? t('productDetail.optionOut', { option: x[swatchOption] }) : x[swatchOption]}
                        aria-pressed={on}
                        title={x[swatchOption]}
                        className={cn(
                          'relative h-10 w-10 rounded-full border border-black/10 outline-none ring-offset-2 ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring',
                          on ? 'ring-2 ring-primary' : 'hover:scale-105',
                          out && 'opacity-40',
                        )}
                        style={{ background: swatches[x[swatchOption]] }}
                      >
                        {out && <span className="absolute left-1/2 top-1/2 h-px w-8 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-foreground/70" />}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={x.id}
                      type="button"
                      onClick={pick}
                      aria-pressed={on}
                      className={cn(
                        'rounded-full border px-4 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                        on ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:border-primary/50',
                        out && 'text-muted-foreground line-through',
                      )}
                    >
                      {x[v.label]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {band && (
            <p className="mt-6 flex items-center gap-2 text-sm">
              <span className={cn('h-2 w-2 rounded-full', band.tone === 'success' ? 'bg-success' : band.tone === 'warning' ? 'bg-warning' : 'bg-danger')} aria-hidden />
              {band.text}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <QtyStepper value={qty} onChange={setQty} max={maxQty} />
            <Button size="lg" className="h-12 flex-1 rounded-full text-[15px]" disabled={!selected || stock <= 0} onClick={() => addToCart()}>
              <ShoppingBag className="mr-2 h-[18px] w-[18px]" />
              {stock <= 0 ? t('productDetail.outOfStock') : (block.addLabel ?? t('productDetail.add'))}
            </Button>
          </div>
          {stock > 0 && (
            <Button variant="outline" size="lg" className="mt-3 h-12 rounded-full text-[15px]" disabled={!selected} onClick={() => addToCart(() => router.push(pathFor(block.cart)))}>
              {block.buyLabel ?? t('productDetail.buy')}
            </Button>
          )}
          <PerkList perks={block.perks} className="mt-8" />
          {!block.tabs && highlights.length > 0 && (
            <ul className="mt-6 grid gap-2 text-sm">
              {highlights.map((h) => (
                <li key={h} className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-success" /> {h}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {block.tabs && (description || highlights.length > 0) && (
        <Tabs defaultValue={description ? 'description' : 'highlights'} className="mt-14">
          <TabsList className="h-11 rounded-full p-1">
            {description && (
              <TabsTrigger value="description" className="rounded-full px-5">
                {t('productDetail.description')}
              </TabsTrigger>
            )}
            {highlights.length > 0 && (
              <TabsTrigger value="highlights" className="rounded-full px-5">
                {fieldLabel(productEntity?.fields[block.highlights], block.highlights)}
              </TabsTrigger>
            )}
          </TabsList>
          {description && (
            <TabsContent value="description" className="mt-6 max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
              {description}
            </TabsContent>
          )}
          {highlights.length > 0 && (
            <TabsContent value="highlights" className="mt-6">
              <ul className="grid max-w-3xl gap-3 sm:grid-cols-2">
                {highlights.map((h) => (
                  <li key={h} className="flex items-center gap-3 rounded-xl border border-border/70 px-4 py-3 text-sm">
                    <BadgeCheck className="h-[18px] w-[18px] shrink-0 text-success" /> {h}
                  </li>
                ))}
              </ul>
            </TabsContent>
          )}
        </Tabs>
      )}
    </section>
  );
}

export function ReviewsBlock({ block, ctx }: BlockProps) {
  const product = ctx.records[block.record];
  const roles = useRoles();
  const pathname = usePathname();
  const runner = useActionRunner();
  const e = entityOf(block.entity);
  const via = e.fields[block.via];
  const params = { [via?.fk ?? `${block.via}Id`]: product?.id, sort: block.date ? `${block.date}:desc` : undefined, limit: 50 };
  const q = useQuery({ queryKey: ['public', e.name, params], queryFn: () => api.publicList(e.name, params), enabled: !!product?.id });
  const proc = block.write ? SPEC.procedures[block.write.procedure] : undefined;
  const canWrite = !!proc && hasAny(roles, proc.roles);
  const avail = useQuery({
    queryKey: ['available', proc?.entity, product?.id, 'write'],
    queryFn: () => api.available(proc!.entity!, product.id),
    enabled: canWrite && !!product?.id,
  });
  if (!product) return null;
  const status = avail.data?.find((a) => a.kind === 'procedure' && a.name === proc?.name);
  const rows: any[] = q.data?.data ?? [];
  const count = block.summary ? Number(product[block.summary.count]) : rows.length;
  const avg = block.summary ? Number(product[block.summary.avg]) / block.summary.scale : rows.reduce((s, r) => s + Number(r[block.rating]), 0) / Math.max(1, rows.length);
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: rows.filter((r) => Math.round(Number(r[block.rating])) === n).length }));
  const writeButton = proc ? (
    roles.length === 0 ? (
      <Button asChild variant="outline" className="w-full rounded-full">
        <Link href={`${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(pathname)}`}>
          <PenLine className="mr-1.5 h-4 w-4" /> {t('reviews.signIn')}
        </Link>
      </Button>
    ) : canWrite ? (
      <Button variant="outline" className="w-full rounded-full" disabled={!status?.enabled} title={status?.reason} onClick={() => runner.run(fromProcedure(proc), product)}>
        <PenLine className="mr-1.5 h-4 w-4" /> {proc.label}
      </Button>
    ) : null
  ) : null;
  return (
    <section id="reviews" className="scroll-mt-28">
      <SectionHeading eyebrow={block.eyebrow} title={block.title ?? t('reviews.title')} />
      <div className="grid gap-8 lg:grid-cols-[300px_1fr] lg:gap-12">
        <aside className="h-fit rounded-2xl border border-border/70 bg-card p-6">
          {count > 0 ? (
            <>
              <p className="text-5xl font-semibold tracking-tight">{avg.toFixed(1)}</p>
              <div className="mt-2">
                <Stars value={avg} size={18} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {tn('reviews.basedOn', count)}
              </p>
            </>
          ) : (
            <>
              <Stars value={0} size={18} />
              <p className="mt-2 text-sm font-medium text-muted-foreground">{t('reviews.noRatings')}</p>
            </>
          )}
          {rows.length > 0 && (
            <ul className="mt-5 grid gap-2" aria-label={t('reviews.breakdown')}>
              {dist.map((d) => (
                <li key={d.n} className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="w-3 tabular-nums">{d.n}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(d.c / rows.length) * 100}%` }} />
                  </span>
                  <span className="w-5 text-right tabular-nums">{d.c}</span>
                </li>
              ))}
            </ul>
          )}
          {writeButton && <div className="mt-6">{writeButton}</div>}
          {canWrite && status && !status.enabled && <p className="mt-3 text-xs text-muted-foreground">{status.reason}</p>}
        </aside>
        <QueryState query={q}>
          {rows.length === 0 ? (
            <EmptyState icon={MessageSquareText} title={t('reviews.empty.title')}>
              {t('reviews.empty.text')}
            </EmptyState>
          ) : (
            <ul className="grid gap-4">
              {rows.map((r: any) => (
                <li key={r.id} className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={String((block.author && r[block.author]) || t('reviews.anonymous'))} size="sm" />
                      <div>
                        <p className="text-sm font-semibold">{(block.author && r[block.author]) || t('reviews.anonymous')}</p>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          {block.date && <span>{formatDate(r[block.date])}</span>}
                          {block.verified && r[block.verified] && (
                            <span className="inline-flex items-center gap-1 text-success">
                              <BadgeCheck className="h-3.5 w-3.5" /> {t('reviews.verified')}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <Stars value={Number(r[block.rating])} size={14} />
                  </div>
                  {block.heading && r[block.heading] && <p className="mt-4 font-semibold">{r[block.heading]}</p>}
                  {block.body && <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-muted-foreground">{r[block.body]}</p>}
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </div>
      {runner.element}
    </section>
  );
}

// ── cart ──────────────────────────────────────────────────────────────────────

export function useCartRows(variantEntity: string) {
  const lines = useCart((s) => s.lines);
  const ids = lines.map((l) => l.variantId).sort();
  const q = useQuery({
    queryKey: ['public', variantEntity, 'cart', ids],
    queryFn: () => api.publicList(variantEntity, { ids: ids.join(','), limit: 100 }),
    enabled: ids.length > 0,
  });
  const byId = new Map((q.data?.data ?? []).map((v: any) => [v.id, v]));
  return { lines, query: q, byId };
}

/** Lowest "free over" threshold among the active public shipping methods (checkout mapping). */
function useFreeShippingThreshold(enabled: boolean): number | undefined {
  const s = SPEC.checkout?.shipping;
  const q = useQuery({ queryKey: ['public', s?.entity, 'free-shipping'], queryFn: () => api.publicList(s!.entity, { limit: 50 }), enabled: enabled && !!s?.freeOver });
  const values = (q.data?.data ?? []).map((m: any) => m[s!.freeOver!]).filter((v: unknown) => typeof v === 'number' && v > 0) as number[];
  return values.length ? Math.min(...values) : undefined;
}

export function CartBlock({ block }: BlockProps) {
  const heading: string = block.title ?? t('cart.title');
  const vs = block.variant;
  const { lines, query, byId } = useCartRows(vs.entity);
  const setQty = useCart((s) => s.set);
  const remove = useCart((s) => s.remove);
  const roles = useRoles();
  const threshold = useFreeShippingThreshold(!!block.freeShipping);
  const flow = SPEC.flows[block.checkout];
  const checkoutHref = flow ? flow.path : pathFor(block.checkout);
  const signedIn = roles.length > 0;
  const canCheckout = flow ? hasAny(roles, flow.roles) : true;
  const available = lines.filter((l) => byId.has(l.variantId));
  const subtotal = available.reduce((s, l) => s + Number(byId.get(l.variantId)?.[vs.price] ?? 0) * l.qty, 0);
  const items = lines.reduce((n, l) => n + l.qty, 0);
  if (lines.length === 0) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 py-20 text-center">
        <span className="mb-2 flex h-20 w-20 items-center justify-center rounded-full bg-primary-soft text-primary ring-8 ring-primary-soft/40">
          <ShoppingBag className="h-9 w-9" />
        </span>
        <h1 className="ds-display ds-section text-2xl font-semibold tracking-tight">{t('cart.empty.title', { title: heading })}</h1>
        <p className="text-sm text-muted-foreground">{t('cart.empty.text')}</p>
        {block.continue && (
          <Button asChild className="mt-3 rounded-full px-6">
            <Link href={pathFor(block.continue)}>
              {t('cart.empty.cta')} <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
        )}
      </div>
    );
  }
  const remaining = threshold ? Math.max(0, threshold - subtotal) : undefined;
  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ds-display ds-page text-[28px] font-semibold tracking-tight">{heading}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tn('cart.items', items)}
          </p>
        </div>
        {block.continue && (
          <Link href={pathFor(block.continue)} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" /> {t('cart.continue')}
          </Link>
        )}
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <QueryState query={{ ...query, isLoading: query.isLoading && lines.length > 0 }}>
          <ul className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card">
            {lines.map((l) => {
              const v = byId.get(l.variantId);
              if (!v) {
                return (
                  <li key={l.variantId} className="flex items-center justify-between gap-3 p-5 text-sm text-muted-foreground">
                    <span>{t('cart.line.unavailable')}</span>
                    <Button variant="ghost" size="sm" onClick={() => remove(l.variantId)}>
                      {t('common.remove')}
                    </Button>
                  </li>
                );
              }
              const product = v[vs.product.field] ?? {};
              const stock = Number(v[vs.stock] ?? 0);
              const href = vs.product.link ? linkFor(vs.product.link, product) : undefined;
              const title = product[vs.product.title] ?? '';
              return (
                <li key={l.variantId} className="flex gap-4 p-4 sm:gap-5 sm:p-5">
                  <ImageBox src={(vs.image && v[vs.image]) || (vs.product.image && product[vs.product.image])} alt={title} label={title} width={200} className="h-24 w-24 shrink-0 rounded-xl sm:h-28 sm:w-28" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {href ? (
                          <Link href={href} className="line-clamp-2 font-medium hover:text-primary">
                            {title}
                          </Link>
                        ) : (
                          <span className="line-clamp-2 font-medium">{title}</span>
                        )}
                        <p className="mt-0.5 text-sm text-muted-foreground">{v[vs.label]}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{t('cart.line.each', { price: formatMoney(v[vs.price]) })}</p>
                      </div>
                      <span className="font-semibold tabular-nums">{formatMoney(Number(v[vs.price]) * l.qty)}</span>
                    </div>
                    {stock < l.qty && <span className="mt-1 text-xs text-danger">{tn('cart.line.lowStock', stock)}</span>}
                    <div className="mt-auto flex items-center gap-3 pt-3">
                      <QtyStepper size="sm" value={l.qty} onChange={(n) => setQty(l.variantId, n)} max={Math.max(1, Math.min(10, stock))} />
                      <button type="button" className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-danger" onClick={() => remove(l.variantId)} aria-label={t('cart.line.remove', { item: title })}>
                        <Trash2 className="h-4 w-4" /> {t('common.remove')}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </QueryState>
        <aside className="h-fit rounded-2xl border border-border/70 bg-card p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold">{t('order.summary')}</h2>
          {remaining !== undefined && (
            <div className="mt-5 rounded-xl bg-muted/60 p-4">
              <p className="text-sm">
                {remaining > 0 ? (
                  tr('cart.freeShipping.remaining', { amount: <span className="font-semibold">{formatMoney(remaining)}</span> })
                ) : (
                  <span className="font-medium text-success">{t('cart.freeShipping.unlocked')}</span>
                )}
              </p>
              <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-background" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, (subtotal / (threshold ?? 1)) * 100))}>
                <div className={cn('h-full rounded-full transition-[width] duration-500', remaining > 0 ? 'bg-primary' : 'bg-success')} style={{ width: `${Math.min(100, (subtotal / (threshold ?? 1)) * 100)}%` }} />
              </div>
            </div>
          )}
          <dl className="mt-5 grid gap-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('order.subtotal')}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('cart.shippingAndTax')}</dt>
              <dd className="text-muted-foreground">{t('cart.atCheckout')}</dd>
            </div>
          </dl>
          <div className="mt-6 grid gap-3">
            {signedIn && !canCheckout ? (
              <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">{t('cart.customersOnly')}</p>
            ) : (
              <Button asChild size="lg" className="h-12 rounded-full text-[15px]" disabled={available.length === 0}>
                <Link href={signedIn ? checkoutHref : `${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(checkoutHref)}`}>
                  {signedIn ? t('cart.checkout') : t('cart.signInToCheckout')} <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            )}
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" /> {t('cart.secure')}
            </p>
          </div>
          <PerkList perks={block.perks} className="mt-6" />
        </aside>
      </div>
    </div>
  );
}

// ── payment ───────────────────────────────────────────────────────────────────

export function CardPaymentForm({
  paymentId,
  amountCents,
  procedure,
  testCards = true,
  onApproved,
  onSkip,
  skipLabel,
}: {
  paymentId: string;
  amountCents?: number;
  procedure: string;
  testCards?: boolean;
  onApproved: (res: any) => void;
  onSkip?: () => void;
  skipLabel?: string;
}) {
  const qc = useQueryClient();
  const p = SPEC.procedures[procedure];
  const [card, setCard] = React.useState<CardValue>({ number: '', expMonth: '', expYear: '', cvc: '', name: '' });
  const [problem, setProblem] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const pay = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setProblem(undefined);
    try {
      const res = await api.runRow(p.entity!, paymentId, p.kebab, { card });
      await qc.invalidateQueries();
      if (res?.approved === false) {
        setProblem(res.message ?? t('payment.declined'));
        setCard((c) => ({ ...c, cvc: '' }));
      } else {
        toast.success(t('payment.approved'));
        onApproved(res);
      }
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={pay} className="grid gap-4">
      {testCards && (
        <div className="flex items-start gap-2.5 rounded-xl border border-info/30 bg-info-soft px-3.5 py-3 text-xs leading-relaxed text-info">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{tr('payment.testMode', { approved: <b>4242 4242 4242 4242</b>, declined: <b>4000 0000 0000 0002</b> })}</span>
        </div>
      )}
      <CardInput value={card} onChange={setCard} />
      {problem && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" className="h-12 rounded-full px-7 text-[15px]" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
          {t('payment.pay', { amount: amountCents !== undefined ? formatMoney(amountCents) : '' }).trim()}
        </Button>
        {onSkip && (
          <Button type="button" variant="ghost" className="rounded-full" onClick={onSkip}>
            {skipLabel ?? t('payment.later')}
          </Button>
        )}
      </div>
    </form>
  );
}

export function PaymentBlock({ block, ctx }: BlockProps) {
  const router = useRouter();
  const id = String(resolve(block.payment, ctx) ?? '');
  if (!id) return null;
  return (
    <Panel title={block.title ?? t('payment.title')} icon={CreditCard}>
      <CardPaymentForm
        paymentId={id}
        procedure={block.procedure}
        testCards={block.testCards ?? true}
        onApproved={() => {
          const href = block.done ? linkFor(block.done, null, { params: ctx.params }) : undefined;
          if (href) router.push(href);
        }}
      />
    </Panel>
  );
}

export { Spinner };
