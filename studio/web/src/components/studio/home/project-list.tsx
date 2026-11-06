'use client';

/**
 * Kiln ProjectList (components/ProjectList): Home below the composer. In progress sits on the bench, larger, each with its
 * one next step; the lead (the project being built, else the newest) spans two columns. Live sits on the shelf, smaller.
 * Archived waits behind one quiet button as plain rows (ProjectRow). Newest change first inside each group. Opening
 * Archived does not animate.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { Project } from '@/lib/mock/studio/schemas';
import { useDetail } from '@/lib/studio/detail';
import { homeHref } from '@/lib/studio/views';
import { Badge, dayOf, edited, ProjectTile, tileState } from './project-tile';

const Head = ({ id, title, n, children }: { id: string; title: string; n: number; children?: React.ReactNode }) => (
  <header className="k-plist__head">
    <h2 className="k-plist__title" id={id}>{title}<span className="k-plist__n k-num">{n}</span></h2>
    {children}
  </header>
);

export function ProjectList({ projects }: { projects: Project[] }) {
  const [detail] = useDetail();
  const [open, setOpen] = useState(false);
  const newest = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const shelf = newest.filter((p) => tileState(p) === 'live');
  const archived = newest.filter((p) => p.status === 'ARCHIVED');
  const rest = newest.filter((p) => !shelf.includes(p) && !archived.includes(p));
  const hot = rest.find((p) => tileState(p) === 'building');
  const bench = hot ? [hot, ...rest.filter((p) => p !== hot)] : rest;   // the lead (Home's one rule): the piece in the kiln, else the newest
  return (
    <div className="k-plist">
      {bench.length > 0 && (
        <section className="k-plist__group" aria-labelledby="s-home-bench">
          <Head id="s-home-bench" title="In progress" n={bench.length} />
          <ul className="k-plist__bench">
            {bench.map((p, i) => <li key={p.id} className={i === 0 ? 'k-plist__lead' : undefined}><ProjectTile p={p} i={i} lead={i === 0} /></li>)}
          </ul>
        </section>
      )}
      <section className="k-plist__group" aria-labelledby="s-home-shelf">
        <Head id="s-home-shelf" title="Live" n={shelf.length}>
          {archived.length > 0 && (
            <button type="button" className="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded={open} aria-controls="s-home-archived" onClick={() => setOpen((o) => !o)}>
              <span className="k-btn__label">Archived<span className="k-plist__n k-num">{archived.length}</span></span><Icon name="caret-down" size="sm" />
            </button>
          )}
        </Head>
        {shelf.length ? (
          <ul className="k-plist__shelf">{shelf.map((p, i) => <li key={p.id}><ProjectTile p={p} i={bench.length + i} sm /></li>)}</ul>
        ) : <p className="k-plist__empty">Nothing live yet</p>}
        {archived.length > 0 && (
          <ul className="k-prows k-plist__archived" id="s-home-archived" hidden={!open}>
            {archived.map((p) => (
              <li key={p.id} className="k-prows__item">
                <Link className="k-prow k-prow--archived" href={homeHref(p)}>
                  <span className="k-prow__main">
                    <span className="k-prow__title"><span className="k-prow__name" data-trunc>{p.name}</span></span>
                    {p.oneLiner && <span className="k-prow__line" data-trunc>{p.oneLiner}</span>}
                  </span>
                  <span className="k-prow__status"><Badge p={p} detail={detail} /></span>
                  <span className="k-prow__when" {...tip(edited(p.updatedAt))}>{dayOf(p.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
