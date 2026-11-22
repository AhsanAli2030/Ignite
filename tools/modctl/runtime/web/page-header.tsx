'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { pathFor, SPEC } from './spec';
import type { ActionLink, PageHeaderSpec, PageSpec } from './types';
import { Icon } from './ui';
import { t } from './text';

/** A page id as words: "job-detail" → "Job detail". */
const plainName = (id: string) => id.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** Home → parent list page → this page, derived from the surface's page paths (no manifest wiring). */
export function crumbsFor(page: PageSpec, title: string): { label: string; href?: string }[] {
  const surface = SPEC.surfaces[page.surface];
  const home = surface ? SPEC.pages[surface.home] : undefined;
  const out: { label: string; href?: string }[] = [];
  if (home && home.id !== page.id) out.push({ label: home.title.includes('{') ? t('breadcrumb.home') : home.title, href: pathFor(home.id) });
  const parent = Object.values(SPEC.pages)
    .filter((p) => p.surface === page.surface && p.id !== page.id && p.id !== home?.id && !p.path.includes('[') && page.path.startsWith(`${p.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  // a parent whose title is filled from its record ("{$page.job.reference}") has no record here: its plain name instead
  if (parent) out.push({ label: parent.title.includes('{') ? plainName(parent.id) : parent.title, href: pathFor(parent.id) });
  out.push({ label: title });
  return out;
}

/** `studio` is the header's address in the manifest (`pages/<id>/header`): action `i` is marked `<studio>/actions/<i>`. */
export function HeaderActions({ actions, studio, className }: { actions?: ActionLink[]; studio?: string; className?: string }) {
  if (!actions?.length) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {actions.map((a, i) => (
        <Button key={a.label} asChild data-studio={studio && `${studio}/actions/${i}`} size="sm" variant={a.variant === 'outline' ? 'outline' : a.variant === 'ghost' ? 'ghost' : i === 0 ? 'default' : 'outline'} className="gap-1.5">
          <Link href={pathFor(a.page, {}, a.query)}>
            {a.icon && <Icon name={a.icon} />}
            {a.label}
          </Link>
        </Button>
      ))}
    </div>
  );
}

/** Page heading: breadcrumbs, eyebrow, icon chip, title, subtitle and actions — all from the manifest. */
export function PageHeader({ title, subtitle, header, page, className }: { title: string; subtitle?: string; header?: PageHeaderSpec; page?: PageSpec; className?: string }) {
  const crumbs = header?.breadcrumbs && page ? crumbsFor(page, title) : [];
  return (
    <div className={cn('mb-7 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {crumbs.length > 1 && (
          <nav aria-label={t('breadcrumb.label')} className="mb-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {crumbs.map((c, i) => (
              <React.Fragment key={`${c.label}-${i}`}>
                {i > 0 && <ChevronRight className="h-3 w-3 opacity-60" aria-hidden />}
                {c.href ? (
                  <Link href={c.href} className="rounded hover:text-foreground">
                    {c.label}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground" aria-current="page">
                    {c.label}
                  </span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-3.5">
          {header?.icon && (
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary sm:flex">
              <Icon name={header.icon} className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            {header?.eyebrow && <p className="ds-eyebrow mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{header.eyebrow}</p>}
            <h1 className="ds-display ds-page truncate text-2xl font-semibold tracking-tight text-foreground sm:text-[28px] sm:leading-9">{title}</h1>
            {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
      </div>
      <HeaderActions actions={header?.actions} studio={page && `pages/${page.id}/header`} />
    </div>
  );
}
