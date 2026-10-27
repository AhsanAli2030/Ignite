'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, Check, Inbox, Loader2, Lock, Minus, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores';
import { ICONS } from '@/app-gen/icons';
import { errorMessage, errorStatus } from './api';
import { bandLabel, enumLabel, fieldFormat, fieldLabel, formatDate, formatDateTime, formatMoney, ratingScale, recordLabel, stateLabel, TONE_CLASS } from './format';
import { SPEC } from './spec';
import type { EntitySpec, Tone } from './types';
import { t } from './text';

const EMPTY: string[] = [];

/** The signed-in user's roles (stable empty array when signed out). */
export function useRoles(): string[] {
  return useAuthStore((s) => s.user?.roles) ?? EMPTY;
}

export type IconRef = string | React.ComponentType<{ className?: string }>;

/** An icon: a manifest name (`ICONS` holds every icon the manifest names) or a lucide component. */
export function Icon({ name, className, fallback }: { name?: IconRef; className?: string; fallback?: React.ComponentType<{ className?: string }> }) {
  const C = (typeof name === 'string' ? ICONS[name] : name) || fallback;
  return C ? <C className={cn('h-4 w-4 shrink-0', className)} aria-hidden /> : null;
}

export function ToneBadge({ tone = 'neutral', icon, children, className }: { tone?: Tone; icon?: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('ds-pill inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium', TONE_CLASS[tone], className)}>
      {icon && <Icon name={icon} className="h-3 w-3" />}
      {children}
    </span>
  );
}

export function StateBadge({ workflow, state, audience = 'staff' }: { workflow?: string; state?: string | null; audience?: 'staff' | 'customer' }) {
  if (!state) return <span className="text-muted-foreground">—</span>;
  const l = stateLabel(workflow, state, audience);
  return (
    <ToneBadge tone={l.tone} icon={l.icon}>
      {l.text}
    </ToneBadge>
  );
}

const AVATAR_TINTS = ['bg-primary-soft text-primary', 'bg-info-soft text-info', 'bg-success-soft text-success', 'bg-warning-soft text-warning', 'bg-danger-soft text-danger'];

export function initialsOf(name: string): string {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?'
  );
}

/** Initials avatar with a stable tint per name. */
export function Avatar({ name, src, size = 'md', className }: { name: string; src?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const dim = { xs: 'h-6 w-6 text-[10px]', sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg', xl: 'h-20 w-20 text-2xl' }[size];
  const tint = AVATAR_TINTS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_TINTS.length];
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn('shrink-0 rounded-full object-cover', dim, className)} />;
  }
  return (
    <span className={cn('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold', dim, tint, className)} aria-hidden>
      {initialsOf(name)}
    </span>
  );
}

/** Small product-style thumbnail (tables, carts, order lines). */
export function Thumb({ src, alt, size = 'sm', shape = 'square', className }: { src?: string | null; alt: string; size?: 'xs' | 'sm' | 'md' | 'lg'; shape?: 'square' | 'circle'; className?: string }) {
  const dim = { xs: 'h-7 w-7', sm: 'h-10 w-10', md: 'h-14 w-14', lg: 'h-20 w-20' }[size];
  return <ImageBox src={src} alt={alt} label={alt} width={160} className={cn('shrink-0 border border-border/60 bg-muted text-xs', shape === 'circle' ? 'rounded-full' : 'rounded-lg', dim, className)} />;
}

