'use client';

/**
 * Kiln ProjectRow, an archived project in the Archived list. A plain row that opens the project. It is held like a tile: it can be dragged out
 * of the list to restore it (or onto Gather, to ask about it), or restored from its menu.
 */
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { Project } from '@/lib/mock/studio/schemas';
import { useDetail } from '@/lib/studio/detail';
import { homeHref } from '@/lib/studio/views';
import { askAbout } from './ask-about';
import { Badge, dayOf, edited } from './project-tile';
import { TileMenu, useProjectActions } from './tile-menu';
import { useTileHand, type Drop } from './use-tile-hand';

/** `stopped`: a built app that is not running, in the Stopped list: it opens like any project, and its hand archives it (tray) or asks about it (Gather). */
export function ProjectRow({ p, list, stopped = false }: { p: Project; list: RefObject<HTMLElement | null>; stopped?: boolean }) {
  const [detail] = useDetail();
  const root = useRef<HTMLElement | null>(null);   // the list item: what is carried
  const menu = useRef<HTMLButtonElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const qc = useQueryClient();
  const actions = useProjectActions(p);
  useLayoutEffect(() => { root.current = link.current?.closest('li') ?? null; }, []);
  useTileHand(root, {
    slug: p.slug, name: p.name, archived: !stopped, keep: list, frame: link, press: 0.985, lift: 1.015,
    drop: (where: Drop) => (stopped
      ? (where === 'tray' ? actions.archive(true) : where === 'gather' ? askAbout(p, qc) : undefined)
      : (where === 'out' ? actions.archive(false) : where === 'gather' ? askAbout(p, qc) : undefined)),
    menu: () => menu.current?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),
  });
  return (
    <li className="k-prows__item s-tile s-tile--row" data-slug={p.slug}>
      <Link ref={link} className={stopped ? 'k-prow s-row' : 'k-prow k-prow--archived s-row'} href={homeHref(p)} draggable={false}>
        <span className="k-prow__main">
          <span className="k-prow__title"><span className="k-prow__name" data-trunc>{p.name}</span></span>
          {p.oneLiner && <span className="k-prow__line" data-trunc>{p.oneLiner}</span>}
        </span>
        <span className="k-prow__status s-row__status"><Badge p={p} detail={detail} /></span>
        <span className="k-prow__when s-row__when" {...tip(edited(p.updatedAt))}>{dayOf(p.updatedAt)}</span>
        {!stopped && <span className="s-row__restore" aria-hidden="true">Restore</span>}
      </Link>
      <TileMenu p={p} actions={actions} trigger={menu} />
    </li>
  );
}
