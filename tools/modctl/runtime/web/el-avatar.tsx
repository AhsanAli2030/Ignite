'use client';

/** Kit elements `avatar` and `avatars`: a person's photo or initials, with a status badge; a stack with "+N". */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { initials, part, tintOf, type ElBase, type IconComp } from './el-kit';
import { imageUrl } from './image';
import { tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

const SIZE: Record<string, { box: string; text: string; badge: string }> = {
  xs: { box: 'size-6', text: 'text-[10px]', badge: 'size-3' },
  sm: { box: 'size-8', text: 'text-xs', badge: 'size-3.5' },
  md: { box: 'size-10', text: 'text-sm', badge: 'size-4' },
  lg: { box: 'size-14', text: 'text-lg', badge: 'size-5' },
  xl: { box: 'size-20', text: 'text-2xl', badge: 'size-6' },
};
const SHAPE: Record<string, string> = { circle: 'rounded-full', rounded: 'rounded-xl', square: 'rounded-none' };

/** A photo, or initials on a tinted disc while it loads, when it fails, or when there is none. */
function Face({ name, src, size, shape, parts }: { name: string; src?: unknown; size: string; shape: string; parts?: Record<string, string> }) {
  const url = typeof src === 'string' && src ? src : undefined;
  // remember which photo failed, so a new one gets its own chance
  const [failedUrl, setFailedUrl] = React.useState<string>();
  const failed = !!url && failedUrl === url;
  const s = SIZE[size] ?? SIZE.md;
  return (
    <span {...part('avatar', 'root', parts, cn('relative inline-flex shrink-0 overflow-hidden ring-2 ring-background', s.box, SHAPE[shape] ?? SHAPE.circle))}>
      {url && !failed ? (
        <img src={imageUrl(url, 160)} alt="" loading="lazy" onError={() => setFailedUrl(url)} {...part('avatar', 'image', parts, 'size-full object-cover')} />
      ) : (
        <span
          aria-hidden
          {...part('avatar', 'initials', parts, cn('flex size-full items-center justify-center bg-card font-semibold text-foreground', s.text, tintOf(name)))}
        >
          {initials(name)}
        </span>
      )}
    </span>
  );
}

export function ElAvatar({
  personName,
  src,
  size = 'md',
  badge,
  variant = 'circle',
  studio,
  parts,
  className,
}: ElBase & { personName: string; src?: unknown; size?: string; badge?: { when?: unknown; label: string; icon?: IconComp } }) {
  const showBadge = !!badge && (badge.when === undefined || !!badge.when);
  const Icon = badge?.icon;
  const s = SIZE[size] ?? SIZE.md;
  return (
    <span role="img" aria-label={showBadge ? `${personName} · ${badge!.label}` : personName} data-studio={studio} className={cn('relative inline-flex shrink-0', className)}>
      <Face name={personName} src={src} size={size} shape={variant} parts={parts} />
      {showBadge ? (
        <span
          title={badge!.label}
          {...part(
            'avatar',
            'badge',
            parts,
            cn('absolute -bottom-1 -right-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-background', s.badge),
          )}
        >
          {Icon ? <Icon aria-hidden className="size-[70%]" /> : null}
        </span>
      ) : null}
    </span>
  );
}

export function ElAvatarGroup({
  items,
  source,
  personName,
  src,
  max = 4,
  size = 'sm',
  variant = 'overlap',
  studio,
  parts,
  className,
}: ElBase & { items?: ViewRow[]; source?: ViewQuery; personName: (r: ViewRow) => string; src?: (r: ViewRow) => unknown; max?: number; size?: string }) {
  const list = useViewList(source ?? null);
  const rows = (source ? list.rows : (items ?? [])) as ViewRow[];
  if (!rows.length) return null;
  const shown = rows.slice(0, max);
  const rest = (source ? list.total : rows.length) - shown.length;
  const s = SIZE[size] ?? SIZE.sm;
  return (
    <span role="group" aria-label={tn('el.avatars.label', source ? list.total : rows.length)} {...part('avatars', 'root', parts, cn('inline-flex items-center', variant === 'overlap' ? '-space-x-2' : 'gap-1', className))} data-studio={studio}>
      {shown.map((r, i) => (
        <span key={(r.id as string) ?? i} {...part('avatars', 'item', parts)}>
          <Face name={personName(r)} src={src?.(r)} size={size} shape="circle" />
        </span>
      ))}
      {rest > 0 ? (
        <span
          title={tn('el.avatars.more', rest)}
          {...part('avatars', 'more', parts, cn('relative inline-flex items-center justify-center rounded-full bg-muted font-medium text-muted-foreground ring-2 ring-background', s.box, s.text))}
        >
          <span aria-hidden>+{rest}</span>
          <span className="sr-only">{tn('el.avatars.more', rest)}</span>
        </span>
      ) : null}
    </span>
  );
}
