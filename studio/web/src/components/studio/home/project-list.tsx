'use client';

/**
 * Kiln ProjectList (components/ProjectList): Home below the composer. In progress sits on the bench, larger, each with its
 * one next step; the lead (the project being built, else the newest) spans two columns. Live sits on the shelf, smaller.
 * Archived waits behind one quiet button as plain rows (ProjectRow). Newest change first inside each group. Opening
 * Archived does not animate.
 * While a tile is carried (carry.ts) the list holds still: the polling does not move it or lay its group out again, and what changed
 * is applied when it is let go. A project that is gone by then goes with a sentence. The tile under the pointer is held the same way: it stays as it
 * was, in its group, until the pointer goes (a build that ends under the pointer does not take the tile from under it).
 */
import { useIsMutating } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { toast } from '@/components/kiln/toast';
import type { Project } from '@/lib/mock/studio/schemas';
import { createProjectKey } from '@/lib/studio/api';
import { knowList, land, pinnedProject, pendingLanding, useCarried, useReleased } from './carry';
import { DropTargets } from './drop-targets';
import { ProjectRow } from './project-row';
import { ProjectTile, tileState } from './project-tile';
import './tile.css';

const Head = ({ id, title, n, children }: { id: string; title: string; n: number; children?: React.ReactNode }) => (
  <header className="k-plist__head">
    <h2 className="k-plist__title" id={id}>{title}<span className="k-plist__n k-num">{n}</span></h2>
    {children}
  </header>
);

export function ProjectList({ projects: fresh }: { projects: Project[] }) {
  const [open, setOpen] = useState(false);
  const [stoppedOpen, setStoppedOpen] = useState(false);
  const carried = useCarried();
  const archivedList = useRef<HTMLUListElement>(null);
  const stoppedList = useRef<HTMLUListElement>(null);
  // while a start is on its way Home is being left: the list holds still under the lifted composer (the new project's tile is not put in under the person)
  const starting = useIsMutating({ mutationKey: createProjectKey }) > 0;
  const [held, setHeld] = useState(fresh);   // the list as it was when a tile was picked up, or a start began
  if (!carried && !starting && held !== fresh) setHeld(fresh);
  useReleased();   // the pointer went off a tile the list had changes for
  useEffect(() => { knowList(fresh); }, [fresh]);
  const pin = pinnedProject();
  const projects = carried || starting ? held : pin && fresh.some((p) => p.slug === pin.slug) ? fresh.map((p) => (p.slug === pin.slug ? pin : p)) : fresh;
  // a tile let go whose project is gone from the list now: it goes, and says so (a tile that is still there has taken its landing)
  useEffect(() => {
    const l = !carried && pendingLanding();
    if (!l) return;
    land(null);
    if (!fresh.some((p) => p.slug === l.slug)) toast({ text: `${l.name} was removed.` });
  }, [carried, fresh]);
  const newest = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Live is only an app that answers now; a built app that is stopped waits behind its own quiet button as a plain row, and runs again only
  // when it is opened and woken (Preview). Drawing every built app as a tile kept hundreds of miniatures, their fonts and their hands in the page.
  const shelf = newest.filter((p) => p.status === 'LIVE');
  const stopped = newest.filter((p) => p.status === 'STOPPED');
  const archived = newest.filter((p) => p.status === 'ARCHIVED');
  const rest = newest.filter((p) => !shelf.includes(p) && !stopped.includes(p) && !archived.includes(p));
  const hot = rest.find((p) => tileState(p) === 'building');
  const bench = hot ? [hot, ...rest.filter((p) => p !== hot)] : rest;   // the lead (Home's one rule): the piece in the kiln, else the newest
  return (
    <div className="k-plist s-plist" data-carrying={carried ? '' : undefined}>
      <DropTargets />
      {bench.length > 0 && (
        <section className="k-plist__group" aria-labelledby="s-home-bench">
          <Head id="s-home-bench" title="In progress" n={bench.length} />
          <ul className="k-plist__bench">
            {bench.map((p, i) => <li key={p.id} className={i === 0 ? 'k-plist__lead s-tile' : 's-tile'} data-slug={p.slug}><ProjectTile p={p} i={i} lead={i === 0} /></li>)}
          </ul>
        </section>
      )}
      <section className="k-plist__group" aria-labelledby="s-home-shelf">
        <Head id="s-home-shelf" title="Live" n={shelf.length}>
          {stopped.length > 0 && (
            <button type="button" className="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded={stoppedOpen} aria-controls="s-home-stopped" onClick={() => setStoppedOpen((o) => !o)}>
              <span className="k-btn__label">Stopped<span className="k-plist__n k-num">{stopped.length}</span></span><Icon name="caret-down" size="sm" />
            </button>
          )}
          {archived.length > 0 && (
            <button type="button" className="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded={open} aria-controls="s-home-archived" onClick={() => setOpen((o) => !o)}>
              <span className="k-btn__label">Archived<span className="k-plist__n k-num">{archived.length}</span></span><Icon name="caret-down" size="sm" />
            </button>
          )}
        </Head>
        {shelf.length ? (
          <ul className="k-plist__shelf">{shelf.map((p, i) => <li key={p.id} className="s-tile" data-slug={p.slug}><ProjectTile p={p} i={bench.length + i} sm /></li>)}</ul>
        ) : <p className="k-plist__empty">Nothing running. Open a project and wake it to run it.</p>}
        {stoppedOpen && stopped.length > 0 && (   /* rows only while open: a closed list holds nothing in the page */
          <ul ref={stoppedList} className="k-prows k-plist__archived s-archived" id="s-home-stopped">
            {stopped.map((p) => <ProjectRow key={p.id} p={p} list={stoppedList} stopped />)}
          </ul>
        )}
        {archived.length > 0 && (
          <ul ref={archivedList} className="k-prows k-plist__archived s-archived" id="s-home-archived" hidden={!open}>
            {archived.map((p) => <ProjectRow key={p.id} p={p} list={archivedList} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