/** An empty or "nothing yet" state with an icon, a line of text and an optional action. */
export function EmptyState({ icon, title, children, action, className }: { icon?: IconRef; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 px-6 py-10 text-center', className)}>
      <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon name={icon} fallback={Inbox} className="h-5 w-5" />
      </span>
      {title && <p className="text-sm font-medium">{title}</p>}
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Stars({ value, scale = 1, size = 14, count }: { value: number; scale?: number; size?: number; count?: number }) {
  const rating = scale > 1 ? value / scale : value;
  return (
    <span className="inline-flex items-center gap-1" aria-label={t('rating.aria', { rating: rating.toFixed(1) })}>
      <span className="inline-flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            style={{ width: size, height: size }}
            className={cn(
              rating >= i - 0.25
                ? 'fill-[var(--ds-star,#fbbf24)] text-[color:var(--ds-star,#fbbf24)]'
                : rating >= i - 0.75
                  ? 'fill-[color-mix(in_oklab,var(--ds-star,#fbbf24)_45%,transparent)] text-[color:var(--ds-star,#fbbf24)]'
                  : 'text-muted-foreground/40',
            )}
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
  const fmt = fieldFormat(entity.name, name);
  if (fmt?.image) return <Thumb src={v ? String(v) : null} alt={fieldLabel(f, name)} size={fmt.image.size ?? 'sm'} shape={fmt.image.shape} />;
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
      return v ? <Check className="h-4 w-4 text-success" aria-label={t('common.yes')} /> : <Minus className="h-4 w-4 text-muted-foreground" aria-label={t('common.no')} />;
    case 'date':
      return <span>{formatDate(v)}</span>;
    case 'datetime':
      return <span title={formatDateTime(v)}>{formatDateTime(v)}</span>;
    case 'enum': {
      const l = enumLabel(entity.name, name, String(v));
      if (l.tone)
        return (
          <ToneBadge tone={l.tone} icon={l.icon}>
            {l.text}
          </ToneBadge>
        );
      return (
        <span className="inline-flex items-center gap-1.5">
          {l.icon && <Icon name={l.icon} className="h-3.5 w-3.5 text-muted-foreground" />}
          {l.text}
        </span>
      );
    }
    case 'relation': {
      if (typeof v === 'object') {
        const label = recordLabel(v, SPEC.entities[f.target ?? '']?.labelFields);
        if (fmt?.avatar)
          return (
            <span className="inline-flex min-w-0 items-center gap-2">
              <Avatar name={label} size="xs" />
              <span className="truncate">{label}</span>
            </span>
          );
        return <span>{label}</span>;
      }
      return <span className="font-mono text-xs">{String(v)}</span>;
    }
    case 'text':
      return <span className="whitespace-pre-line">{String(v)}</span>;
    default:
      if (fmt?.avatar)
        return (
          <span className="inline-flex min-w-0 items-center gap-2">
            <Avatar name={String(v)} size="xs" />
            <span className="truncate">{String(v)}</span>
          </span>
        );
      return <span>{String(v)}</span>;
  }
}

export { fieldLabel };

/** A titled card around a block. */
export function Panel({
  title,
  description,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  bare,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: IconRef;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  bare?: boolean;
}) {
  if (bare) return <div className={className}>{children}</div>;
  return (
    <section className={cn('rounded-2xl border border-border/70 bg-card text-card-foreground shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.03)]', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon name={icon} />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
              {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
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
          <Lock className="h-4 w-4" /> {t('query.forbidden')}
        </div>
      );
    }
    if (status === 404) return <div data-query="not-found" className="py-6 text-sm text-muted-foreground">{t('query.notFound')}</div>;
    return (
      <div data-query="error" className="flex items-center gap-2 py-6 text-sm text-danger">
        <AlertCircle className="h-4 w-4" /> {errorMessage(query.error)}
      </div>
    );
  }
  if (empty !== undefined && (query.data == null || (Array.isArray(query.data) && query.data.length === 0))) {
    return <EmptyState>{empty}</EmptyState>;
  }
  return <>{children}</>;
}

export function EmptyNote({ children, icon }: { children: React.ReactNode; icon?: IconRef }) {
  return <EmptyState icon={icon}>{children}</EmptyState>;
}

/** Resize an Unsplash URL (its CDN takes w/q/auto/fit); other hosts are returned unchanged. */
export function sizedImage(src: string, width: number): string {
  if (!/^https:\/\/images\.unsplash\.com\//.test(src)) return src;
  const u = new URL(src);
  u.searchParams.set('w', String(width));
  u.searchParams.set('auto', 'format');
  u.searchParams.set('fit', 'crop');
  if (!u.searchParams.has('q')) u.searchParams.set('q', '80');
  return u.toString();
}

export function ImageBox({
  src,
  alt,
  className,
  label,
  width = 800,
  sizes,
  eager,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  label?: string;
  /** widest rendered width in CSS px (picks the CDN size) */
  width?: number;
  sizes?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const ref = React.useRef<HTMLImageElement>(null);
  // A cached image can finish before React attaches onLoad — don't leave it invisible.
  React.useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth > 0) setLoaded(true);
  }, [src]);
  if (!src || failed) {
    const initials = (label ?? alt)
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return (
      <div className={cn('flex items-center justify-center bg-gradient-to-br from-primary-soft to-muted font-semibold text-primary', className)} role="img" aria-label={alt}>
        {initials}
      </div>
    );
  }
  const unsplash = /^https:\/\/images\.unsplash\.com\//.test(src);
  const srcSet = unsplash ? [0.5, 1, 1.5, 2].map((k) => `${sizedImage(src, Math.round(width * k))} ${Math.round(width * k)}w`).join(', ') : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={unsplash ? sizedImage(src, width) : src}
      srcSet={srcSet}
      sizes={srcSet ? (sizes ?? `${width}px`) : undefined}
      alt={alt}
      className={cn('bg-muted object-cover transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0', className)}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

export function MaybeLink({ href, children, className }: { href?: string; children: React.ReactNode; className?: string }) {
  if (!href) return <span className={className}>{children}</span>;
  return (
    <Link href={href} className={cn('hover:underline', className)}>
      {children}
    </Link>
  );
}
