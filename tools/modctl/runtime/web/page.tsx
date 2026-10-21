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
import {
  AuthFormBlock,
  BannerBlock,
  CartBlock,
  CategoryTilesBlock,
  HeroBlock,
  PaymentBlock,
  ProductDetailBlock,
  ProductGridBlock,
  ReviewsBlock,
  RichTextBlock,
} from './blocks-shop';
import { CheckoutFlow } from './checkout';
import { interpolate } from './format';
import { Gate } from './layouts';
import { hasAny, SPEC } from './spec';
import type { LoadSpec, PageCtx, PageSpec } from './types';
import { Spinner, useRoles } from './ui';

const BLOCKS: Record<string, React.ComponentType<BlockProps>> = {
  hero: HeroBlock,
  banner: BannerBlock,
  richText: RichTextBlock,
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
const HEADLESS = new Set(['hero', 'productDetail', 'authForm', 'cart']);

function resolveRef(v: string, params: Record<string, string>, query: Record<string, string>): string | undefined {
  if (v.startsWith('$param.')) return params[v.slice(7)];
  if (v.startsWith('$params.')) return params[v.slice(8)];
  if (v.startsWith('$query.')) return query[v.slice(7)];
  return v;
}

async function loadOne(l: LoadSpec, params: Record<string, string>, query: Record<string, string>) {
  if (l.principal) return api.me(kebab(l.principal));
  const [[field, src]] = Object.entries(l.by ?? {});
  const value = resolveRef(src, params, query);
  if (!value) throw Object.assign(new Error('Not found'), { status: 404 });
  if (l.source === 'public') return api.publicDetail(l.entity!, value);
  if (field === 'id') return api.detail(l.entity!, value);
  const page = await api.list(l.entity!, { [field]: value, limit: 1 });
  if (!page.data[0]) throw Object.assign(new Error('Not found'), { status: 404 });
  return api.detail(l.entity!, page.data[0].id);
}

function Problem({ error }: { error: unknown }) {
  const status = errorStatus(error);
  const Icon = status === 403 ? Lock : SearchX;
  return (
    <div className="mx-auto grid max-w-md place-items-center gap-3 py-20 text-center">
      <Icon className="h-10 w-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">{status === 403 ? 'No access' : status === 404 ? 'Not found' : 'Something went wrong'}</h1>
      <p className="text-sm text-muted-foreground">{status === 404 ? "We couldn't find what you were looking for." : errorMessage(error)}</p>
      <Button asChild variant="outline">
        <Link href="/">Go home</Link>
      </Button>
    </div>
  );
}

function PageBody({ page, params }: { page: PageSpec; params: Record<string, string> }) {
  const search = useSearchParams();
  const query = React.useMemo(() => Object.fromEntries(search.entries()), [search]);
  const roles = useRoles();
  const surface = SPEC.surfaces[page.surface];
  const audience: PageCtx['audience'] = surface?.layout === 'console' ? 'staff' : 'customer';
  const loads = Object.entries(page.load ?? {});
  const results = useQueries({
    queries: loads.map(([alias, l]) => ({
      queryKey: ['load', page.id, alias, params],
      queryFn: () => loadOne(l, params, query),
      retry: false,
    })),
  });
  const records: Record<string, any> = {};
  loads.forEach(([alias], i) => (records[alias] = results[i]?.data));
  const loading = results.some((r) => r.isLoading);
  const failed = results.find((r) => r.error)?.error;
  const ctx: PageCtx = { pageId: page.id, surface: page.surface, params, query, records, roles, audience };
  const title = interpolate(page.title, { page: records, params, query });
  React.useEffect(() => {
    if (title) document.title = `${title} · ${SPEC.brand.name}`;
  }, [title]);
  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (failed) return <Problem error={failed} />;
  const blocks = page.blocks.filter((b) => hasAny(roles, b.roles));
  const showTitle = surface?.layout !== 'storefront' || !(page.path === '/' || HEADLESS.has(blocks[0]?.type));
  return (
    <div className={cn(surface?.layout === 'console' && 'px-4 py-6 sm:px-6 lg:px-8')}>
      {showTitle && title && <h1 className="mb-6 text-2xl font-bold tracking-tight">{title}</h1>}
      <div className="grid grid-cols-12 gap-6">
        {blocks.map((b, i) => {
          const C = BLOCKS[b.type];
          if (!C) return null;
          return (
            <div key={i} className={cn('col-span-12 min-w-0', SPAN[b.span ?? 12])}>
              <C block={b} ctx={ctx} />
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
  const surface = SPEC.surfaces[page.surface];
  // Pages on a public surface may still require a role (e.g. an order confirmation).
  if (page.roles?.length && surface?.access === 'public') {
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
    if (flow) document.title = `${flow.title} · ${SPEC.brand.name}`;
  }, [flow]);
  if (!flow) return <Problem error={{ status: 404 }} />;
  return (
    <Gate roles={flow.roles}>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">{flow.title}</h1>
      <CheckoutFlow flow={flow} />
    </Gate>
  );
}
