'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQueries } from '@tanstack/react-query';
import { Lock, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { api, errorMessage, errorStatus } from './api';
import {
  CardsBlock,
  ChartBlock,
  CrudBlock,
  DiagramBlock,
  ErdBlock,
  FormBlock,
  KpiBlock,
  NotificationsBlock,
  ProcedureFormBlock,
  QueueBlock,
  RecordBlock,
  RelatedBlock,
  StaffUsersBlock,
  StatsBlock,
  TableBlock,
  TimelineBlock,
  WorkflowActionsBlock,
  type BlockProps,
} from './blocks-data';
import { AuthFormBlock, AuthLayout } from './auth';
import { ProgressBlock, WelcomeBlock } from './blocks-account';
import { BrandStripBlock, CtaBlock, FeaturesBlock, HeroBlock, PromoBlock, TestimonialsBlock } from './blocks-marketing';
import { BannerBlock, CartBlock, CategoryTilesBlock, PaymentBlock, ProductDetailBlock, ProductGridBlock, ReviewsBlock, RichTextBlock } from './blocks-shop';
import { CheckoutFlow } from './checkout';
import { interpolate } from './format';
import { Gate, SurfaceLayout } from './layouts';
import { PageHeader } from './page-header';
import { hasAny, publicHome, SPEC } from './spec';
import type { BlockSpec, LoadSpec, PageCtx, PageSpec } from './types';
import { Spinner, useRoles } from './ui';
import { t } from './text';

const BLOCKS: Record<string, React.ComponentType<BlockProps>> = {
  hero: HeroBlock,
  banner: BannerBlock,
  richText: RichTextBlock,
  features: FeaturesBlock,
  promo: PromoBlock,
  testimonials: TestimonialsBlock,
  brandStrip: BrandStripBlock,
  cta: CtaBlock,
  progress: ProgressBlock,
  welcome: WelcomeBlock,
  categoryTiles: CategoryTilesBlock,
  productGrid: ProductGridBlock,
  productDetail: ProductDetailBlock,
  reviews: ReviewsBlock,
  cart: CartBlock,
  payment: PaymentBlock,
  authForm: AuthFormBlock,
  table: TableBlock,
  cards: CardsBlock,
  record: RecordBlock,
  related: RelatedBlock,
  form: FormBlock,
  crud: CrudBlock,
  kpi: KpiBlock,
  chart: ChartBlock,
  stats: StatsBlock,
  queue: QueueBlock,
  diagram: DiagramBlock,
  erd: ErdBlock,
  staffUsers: StaffUsersBlock,
  workflowActions: WorkflowActionsBlock,
  timeline: TimelineBlock,
  procedureForm: ProcedureFormBlock,
  notifications: NotificationsBlock,
};

// Literal class names so Tailwind's scanner sees every span.
const SPAN: Record<number, string> = {
  1: 'lg:col-span-1',
  2: 'lg:col-span-2',
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  9: 'lg:col-span-9',
  10: 'lg:col-span-10',
  11: 'lg:col-span-11',
  12: 'lg:col-span-12',
};

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
/** Blocks that bring their own heading: a page starting with one doesn't repeat the title. */
const HEADLESS = new Set(['hero', 'productDetail', 'authForm', 'welcome', 'cart']);
/** In a `full` layout an overlay hero spans the viewport; everything else sits in the page container. */
const fullBleed = (b: { type: string; variant?: string; imageUrl?: string }) => b.type === 'hero' && (b.variant ?? (b.imageUrl ? 'overlay' : 'centered')) === 'overlay';
const WIDTH: Record<string, string> = { default: 'max-w-7xl', wide: 'max-w-[1440px]', narrow: 'max-w-3xl', full: 'max-w-7xl', auth: 'max-w-7xl' };

/** A route param as written (the app router hands them over still %-encoded: "DL23%20VRE"); the API helpers encode it once. */
function param(v: string | undefined): string | undefined {
  if (v === undefined) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

function resolveRef(v: string, params: Record<string, string>, query: Record<string, string>): string | undefined {
  if (v.startsWith('$param.')) return param(params[v.slice(7)]);
  if (v.startsWith('$params.')) return param(params[v.slice(8)]);
  if (v.startsWith('$query.')) return query[v.slice(7)];
  return v;
}

/** The path a load reads from another load's record, when it does. */
function chained(l: LoadSpec): string | undefined {
  const src = Object.values(l.by ?? {})[0];
  return typeof src === 'string' && src.startsWith('$page.') ? src.slice('$page.'.length) : undefined;
}

async function loadOne(l: LoadSpec, params: Record<string, string>, query: Record<string, string>) {
  if (l.principal) {
    const me = await api.me(kebab(l.principal));
    // `detail: true` reads the principal like any record, with its relations and includes
    return l.detail && me?.id ? api.detail(l.principal, me.id) : me;
  }
  const [[field, src]] = Object.entries(l.by ?? {});
  const value = resolveRef(src, params, query);
  if (!value) throw Object.assign(new Error('Not found'), { status: 404 });
  if (l.source === 'public') return api.publicDetail(l.entity!, value);
  if (field === 'id') return api.detail(l.entity!, value);
  const page = await api.list(l.entity!, { [field]: value, limit: 1 });
  if (!page.data[0]) throw Object.assign(new Error('Not found'), { status: 404 });
  return api.detail(l.entity!, page.data[0].id);
}

/**
 * A page's `load` records (same query keys for kit pages and app views). Given the `viewer` (app views),
 * a `principal` load follows the session: it waits until the session is known, and is null for a
 * signed-out visitor instead of a failed request — so a page anyone can open may show "your" things.
 */
export function usePageLoads(page: PageSpec, params: Record<string, string>, query: Record<string, string>, viewer?: { user: { id: string } | null | undefined }) {
  const loads = Object.entries(page.load ?? {});
  const follows = (l: LoadSpec) => !!viewer && !!l.principal;
  // a load that reads another's record (`$page.booking.flight.id`) waits for it
  const first = loads.filter(([, l]) => !chained(l));
  const then = loads.filter(([, l]) => chained(l));
  // V1/V12: a record chosen in the address (`by: { id: "$query.task" }`, a split view's selection) is read when it is
  // there and is nothing (not a missing page) when it isn't; choosing another reads that one
  const chosen = (l: LoadSpec): string | null | undefined => {
    const src = Object.values(l.by ?? {})[0];
    return typeof src === 'string' && src.startsWith('$query.') ? (query[src.slice(7)] ?? null) : undefined;
  };
  const results = useQueries({
    queries: first.map(([alias, l]) => ({
      queryKey: follows(l) ? ['load', page.id, alias, params, viewer!.user?.id ?? null] : chosen(l) !== undefined ? ['load', page.id, alias, params, chosen(l)] : ['load', page.id, alias, params],
      queryFn: () => loadOne(l, params, query),
      enabled: (!follows(l) || !!viewer!.user) && chosen(l) !== null,
      retry: false,
      refetchInterval: l.live ? l.live * 1000 : undefined,
    })),
  });
  const records: Record<string, any> = {};
  first.forEach(([alias, l], i) => (records[alias] = (follows(l) && viewer!.user === null) || chosen(l) === null ? null : results[i]?.data));
  const followed = useQueries({
    queries: then.map(([alias, l]) => {
      const at = chained(l)!.split('.').reduce<any>((o, k) => o?.[k], records);
      // `$page.ticket.event` names the relation, which the record carries as its related row: read that row's id
      const value = at && typeof at === 'object' ? at.id : at;
      const field = Object.keys(l.by ?? {})[0];
      return {
        queryKey: ['load', page.id, alias, params, value ?? null],
        queryFn: () => loadOne({ ...l, by: { [field]: String(value) } }, params, query),
        enabled: value !== undefined && value !== null,
        retry: false,
        refetchInterval: l.live ? l.live * 1000 : undefined,
      };
    }),
  });
  then.forEach(([alias], i) => (records[alias] = followed[i]?.data));
  const sessionPending = loads.some(([, l]) => follows(l)) && viewer!.user === undefined;
  // a record chosen in the address loads where it is shown (the split view's pane), never holding up the whole page
  const all = [...results.filter((_, i) => chosen(first[i][1]) === undefined), ...followed];
  return { records, loading: sessionPending || all.some((r) => r.isLoading), failed: all.find((r) => r.error)?.error };
}

/** One kit block, as an app view embeds it. */
export function BlockView({ block, ctx }: { block: BlockSpec; ctx: PageCtx }) {
  const C = BLOCKS[block.type];
  return C ? <C block={block} ctx={ctx} /> : null;
}

export function Problem({ error }: { error: unknown }) {
  const status = errorStatus(error);
  const Icon = status === 403 ? Lock : SearchX;
  return (
    <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
      <span className="mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-muted text-muted-foreground ring-8 ring-muted/40">
        <Icon className="h-7 w-7" />
      </span>
      {status ? <p className="text-sm font-semibold text-primary">{status}</p> : null}
      <h1 className="ds-display text-2xl font-semibold tracking-tight">{status === 403 ? t('page.forbidden.title') : status === 404 ? t('page.notFound.title') : t('page.error.title')}</h1>
      <p className="text-sm text-muted-foreground">{status === 404 ? t('page.notFound.text') : errorMessage(error)}</p>
      <Button asChild className="mt-3 rounded-full">
        <Link href={publicHome()}>{t('page.goHome')}</Link>
      </Button>
    </div>
  );
}

/** The app's 404 (web/src/app/not-found.tsx): the not-found message in the public storefront's header and footer. */
export function NotFoundPage() {
  const surface = Object.keys(SPEC.surfaces).find((k) => SPEC.surfaces[k].access === 'public' && SPEC.surfaces[k].layout === 'storefront');
  const body = <Problem error={{ status: 404 }} />;
  return surface ? <SurfaceLayout surface={surface}>{body}</SurfaceLayout> : body;
}

function PageBody({ page, params }: { page: PageSpec; params: Record<string, string> }) {
  const search = useSearchParams();
  const query = React.useMemo(() => Object.fromEntries(search.entries()), [search]);
  const roles = useRoles();
  const surface = SPEC.surfaces[page.surface];
  const audience: PageCtx['audience'] = surface?.layout === 'console' ? 'staff' : 'customer';
  const { records, loading, failed } = usePageLoads(page, params, query);
  const ctx: PageCtx = { pageId: page.id, surface: page.surface, params, query, records, roles, audience };
  const title = interpolate(page.title, { page: records, params, query });
  React.useEffect(() => {
    if (title) document.title = t('page.documentTitle', { title });
  }, [title]);
  const layout = page.layout ?? 'default';
  // A block's mark is its place in the manifest's `content`, so it is taken before the role filter. The marks of its
  // columns, facets, tabs and fields start where those lists are written: the entry itself, or the named block it refers to.
  const shown = page.blocks.flatMap((b, at) => (hasAny(roles, b.roles) ? [{ b, mark: `pages/${page.id}/content/${at}` }] : []));
  const blocks = shown.map((s) => s.b);
  const render = (b: (typeof blocks)[number], i: number) => {
    const C = BLOCKS[b.type];
    return C ? <C key={i} block={b} ctx={{ ...ctx, lists: b.lists ?? shown[i].mark }} /> : null;
  };
  if (layout === 'auth') {
    // `contents`: the wrapper has no box, so the layout stays as it was
    const marked = (b: (typeof blocks)[number], i: number) => {
      const el = render(b, i);
      return el && (
        <div key={i} className="contents" data-studio={shown[i].mark}>
          {el}
        </div>
      );
    };
    return <AuthLayout page={page}>{loading ? <Spinner /> : failed ? <Problem error={failed} /> : blocks.map(marked)}</AuthLayout>;
  }
  const isConsole = surface?.layout === 'console';
  const storefront = surface?.layout === 'storefront';
  const frame = cn(storefront && `mx-auto w-full ${WIDTH[layout]} px-4 sm:px-6`, isConsole && cn('mx-auto w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8', layout === 'narrow' && 'max-w-3xl'));
  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (failed) return <Problem error={failed} />;
  // A page that opens with a block carrying its own heading (hero, welcome, …) shows no title above it.
  const showTitle = !page.header?.hidden && !HEADLESS.has(blocks[0]?.type) && !(storefront && (page.path === '/' || layout === 'full'));
  const subtitle = page.header?.subtitle ? interpolate(page.header.subtitle, { page: records, params, query }) : undefined;
  const header = showTitle && title ? <PageHeader title={title} subtitle={subtitle} header={page.header} page={page} /> : null;
  if (layout === 'full' && storefront) {
    // Edge-to-edge storefront: one section per block, generous vertical rhythm.
    return (
      <div className="pb-6">
        {blocks.map((b, i) => (
          <section key={i} data-studio={shown[i].mark} className={cn(fullBleed(b) ? '' : cn('mx-auto w-full max-w-7xl px-4 sm:px-6', i === 0 ? 'pt-8' : 'pt-[var(--ds-gap-sm,3.5rem)] sm:pt-[var(--ds-gap,5rem)]'))}>
            {render(b, i)}
          </section>
        ))}
      </div>
    );
  }
  return (
    <div className={cn(frame, storefront && 'py-8 lg:py-10')}>
      {header}
      <div className="grid grid-cols-12 gap-6">
        {blocks.map((b, i) => {
          const C = BLOCKS[b.type];
          if (!C) return null;
          return (
            <div key={i} data-studio={shown[i].mark} className={cn('col-span-12 min-w-0', SPAN[b.span ?? 12])}>
              <C block={b} ctx={{ ...ctx, lists: b.lists ?? shown[i].mark }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Renders one manifest page (blocks, loads, gates). */
export function PageRenderer({ id, params }: { id: string; params: Record<string, string> }) {
  const page = SPEC.pages[id];
  if (!page) return <Problem error={{ status: 404 }} />;
  // A page is only for its roles, in every area: a public page may still need one (an order confirmation), and in a
  // staff area the area lets in every staff role while a page may be for some of them (the owner's dashboard). Anyone
  // else goes to their own landing page. (A page open to all of its area's roles is covered by the area's own gate.)
  const area = SPEC.surfaces[page.surface]?.access;
  if (page.roles?.length && (area === 'public' || !area || area.some((r) => !page.roles!.includes(r)))) {
    return (
      <Gate roles={page.roles}>
        <PageBody page={page} params={params} />
      </Gate>
    );
  }
  return <PageBody page={page} params={params} />;
}

/** Renders a manifest flow (multi-step wizard bound to a capability). */
export function FlowRenderer({ id }: { id: string }) {
  const flow = SPEC.flows[id];
  React.useEffect(() => {
    if (flow) document.title = t('page.documentTitle', { title: flow.title });
  }, [flow]);
  if (!flow) return <Problem error={{ status: 404 }} />;
  return (
    <Gate roles={flow.roles}>
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        {!flow.header?.hidden && <PageHeader title={flow.title} subtitle={flow.header?.subtitle} header={flow.header} />}
        <CheckoutFlow flow={flow} />
      </div>
    </Gate>
  );
}
