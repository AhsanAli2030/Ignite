'use client';

/**
 * The column beside Home's composer (spec 2026-11-17-studio-home-alive-design.md §1, §6): "Since you were here" at rest, and the piece once the first read has understood
 * something, one cross-fading into the other and back when the composer is emptied or addressed to a project. Beside the composer it is always there: with no news it holds
 * the sheet, waiting. Under the composer (a narrow window) it takes no room until it has something: the piece's stage grows from nothing there, and goes the same way (since.css).
 *
 * A line is one link to the view that its project's status says (since.ts). Hovering or focusing it lifts its tile (`data-since`, since.css) and Gather looks at it; from the
 * keyboard the lift is not animated. When Home opens with news, Gather says the first line once and looks at that tile; it does not go on to the rest.
 */
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { Icon } from '@/components/kiln/icon';
import { cinderNow } from '@/hooks/use-cinder';
import type { Project } from '@/lib/mock/studio/schemas';
import { homeHref } from '@/lib/studio/views';
import { useAskAbout } from './ask-about';
import { useFirstRead } from './first-read';
import { Piece } from './piece';
import { saidOf, seen, useSince, type SinceLine } from './since';
import './since.css';

const SAY_AFTER = 1200;   // Gather speaks once Home has arrived, not over it

const tileOf = (slug: string) => document.querySelector<HTMLElement>(`.s-tile[data-slug="${CSS.escape(slug)}"]`);

const Glyph = ({ icon, tone }: SinceLine['glyph']) => (
  <span className={`k-status k-status--${tone}`}>
    <span className="k-status__glyph" aria-hidden="true">{icon === 'live' ? <span className="k-live" /> : icon === 'ring' ? <span className="k-status__ring" /> : <Icon name={icon} size="sm" />}</span>
  </span>
);

function Since({ title, lines, shown }: { title: string; lines: SinceLine[]; shown: boolean }) {
  const id = useId();
  /** The tile is lifted and looked at while its line is held by the pointer or the focus; with a key it is not animated. */
  const lift = (slug: string, on: boolean, key = false) => {
    const el = tileOf(slug);
    if (!el) return;
    if (!on) { el.removeAttribute('data-since'); return; }
    el.setAttribute('data-since', key ? 'key' : '');
    cinderNow()?.attend(el, 1500);
  };
  // the lines go (the piece took their place, or Home is left) while the pointer is on one: no tile is left lifted
  useEffect(() => () => document.querySelectorAll('[data-since]').forEach((el) => el.removeAttribute('data-since')), [shown]);
  return (
    <section className="s-since" aria-labelledby={id}>
      <h2 className="s-since__title" id={id}>{title}</h2>
      <ul className="s-since__list">
        {lines.map((l) => (
          <li key={l.key}>
            <Link
              className="s-since__row"
              href={homeHref(l.p)}
              data-kind={l.kind}
              data-slug={l.p.slug}
              aria-label={`${l.p.name}: ${l.text} ${l.act}`}
              onClick={() => seen(l.p)}
              onPointerEnter={(e) => { if (e.pointerType !== 'touch') lift(l.p.slug, true); }}
              onPointerLeave={() => lift(l.p.slug, false)}
              onFocus={(e) => lift(l.p.slug, true, e.currentTarget.matches(':focus-visible'))}
              onBlur={() => lift(l.p.slug, false)}
            >
              <Glyph {...l.glyph} />
              <span className="s-since__main">
                <span className="s-since__name" data-trunc>{l.p.name}</span>
                <span className="s-since__text">{l.text}</span>
              </span>
              <span className="s-since__act"><span>{l.act}</span><Icon name="arrow-right" className="s-since__arrow" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HomeAside({ projects }: { projects: Project[] }) {
  const { title, lines } = useSince(projects);
  const { parts } = useFirstRead();
  const { project: about } = useAskAbout();
  const piece = parts.length > 0 && !about;   // the words are a new idea that has been understood, and not a question about a project (the read is emptied then)
  // Home opens with news: Gather says the first line, once (each line once in this browser: a stopped build that waits for days is not said every visit), and looks at that tile
  const first = lines[0], news = !!first, said = useRef(false), latest = useRef(first);
  useEffect(() => { latest.current = first; });
  useEffect(() => {
    if (!news || said.current) return;
    const t = setTimeout(() => {
      said.current = true;   // (not before: Strict Mode runs this effect twice, and the first run is cleaned up)
      const l = latest.current, cinder = cinderNow(), el = l && tileOf(l.p.slug);
      if (!l) return;
      if (el) cinder?.attend(el, 2400);
      // (said only where there is clear ground beside it for the words: next to the column, above its card. Under a narrow window's question it only looks)
      if (matchMedia('(min-width: 1024px)').matches) cinder?.say(saidOf(l), { once: `since:${l.key}` });
    }, SAY_AFTER);
    return () => clearTimeout(t);
  }, [news]);
  return (
    <div className="s-home-aside" data-news={news ? '' : undefined} data-piece={piece ? '' : undefined}>
      {lines.length > 0 && <div className="s-home-aside__layer s-home-aside__since"><Since title={title} lines={lines} shown={!piece} /></div>}
      <div className="s-home-aside__layer s-home-aside__piece"><Piece /></div>
    </div>
  );
}
