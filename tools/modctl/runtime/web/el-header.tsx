'use client';

/**
 * Kit element `pageHeader`: a page's heading — a way back, an eyebrow, the title, a lead line and actions — so a page
 * says what it is about and the app's design (`design.elements.pageHeader`, the ds-* hooks) says how it looks.
 */
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeftIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { house } from './spec';
import { t } from './text';
import { part, type ElBase, type IconComp } from './el-kit';

interface HeaderAction {
  label: string;
  to: string;
  icon?: IconComp;
  variant?: string;
}

/** An action's look: the one it names, else the first is the primary one and the rest are outlined. */
const look = (a: HeaderAction, i: number) => (a.variant === 'outline' || a.variant === 'ghost' ? a.variant : a.variant === 'primary' || i === 0 ? 'primary' : 'outline');

const ACTION: Record<string, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  outline: 'border border-border bg-card text-foreground hover:border-foreground',
  ghost: 'text-foreground hover:bg-muted',
};

/** Words between *asterisks* in a title are emphasised (an app styles them with the `emphasis` part). */
function emphasised(title: string, parts: Record<string, string> | undefined): React.ReactNode {
  if (!title.includes('*')) return title;
  return title.split(/(\*[^*]+\*)/).map((seg, i) =>
    seg.length > 2 && seg.startsWith('*') && seg.endsWith('*') ? (
      <em key={i} {...part('pageHeader', 'emphasis', parts)}>
        {seg.slice(1, -1)}
      </em>
    ) : (
      seg
    ),
  );
}

const TITLE: Record<string, string> = {
  sm: 'text-2xl',
  md: 'text-3xl sm:text-4xl',
  lg: 'text-4xl sm:text-5xl',
};

export function ElPageHeader({
  title,
  eyebrow,
  lead,
  icon: Icon,
  back,
  actions,
  size = 'md',
  variant = 'standard',
  studio,
  parts,
  className,
  children,
}: ElBase & {
  title: string;
  eyebrow?: string;
  lead?: string;
  icon?: IconComp;
  back?: { to: string; label: string };
  actions?: HeaderAction[];
  size?: string;
  children?: React.ReactNode;
}) {
  const centered = variant === 'centered';
  const split = variant === 'split';
  // how this app draws a page's way back (design.house.back): a link over the title (the kit's own), a crumb trail,
  // a round button beside the title, or a bordered chip
  const how = house().back ?? 'link';
  const leadLine = (cls: string) => (lead ? <p {...part('pageHeader', 'lead', parts, cn('text-pretty text-base text-muted-foreground', cls))}>{lead}</p> : null);
  const aside =
    actions?.length || children ? (
      <div {...part('pageHeader', 'actions', parts, cn('flex flex-wrap items-center gap-2', centered && 'justify-center'))}>
        {actions?.map((a, i) => (
          <Link
            key={`${a.label}-${i}`}
            href={a.to}
            data-slot="button"
            {...part(
              'pageHeader',
              'action',
              parts,
              cn(
                'ds-shape inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ACTION[look(a, i)],
              ),
              look(a, i),
            )}
          >
            {a.icon ? <a.icon aria-hidden className="size-4" /> : null}
            {a.label}
          </Link>
        ))}
        {children}
      </div>
    ) : null;
  return (
    <header
      {...part(
        'pageHeader',
        'root',
        parts,
        cn('grid gap-4 pb-8', variant === 'banner' && 'mb-8 rounded-2xl bg-muted/60 px-6 py-8 sm:px-8', centered && 'justify-items-center text-center', className),
      )}
      data-studio={studio}
    >
      {back && how === 'crumb' ? (
        // the way back as where this page sits: the page above, then this one
        <nav aria-label={t('el.frame.breadcrumbs')} data-house="crumb" {...part('pageHeader', 'back', parts, cn('flex w-fit max-w-full flex-wrap items-center gap-1.5 text-sm text-muted-foreground', centered && 'justify-center'))}>
          <Link href={back.to} className="rounded-sm font-medium underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {back.label}
          </Link>
          <span aria-hidden>/</span>
          <span aria-current="page" className="truncate text-foreground">{title}</span>
        </nav>
      ) : back && how !== 'button' ? (
        <Link
          href={back.to}
          data-house={how}
          {...part(
            'pageHeader',
            'back',
            parts,
            cn(
              'inline-flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              how === 'chip' ? 'ds-shape rounded-full border border-border px-3 py-1.5 hover:bg-muted' : 'rounded-sm',
            ),
          )}
        >
          <ArrowLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
          {back.label}
        </Link>
      ) : null}
      <div {...part('pageHeader', 'row', parts, cn('flex flex-wrap gap-x-6 gap-y-4', centered ? 'flex-col items-center' : 'items-end justify-between'))}>
        <div className={cn('flex min-w-0 items-start gap-4', centered && 'flex-col items-center')}>
          {back && how === 'button' ? (
            // the way back as a round button beside the title, named for where it goes
            <Link
              href={back.to}
              aria-label={back.label}
              title={back.label}
              data-house="button"
              {...part('pageHeader', 'back', parts, 'ds-shape mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
            >
              <ArrowLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
            </Link>
          ) : null}
          {Icon ? (
            <span {...part('pageHeader', 'icon', parts, 'flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary')}>
              <Icon aria-hidden className="size-6" />
            </span>
          ) : null}
          <div className="grid min-w-0 gap-2">
            {eyebrow ? <p {...part('pageHeader', 'eyebrow', parts, 'ds-eyebrow text-xs font-semibold uppercase tracking-[0.16em] text-primary')}>{eyebrow}</p> : null}
            <h1 {...part('pageHeader', 'title', parts, cn('ds-display text-balance font-semibold tracking-tight text-foreground', TITLE[size] ?? TITLE.md))}>{emphasised(title, parts)}</h1>
            {split ? null : leadLine(cn('max-w-2xl', centered && 'mx-auto'))}
          </div>
        </div>
        {split ? leadLine('max-w-md') : null}
        {aside}
      </div>
    </header>
  );
}
