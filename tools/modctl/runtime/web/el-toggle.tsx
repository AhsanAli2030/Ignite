'use client';

/**
 * Kit element `toggle`: save, follow or favourite a row. It adds or removes the viewer's own link row (e.g. a
 * WishlistItem for the listing) through the entity's API, instantly and optimistically, with "Undo" and — for a
 * visitor — a trip to sign-in that comes back here.
 */
import * as React from 'react';
import { BookmarkIcon, HeartIcon, StarIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { api, errorMessage } from './api';
import { entity as entityOf, pathFor, SPEC } from './spec';
import { t } from './text';
import type { ViewRow } from './view-hooks';

const ICONS = { heart: HeartIcon, bookmark: BookmarkIcon, star: StarIcon, pill: HeartIcon } as const;

/** Every link row the viewer has in this entity (one shared query for all toggles on the page), by target id. */
function useLinks(entity: string, fk: string, enabled: boolean) {
  return useQuery({
    queryKey: ['toggle-links', entity],
    queryFn: async () => {
      const page = await api.list(entity, { limit: 100 });
      const map = new Map<string, string>();
      for (const r of page.data as ViewRow[]) map.set(String(r[fk] ?? (r[fk.replace(/Id$/, '')] as ViewRow | undefined)?.id ?? ''), String(r.id));
      return map;
    },
    enabled,
    staleTime: 30_000,
  });
}

export function ElToggle({
  v,
  entity,
  field,
  target,
  label,
  labelOn,
  undo,
  variant = 'heart',
  studio,
  parts,
  className,
}: ElBase & { entity: string; field: string; target: unknown; label?: string; labelOn?: string; undo?: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const meta = entityOf(entity);
  const fk = meta.fields[field]?.fk ?? `${field}Id`;
  const signedIn = !!v.user;
  const allowed = signedIn && (meta.access?.create ?? []).some((r) => v.roles.includes(r));
  const links = useLinks(entity, fk, allowed);
  const id = target && typeof target === 'object' ? String((target as ViewRow).id ?? '') : String(target ?? '');
  const linkId = links.data?.get(id);
  const [optimistic, setOptimistic] = React.useState<boolean | null>(null);
  const on = optimistic ?? !!linkId;
  const [busy, setBusy] = React.useState(false);
  const Icon = ICONS[variant as keyof typeof ICONS] ?? HeartIcon;
  const name = on ? (labelOn ?? t('el.toggle.on')) : (label ?? t('el.toggle.off'));

  const refresh = () => qc.invalidateQueries({ queryKey: ['toggle-links', entity] });
  const add = async () => {
    await api.create(entity, { [fk]: id });
    await refresh();
  };
  const remove = async (rowId: string) => {
    await api.remove(entity, rowId);
    await refresh();
  };
  const click = async (e: React.MouseEvent) => {
    // inside a card that is a link: the toggle acts, the card does not navigate
    e.preventDefault();
    e.stopPropagation();
    if (!signedIn) {
      const here = `${window.location.pathname}${window.location.search}`;
      router.push(`${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(here)}`);
      return;
    }
    if (!allowed || busy) return;
    setBusy(true);
    setOptimistic(!on);
    try {
      if (on && linkId) {
        await remove(linkId);
        if (undo) toast(t('el.toggle.removed'), { action: { label: t('el.toggle.undo'), onClick: () => void add().catch((err) => toast.error(errorMessage(err))) } });
      } else if (!on) {
        await add();
        toast.success(t('el.toggle.added'));
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setOptimistic(null);
      setBusy(false);
    }
  };
  if (signedIn && !allowed) return null;
  if (variant === 'pill') {
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-busy={busy || undefined}
        onClick={click}
        {...part(
          'toggle',
          'root',
          parts,
          cn('inline-flex items-center gap-2 rounded-full ds-shape px-3 py-1.5 text-sm font-medium text-foreground underline-offset-4 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', className),
          on ? 'on' : 'off',
        )}
        data-studio={studio}
      >
        <Icon aria-hidden {...part('toggle', 'icon', parts, cn('size-4 transition-transform duration-200 motion-reduce:transition-none', on && 'scale-110 fill-primary text-primary'))} />
        <span {...part('toggle', 'label', parts, 'underline')}>{name}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={busy || undefined}
      aria-label={name}
      title={name}
      onClick={click}
      {...part(
        'toggle',
        'root',
        parts,
        cn('group/toggle inline-flex size-9 items-center justify-center rounded-full outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring active:scale-90 motion-reduce:active:scale-100', className),
        on ? 'on' : 'off',
      )}
      data-studio={studio}
    >
      <Icon
        aria-hidden
        strokeWidth={2}
        {...part(
          'toggle',
          'icon',
          parts,
          cn(
            'size-6 drop-shadow-[0_1px_2px_rgb(0_0_0/0.45)] transition-all duration-200 motion-reduce:transition-none',
            on ? 'scale-110 fill-primary text-primary-foreground' : 'fill-black/40 text-white group-hover/toggle:scale-110',
          ),
        )}
      />
    </button>
  );
}
