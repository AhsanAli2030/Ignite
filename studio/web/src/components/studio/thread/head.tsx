'use client';

/**
 * The conversation's head: the project's name as its title (it follows a rename), its one line under it, and the people it is for, a chip each in the
 * role's colour on the canvas (lib/studio/theater/roles.ts: the Brief's order, so a role has one colour everywhere). A chip comes in as the interview
 * finds its role. Hovering or focusing one lights that role on the canvas: `studio:role-focus` on the window, `{ role }` the role's name as the Spec
 * has it (`GROOMER`), null when it is let go. It stays over the thread, and folds to its title and chips once the thread is scrolled away from its top.
 * A website has no roles: its head is its name and its line.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Brief, SiteBrief } from 'studio-shared';
import type { Project } from '@/lib/mock/studio/schemas';
import { useBrief, useSiteBrief } from '@/lib/studio/api';
import { roleBook, roleVars } from '@/lib/studio/theater/roles';
import { useInterview } from './interview';
import './head.css';

const focusRole = (role: string | null) => window.dispatchEvent(new CustomEvent('studio:role-focus', { detail: { role } }));

export function ThreadHead({ slug, project: p }: { slug: string; project: Project | undefined }) {
  const iv = useInterview();
  const site = p?.kind === 'SITE';
  const appRead = useBrief(slug, undefined, p?.kind === 'APP').data?.data as Brief | undefined;
  const siteRead = useSiteBrief(slug, undefined, site).data?.data as SiteBrief | undefined;
  const brief = p ? iv.live ?? (site ? siteRead : appRead) : undefined;   // as Studio writes it, the interview's copy
  const line = (brief ? ('site' in brief ? brief.site.oneLiner : brief.app.oneLiner) : '') || p?.oneLiner || '';
  const roles = brief && !site ? Object.entries(roleBook(brief as Brief)) : [];

  // the roles there when the head first had a brief came with it; a role found after that comes in
  const [born, setBorn] = useState<ReadonlySet<string> | null>(null);
  if (born === null && brief) setBorn(new Set(iv.live ? [] : roles.map(([name]) => name)));

  // folded once the thread is scrolled further than the open head is tall (so folding, which gives the thread that room, never unfolds it again); open again at its top
  const el = useRef<HTMLElement>(null);
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    const head = el.current, t = head?.closest('.s-convo')?.querySelector<HTMLElement>(':scope > .s-thread');
    if (!head || !t) return;
    let on = false;
    const look = () => {
      const next = on ? t.scrollTop > 0 : t.scrollTop > head.offsetHeight;
      if (next !== on) setFolded((on = next));
    };
    look();
    t.addEventListener('scroll', look, { passive: true });
    return () => t.removeEventListener('scroll', look);
  }, [p?.slug]);
  useEffect(() => () => { focusRole(null); }, []);  // a chip held when the head goes lets go of its role

  if (!p) return null;
  return (
    <header ref={el} className="s-head" data-folded={folded ? '' : undefined}>
      <h2 className="s-head__title" data-trunc>{p.name}</h2>
      {line && <div className="s-head__linewrap"><p className="s-head__line">{line}</p></div>}
      {roles.length > 0 && (
        <ul className="s-head__roles" aria-label="The people it is for">
          {roles.map(([name, tone]) => {
            const v = roleVars(tone);
            return (
              <li key={name} className="s-head__role" data-enter={born && !born.has(name) ? '' : undefined} tabIndex={0}
                style={{ '--chip': v.chip, '--chip-ink': v.ink, '--role-line': v.line } as CSSProperties}
                onPointerEnter={() => focusRole(name)} onPointerLeave={() => focusRole(null)} onFocus={() => focusRole(name)} onBlur={() => focusRole(null)}>
                {tone.label}
              </li>
            );
          })}
        </ul>
      )}
    </header>
  );
}
