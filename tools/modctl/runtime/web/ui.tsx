'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, Check, Loader2, Lock, Minus, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores';
import { errorMessage, errorStatus } from './api';
import { bandLabel, enumLabel, fieldLabel, formatDate, formatDateTime, formatMoney, ratingScale, recordLabel, stateLabel, TONE_CLASS } from './format';
import { SPEC } from './spec';
import type { EntitySpec, Tone } from './types';

const EMPTY: string[] = [];

/** The signed-in user's roles (stable empty array when signed out). */
export function useRoles(): string[] {
  return useAuthStore((s) => s.user?.roles) ?? EMPTY;
}

export function ToneBadge({ tone = 'neutral', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium', TONE_CLASS[tone], className)}>
      {children}
    </span>
  );
}

export function StateBadge({ workflow, state, audience = 'staff' }: { workflow?: string; state?: string | null; audience?: 'staff' | 'customer' }) {
  if (!state) return <span className="text-muted-foreground">—</span>;
  const l = stateLabel(workflow, state, audience);
  return <ToneBadge tone={l.tone}>{l.text}</ToneBadge>;
}

export function Stars({ value, scale = 1, size = 14, count }: { value: number; scale?: number; size?: number; count?: number }) {
  const rating = scale > 1 ? value / scale : value;
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${rating.toFixed(1)} out of 5`}>
      <span className="inline-flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            style={{ width: size, height: size }}
            className={cn(rating >= i - 0.25 ? 'fill-amber-400 text-amber-400' : rating >= i - 0.75 ? 'fill-amber-200 text-amber-400' : 'text-muted-foreground/40')}
          />
        ))}
      </span>
      {count !== undefined && <span className="text-xs text-muted-foreground">({count})</span>}
    </span>
  );
}

/** Render one field of a record the way its type wants to be read. */
export function FieldValue({ entity, name, row, audience = 'staff' }: { entity: EntitySpec; name: string; row: any; audience?: 'staff' | 'customer' }) {
  const v = row?.[name];
  if (name === 'state') return <StateBadge workflow={entity.workflow} state={v} audience={audience} />;
  if (name === 'createdAt' || name === 'updatedAt') return <span title={formatDateTime(v)}>{formatDate(v)}</span>;
  const f = entity.fields[name];
  if (!f) return <span>{v === null || v === undefined ? '—' : String(v)}</span>;
  if (v === null || v === undefined || v === '') {
    if (f.type === 'relation' && row?.[f.fk ?? '']) return <span className="font-mono text-xs">{String(row[f.fk!]).slice(0, 8)}…</span>;
    return <span className="text-muted-foreground">—</span>;
  }
  switch (f.type) {
    case 'money':
      return <span className="tabular-nums">{formatMoney(v)}</span>;
    case 'int': {
      const band = bandLabel(entity.name, name, Number(v));
      // Staff read the exact number next to the band; customers just the band.
      if (band && (audience === 'customer' || band.showsValue)) return <ToneBadge tone={band.tone}>{band.text}</ToneBadge>;
      if (band)
        return (
          <span className="inline-flex items-center gap-2">
            <span className="tabular-nums">{Number(v).toLocaleString(SPEC.app.locale)}</span>
            <ToneBadge tone={band.tone}>{band.text}</ToneBadge>
          </span>
        );
      const scale = ratingScale(entity.name, name);
      if (scale) return <Stars value={Number(v)} scale={scale} />;
      return <span className="tabular-nums">{Number(v).toLocaleString(SPEC.app.locale)}</span>;
    }
    case 'boolean':
      return v ? <Check className="h-4 w-4 text-success" aria-label="Yes" /> : <Minus className="h-4 w-4 text-muted-foreground" aria-label="No" />;
    case 'date':
      return <span>{formatDate(v)}</span>;
    case 'datetime':
      return <span title={formatDateTime(v)}>{formatDateTime(v)}</span>;
    case 'enum': {
      const l = enumLabel(entity.name, name, String(v));
      return l.tone ? <ToneBadge tone={l.tone}>{l.text}</ToneBadge> : <span>{l.text}</span>;
    }
    case 'relation': {
      if (typeof v === 'object') return <span>{recordLabel(v, SPEC.entities[f.target ?? '']?.labelFields)}</span>;
      return <span className="font-mono text-xs">{String(v)}</span>;
    }
    case 'text':
      return <span className="whitespace-pre-line">{String(v)}</span>;
    default:
      return <span>{String(v)}</span>;
  }
}

export { fieldLabel };

/** A titled card around a block. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bare,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bare?: boolean;
}) {
  if (bare) return <div className={className}>{children}</div>;
  return (
    <section className={cn('rounded-xl border border-border bg-card text-card-foreground shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold tracking-tight">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-muted-foreground', className)} />;
}

/** Loading / forbidden / not-found / error states for any query. */
export function QueryState({ query, children, empty }: { query: { isLoading: boolean; error: unknown; data?: unknown }; children: React.ReactNode; empty?: React.ReactNode }) {
  if (query.isLoading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (query.error) {
    const status = errorStatus(query.error);
    if (status === 403) {
      return (
        <div data-query="denied" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Lock className="h-4 w-4" /> You don&apos;t have access to this.
        </div>
      );
    }
    if (status === 404) return <div data-query="not-found" className="py-6 text-sm text-muted-foreground">Not found.</div>;
    return (
      <div data-query="error" className="flex items-center gap-2 py-6 text-sm text-danger">
        <AlertCircle className="h-4 w-4" /> {errorMessage(query.error)}
      </div>
    );
  }
  if (empty !== undefined && (query.data == null || (Array.isArray(query.data) && query.data.length === 0))) {
    return <div className="py-6 text-center text-sm text-muted-foreground">{empty}</div>;
  }
  return <>{children}</>;
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{children}</div>;
}

export function ImageBox({ src, alt, className, label }: { src?: string | null; alt: string; className?: string; label?: string }) {
  const [failed, setFailed] = React.useState(false);
  if (!src || failed) {
    const initials = (label ?? alt)
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return (
      <div className={cn('flex items-center justify-center bg-gradient-to-br from-primary-soft to-muted text-2xl font-semibold text-primary', className)}>
        {initials}
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={cn('object-cover', className)} onError={() => setFailed(true)} loading="lazy" />;
}

export function MaybeLink({ href, children, className }: { href?: string; children: React.ReactNode; className?: string }) {
  if (!href) return <span className={className}>{children}</span>;
  return (
    <Link href={href} className={cn('hover:underline', className)}>
      {children}
    </Link>
  );
}
