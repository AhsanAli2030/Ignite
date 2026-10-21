'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Info, Loader2, Minus, PenLine, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { authService } from '@/lib/services/auth.service';
import { transformUser } from '@/lib/services/auth.types';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { fromProcedure, useActionRunner } from './actions';
import { api, errorMessage } from './api';
import { useCart } from './cart';
import { bandLabel, fieldLabel, formatDate, formatMoney, interpolate, TONE_CLASS } from './format';
import { CardInput, FieldInput, type CardValue, type Control } from './inputs';
import { childEntity, entity as entityOf, hasAny, landingFor, linkFor, pathFor, readPath, recordEntity, relatedLabel, SPEC } from './spec';
import type { BlockProps } from './blocks-data';
import type { PageCtx } from './types';
import { EmptyNote, ImageBox, Panel, QueryState, Spinner, Stars, ToneBadge, useRoles } from './ui';

const resolve = (v: unknown, ctx: PageCtx) =>
  typeof v === 'string' && v.startsWith('$') ? readPath({ page: ctx.records, query: ctx.query, params: ctx.params }, v.slice(1)) : v;

// ── marketing blocks ──────────────────────────────────────────────────────────

export function HeroBlock({ block, ctx }: BlockProps) {
  const heading = interpolate(block.heading, { page: ctx.records });
  const sub = interpolate(block.subheading, { page: ctx.records });
  const href = block.cta ? pathFor(block.cta.page, {}, block.cta.query) : undefined;
  return (
    <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary-soft via-background to-muted">
      {block.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={block.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-multiply dark:opacity-15" />
      )}
      <div className="relative px-6 py-14 sm:px-12 sm:py-20">
        <h1 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">{heading}</h1>
        {sub && <p className="mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">{sub}</p>}
        {href && (
          <Button asChild size="lg" className="mt-8">
            <Link href={href}>
              {block.cta.label} <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}

export function BannerBlock({ block, ctx }: BlockProps) {
  const href = block.link ? linkFor({ page: block.link.page }, null, { params: ctx.params }) : undefined;
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm', TONE_CLASS[(block.tone ?? 'info') as keyof typeof TONE_CLASS])}>
      <span className="flex items-center gap-2">
        <Info className="h-4 w-4 shrink-0" />
        {interpolate(block.text, { page: ctx.records })}
      </span>
      {href && (
        <Button asChild size="sm" variant="outline">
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

export function CategoryTilesBlock({ block, ctx }: BlockProps) {
  const q = useQuery({ queryKey: ['public', block.entity, 'tiles', block.sort], queryFn: () => api.publicList(block.entity, { sort: block.sort, limit: block.limit ?? 12 }) });
  return (
    <section className="grid gap-4">
      {block.title && <h2 className="text-xl font-semibold tracking-tight">{block.title}</h2>}
      <QueryState query={q}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(q.data?.data ?? []).map((row: any) => (
            <Link
              key={row.id}
              href={linkFor(block.link, row, { params: ctx.params }) ?? '#'}
              className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-muted"
            >
              <ImageBox src={block.imageField ? row[block.imageField] : undefined} alt={row[block.titleField]} label={row[block.titleField]} className="h-full w-full transition-transform duration-300 group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 text-sm font-semibold text-white">{row[block.titleField]}</span>
            </Link>
          ))}
        </div>
      </QueryState>
    </section>
  );
}

function ProductCard({ row, card, href }: { row: any; card: any; href?: string }) {
  const badge = card.badge && row[card.badge.field] ? card.badge.text : undefined;
  return (
    <Link href={href ?? '#'} className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-md">
      <div className="relative aspect-square overflow-hidden bg-muted">
        <ImageBox src={card.image ? row[card.image] : undefined} alt={row[card.title]} label={row[card.title]} className="h-full w-full transition-transform duration-300 group-hover:scale-105" />
        {badge && <ToneBadge tone="primary" className="absolute left-2 top-2 bg-background/90">{badge}</ToneBadge>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="line-clamp-2 text-sm font-medium leading-snug">{row[card.title]}</p>
        {card.rating && Number(row[card.rating.count]) > 0 && <Stars value={Number(row[card.rating.avg])} scale={card.rating.scale} count={Number(row[card.rating.count])} size={12} />}
        <p className="mt-auto pt-1 text-sm font-semibold tabular-nums">
          {row[card.price] != null ? formatMoney(row[card.price]) : <span className="text-muted-foreground">Unavailable</span>}
          {card.compareAt && row[card.compareAt] ? <span className="ml-2 text-xs font-normal text-muted-foreground line-through">{formatMoney(row[card.compareAt])}</span> : null}
        </p>
      </div>
    </Link>
  );
}

function FacetSelect({ entityName, label, value, onChange }: { entityName: string; label: string; value: string; onChange: (v: string) => void }) {
  const q = useQuery({ queryKey: ['public', entityName, 'facet'], queryFn: () => api.publicList(entityName, { limit: 100 }) });
  const e = entityOf(entityName);
  return (
    <Select value={value || '__all__'} onValueChange={(v) => onChange(v === '__all__' ? '' : v)}>
      <SelectTrigger className="h-9 w-44">
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">All {label.toLowerCase()}</SelectItem>
        {(q.data?.data ?? []).map((r: any) => (
          <SelectItem key={r.id} value={r.id}>
            {e.labelFields.map((f) => r[f]).join(' ') || r.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ProductGridBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const [q, setQ] = React.useState(ctx.query.q ?? '');
  const [dq, setDq] = React.useState(q);
  const [facets, setFacets] = React.useState<Record<string, string>>({});
  const [sort, setSort] = React.useState<string | undefined>(block.sort);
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
  return (
    <section className="grid gap-4">
      {(block.title || showToolbar) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {block.title && <h2 className="text-xl font-semibold tracking-tight">{interpolate(block.title, { page: ctx.records })}</h2>}
            {showToolbar && <p className="text-sm text-muted-foreground">{query.isLoading ? 'Loading…' : `${total} product${total === 1 ? '' : 's'}`}</p>}
          </div>
          {showToolbar && (
            <div className="flex flex-wrap items-center gap-2">
              {block.search && <Input value={q} onChange={(ev) => (setQ(ev.target.value), setPage(1))} placeholder="Search products…" className="h-9 w-56" />}
              {(block.facets ?? []).map((name: string) => {
                const f = e.fields[name];
                if (!f || f.type !== 'relation') return null;
                return (
                  <FacetSelect
                    key={name}
                    entityName={f.target!}
                    label={f.label}
                    value={facets[f.fk!] ?? ''}
                    onChange={(v) => (setFacets((s) => ({ ...s, [f.fk!]: v })), setPage(1))}
                  />
                );
              })}
              {block.sortOptions?.length ? (
                <Select value={sort ?? '__default__'} onValueChange={(v) => (setSort(v === '__default__' ? undefined : v), setPage(1))}>
                  <SelectTrigger className="h-9 w-48">
                    <SelectValue placeholder="Sort" />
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
          )}
        </div>
      )}
      <QueryState query={query}>
        {rows.length === 0 ? (
          <EmptyNote>No products match.</EmptyNote>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {rows.map((row: any) => (
              <ProductCard key={row.id} row={row} card={block.card} href={linkFor(block.link, row, { params: ctx.params })} />
            ))}
          </div>
        )}
      </QueryState>
      {!block.limit && pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronLeft className="mr-1 h-4 w-4" /> Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      )}
    </section>
  );
}

function QtyStepper({ value, onChange, max }: { value: number; onChange: (n: number) => void; max: number }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border">
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9" disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="Decrease">
        <Minus className="h-4 w-4" />
      </Button>
      <span className="w-8 text-center text-sm tabular-nums">{value}</span>
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Increase">
        <Plus className="h-4 w-4" />
      </Button>
    </div>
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
  if (!row) return null;
  const selected = variants.find((x) => x.id === selectedId);
  const stock = Number(selected?.[v.stock] ?? 0);
  const band = selected && variantEntity ? bandLabel(variantEntity.name, v.stock, stock) : undefined;
  const maxQty = Math.max(1, Math.min(v.maxQty ?? 10, stock));
  const image = (v.image && selected?.[v.image]) || (block.image && row[block.image]);
  const optionNames: string[] = (v.options ?? []).filter((o: string) => variants.some((x) => x[o]));
  const categoryHref = block.category ? linkFor(block.category.link, row[block.category.field], { params: ctx.params }) : undefined;
  return (
    <section className="grid gap-8 md:grid-cols-2">
      <div className="overflow-hidden rounded-2xl border border-border bg-muted">
        <ImageBox src={image} alt={row[titleField]} label={row[titleField]} className="aspect-square w-full" />
      </div>
      <div className="flex flex-col gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {block.brand && row[block.brand] && <span>{relatedLabel(productEntity, block.brand, row[block.brand])}</span>}
            {block.category && row[block.category.field] && (
              <>
                <span>·</span>
                {categoryHref ? (
                  <Link href={categoryHref} className="hover:underline">
                    {relatedLabel(productEntity, block.category.field, row[block.category.field])}
                  </Link>
                ) : (
                  <span>{relatedLabel(productEntity, block.category.field, row[block.category.field])}</span>
                )}
              </>
            )}
          </div>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{row[titleField]}</h1>
          {block.rating && Number(row[block.rating.count]) > 0 && (
            <div className="mt-2">
              <Stars value={Number(row[block.rating.avg])} scale={block.rating.scale} count={Number(row[block.rating.count])} />
            </div>
          )}
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {selected ? formatMoney(selected[v.price]) : '—'}
          {v.compareAt && selected?.[v.compareAt] ? <span className="ml-3 text-lg font-normal text-muted-foreground line-through">{formatMoney(selected[v.compareAt])}</span> : null}
        </p>
        {variants.length > 1 && (
          <div className="grid gap-2">
            <Label>{optionNames.length === 1 ? fieldLabel(variantEntity?.fields[optionNames[0]], optionNames[0]) : 'Choose an option'}</Label>
            <div className="flex flex-wrap gap-2">
              {variants.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => (setSelectedId(x.id), setQty(1))}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-sm transition-colors',
                    x.id === selectedId ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:border-primary/50',
                    Number(x[v.stock]) <= 0 && 'text-muted-foreground line-through',
                  )}
                >
                  {x[v.label]}
                </button>
              ))}
            </div>
          </div>
        )}
        {band && <ToneBadge tone={band.tone} className="w-fit">{band.text}</ToneBadge>}
        <div className="flex flex-wrap items-center gap-3">
          <QtyStepper value={qty} onChange={setQty} max={maxQty} />
          <Button
            size="lg"
            disabled={!selected || stock <= 0}
            onClick={() => {
              add(selected.id, qty);
              toast.success(`Added ${qty} × ${row[titleField]} to your cart`, { action: { label: 'View cart', onClick: () => router.push(pathFor(block.cart)) } });
            }}
          >
            <ShoppingBag className="mr-2 h-4 w-4" />
            {stock <= 0 ? 'Out of stock' : 'Add to cart'}
          </Button>
        </div>
        {block.description && row[block.description] && <p className="leading-relaxed text-muted-foreground">{row[block.description]}</p>}
        {block.highlights && row[block.highlights] && (
          <ul className="grid gap-1.5 text-sm">
            {String(row[block.highlights])
              .split('\n')
              .filter(Boolean)
              .map((h) => (
                <li key={h} className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-success" /> {h}
                </li>
              ))}
          </ul>
        )}
      </div>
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
  const params = { [via?.fk ?? `${block.via}Id`]: product?.id, sort: block.date ? `${block.date}:desc` : undefined, limit: 20 };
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
  const rows = q.data?.data ?? [];
  return (
    <Panel
      title={block.title ?? 'Reviews'}
      actions={
        proc ? (
          roles.length === 0 ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(pathname)}`}>
                <PenLine className="mr-1.5 h-4 w-4" /> Sign in to review
              </Link>
            </Button>
          ) : canWrite ? (
            <Button size="sm" variant="outline" disabled={!status?.enabled} title={status?.reason} onClick={() => runner.run(fromProcedure(proc), product)}>
              <PenLine className="mr-1.5 h-4 w-4" /> {proc.label}
            </Button>
          ) : null
        ) : undefined
      }
    >
      {block.summary && Number(product[block.summary.count]) > 0 && (
        <div className="mb-4 flex items-center gap-3">
          <span className="text-3xl font-semibold">{(Number(product[block.summary.avg]) / block.summary.scale).toFixed(1)}</span>
          <Stars value={Number(product[block.summary.avg])} scale={block.summary.scale} count={Number(product[block.summary.count])} size={18} />
        </div>
      )}
      {canWrite && status && !status.enabled && <p className="mb-3 text-xs text-muted-foreground">{status.reason}</p>}
      <QueryState query={q}>
        {rows.length === 0 ? (
          <EmptyNote>No reviews yet.</EmptyNote>
        ) : (
          <ul className="grid gap-4">
            {rows.map((r: any) => (
              <li key={r.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={Number(r[block.rating])} />
                  {block.heading && <span className="font-medium">{r[block.heading]}</span>}
                </div>
                {block.body && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{r[block.body]}</p>}
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {block.author && <span>{r[block.author]}</span>}
                  {block.date && <span>· {formatDate(r[block.date])}</span>}
                  {block.verified && r[block.verified] && (
                    <span className="inline-flex items-center gap-1 text-success">
                      · <BadgeCheck className="h-3.5 w-3.5" /> Verified purchase
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {runner.element}
    </Panel>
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

export function CartBlock({ block }: BlockProps) {
  const vs = block.variant;
  const { lines, query, byId } = useCartRows(vs.entity);
  const setQty = useCart((s) => s.set);
  const remove = useCart((s) => s.remove);
  const roles = useRoles();
  const flow = SPEC.flows[block.checkout];
  const checkoutHref = flow ? flow.path : pathFor(block.checkout);
  const signedIn = roles.length > 0;
  const canCheckout = flow ? hasAny(roles, flow.roles) : true;
  const available = lines.filter((l) => byId.has(l.variantId));
  const subtotal = available.reduce((s, l) => s + Number(byId.get(l.variantId)?.[vs.price] ?? 0) * l.qty, 0);
  if (lines.length === 0) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-4 py-16 text-center">
        <ShoppingBag className="h-10 w-10 text-muted-foreground" />
        <h2 className="text-xl font-semibold">Your cart is empty</h2>
        {block.continue && (
          <Button asChild>
            <Link href={pathFor(block.continue)}>Start shopping</Link>
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Panel title="Your cart" description={`${lines.reduce((n, l) => n + l.qty, 0)} item(s)`}>
        <QueryState query={{ ...query, isLoading: query.isLoading && lines.length > 0 }}>
          <ul className="divide-y divide-border">
            {lines.map((l) => {
              const v = byId.get(l.variantId);
              if (!v) {
                return (
                  <li key={l.variantId} className="flex items-center justify-between gap-3 py-3 text-sm text-muted-foreground">
                    <span>An item in your cart is no longer available.</span>
                    <Button variant="ghost" size="sm" onClick={() => remove(l.variantId)}>
                      Remove
                    </Button>
                  </li>
                );
              }
              const product = v[vs.product.field] ?? {};
              const stock = Number(v[vs.stock] ?? 0);
              const href = vs.product.link ? linkFor(vs.product.link, product) : undefined;
              return (
                <li key={l.variantId} className="flex gap-4 py-4">
                  <ImageBox src={(vs.image && v[vs.image]) || (vs.product.image && product[vs.product.image])} alt={product[vs.product.title] ?? ''} label={product[vs.product.title]} className="h-20 w-20 shrink-0 rounded-lg" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {href ? (
                      <Link href={href} className="truncate font-medium hover:underline">
                        {product[vs.product.title]}
                      </Link>
                    ) : (
                      <span className="truncate font-medium">{product[vs.product.title]}</span>
                    )}
                    <span className="text-sm text-muted-foreground">{v[vs.label]}</span>
                    {stock < l.qty && <span className="text-xs text-danger">Only {stock} left — reduce the quantity</span>}
                    <div className="mt-auto flex items-center gap-3">
                      <QtyStepper value={l.qty} onChange={(n) => setQty(l.variantId, n)} max={Math.max(1, Math.min(10, stock))} />
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => remove(l.variantId)} aria-label="Remove">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">{formatMoney(Number(v[vs.price]) * l.qty)}</span>
                </li>
              );
            })}
          </ul>
        </QueryState>
      </Panel>
      <Panel title="Summary">
        <div className="grid gap-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-semibold tabular-nums">{formatMoney(subtotal)}</span>
          </div>
          <p className="text-xs text-muted-foreground">Shipping, discounts and tax are calculated at checkout.</p>
          {signedIn && !canCheckout ? (
            <p className="text-xs text-muted-foreground">Checkout is for customer accounts.</p>
          ) : (
            <Button asChild size="lg" disabled={available.length === 0}>
              <Link href={signedIn ? checkoutHref : `${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(checkoutHref)}`}>
                {signedIn ? 'Checkout' : 'Sign in to check out'} <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          )}
          {block.continue && (
            <Button asChild variant="ghost">
              <Link href={pathFor(block.continue)}>Continue shopping</Link>
            </Button>
          )}
        </div>
      </Panel>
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
        setProblem(res.message ?? 'Your card was declined.');
        setCard((c) => ({ ...c, cvc: '' }));
      } else {
        toast.success('Payment approved');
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
        <div className="rounded-lg border border-info/30 bg-info-soft px-3 py-2 text-xs text-info">
          Test mode — use <b>4242 4242 4242 4242</b> (approved) or <b>4000 0000 0000 0002</b> (declined), any future expiry and any CVC.
        </div>
      )}
      <CardInput value={card} onChange={setCard} />
      {problem && <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Pay {amountCents !== undefined ? formatMoney(amountCents) : ''}
        </Button>
        {onSkip && (
          <Button type="button" variant="ghost" onClick={onSkip}>
            {skipLabel ?? 'Pay later'}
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
    <Panel title={block.title ?? 'Pay by card'}>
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

// ── sign in / register ────────────────────────────────────────────────────────

function nextOr(ctx: PageCtx, roles: string[]): string {
  const next = ctx.query.next;
  if (next && next.startsWith('/') && !next.startsWith('//')) return next;
  return landingFor(roles);
}

export function AuthFormBlock({ block, ctx }: BlockProps) {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const [values, setValues] = React.useState<Record<string, any>>({});
  const [problem, setProblem] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const isRegister = block.mode === 'register';
  const reg = SPEC.registration;
  const signIn = async (email: string, password: string) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const res = await authService.login({ email, password });
      login(res.user);
      router.replace(nextOr(ctx, res.user.roles));
    } catch (err) {
      setProblem(errorMessage(err, 'Invalid email or password'));
    } finally {
      setBusy(false);
    }
  };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!isRegister) return signIn(values.email ?? '', values.password ?? '');
    setBusy(true);
    setProblem(undefined);
    try {
      const res = await api.register(values);
      const user = transformUser(res.user);
      login(user);
      toast.success(`Welcome, ${user.firstName}!`);
      router.replace(nextOr(ctx, user.roles));
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const regControls: Control[] = (reg?.fields ?? []).map((f) => ({ name: f.name, label: f.label, type: f.type === 'boolean' ? 'boolean' : 'string', required: f.required, max: f.max }));
  const otherHref = isRegister ? pathFor(SPEC.auth.signInPage) : SPEC.auth.registerPage ? pathFor(SPEC.auth.registerPage) : undefined;
  const nextQ = ctx.query.next ? `?next=${encodeURIComponent(ctx.query.next)}` : '';
  return (
    <div className="mx-auto grid w-full max-w-md gap-6 py-8">
      <div className="text-center">
        <h1 className="text-2xl font-bold tracking-tight">{isRegister ? 'Create your account' : `Sign in to ${SPEC.brand.name}`}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{isRegister ? 'It takes less than a minute.' : 'Welcome back.'}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4 rounded-xl border border-border bg-card p-6 shadow-sm">
        {isRegister && (
          <div className="grid gap-4 sm:grid-cols-2">
            {regControls.map((c) => (
              <div key={c.name} className={c.type === 'boolean' ? 'sm:col-span-2' : undefined}>
                <FieldInput c={c} value={values[c.name]} onChange={(v) => setValues((s) => ({ ...s, [c.name]: v }))} />
              </div>
            ))}
          </div>
        )}
        <FieldInput c={{ name: 'email', label: 'Email', type: 'string', required: true }} value={values.email} onChange={(v) => setValues((s) => ({ ...s, email: v }))} />
        <div className="grid gap-1.5">
          <Label htmlFor="f-password">
            Password<span className="text-danger"> *</span>
          </Label>
          <Input id="f-password" type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} value={values.password ?? ''} onChange={(ev) => setValues((s) => ({ ...s, password: ev.target.value }))} />
          {isRegister && reg && <p className="text-xs text-muted-foreground">At least {reg.minPassword} characters.</p>}
        </div>
        {problem && <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">{problem}</p>}
        <Button type="submit" size="lg" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isRegister ? 'Create account' : 'Sign in'}
        </Button>
        {otherHref && (
          <p className="text-center text-sm text-muted-foreground">
            {isRegister ? 'Already have an account? ' : 'New here? '}
            <Link href={`${otherHref}${nextQ}`} className="font-medium text-primary hover:underline">
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        )}
      </form>
      {!isRegister && SPEC.auth.demoAccounts.length > 0 && (
        <div className="grid gap-2 rounded-xl border border-dashed border-border p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Demo accounts</p>
          <div className="flex flex-wrap gap-2">
            {SPEC.auth.demoAccounts.map((a) => (
              <Button key={a.email} type="button" size="sm" variant="outline" disabled={busy} onClick={() => signIn(a.email, a.password)}>
                {a.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export { Spinner };
