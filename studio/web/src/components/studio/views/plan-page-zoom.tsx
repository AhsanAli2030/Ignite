'use client';

/**
 * A page of the plan, zoomed into (docs/superpowers/specs/2026-11-13-plan-page-zoom-design.md). In Simple a press on a page's
 * piece moves the camera into it, and what is there is a diagram of the page, not a picture of it and not a list about it:
 *   the page        a dashed frame with its parts stacked in it, each a ghost of its kind (counts as tiles, a list as rows, a
 *                   table as a grid, a form as fields: bars where words will be), named in a word
 *   what happens    from the part where it starts, a line with its verb to where it leads: the record's states, and on from
 *                   there. The rule on a step and what it sets off are small labels on its line, as on the app's map
 *   what it keeps   the records the page works with, beside it, joined by one line into the page; a record opens to its details
 *   the journey     the pages people come from and go to, above and below the frame on the journey's line
 *   what is open    a mark on the part it concerns. Pressed, it says what the plan leaves open, with the change that would
 *                   settle it; a press on that change asks the plan for it
 * Which step starts from which part, and what is open, is the page's closer look (lib/studio/closer.ts): mock only today. A
 * page with none (every page against the API, a website's) hangs the steps its people can take on its main part and has no
 * marks.
 *
 * The diagram fills its canvas: it is drawn as large as the pane allows (within FIT's bounds) and set in the middle of it, and
 * fitted again whenever either changes size. The page's frame lies inside the page's piece: zooming in makes it large, and the
 * app's map goes past the edges of the pane. Both ride one camera move, so the piece and the frame it becomes keep the same
 * corner and width all the way. Zooming out is the same move back. ← and → turn to the next page at this depth. A part or a
 * step that is pressed is what the next words are about, and the composer takes the cursor.
 * Minimized (`minimized`, `onMinimize`), the page is a chip in the pane's foot (its name, and Show) and the app's map is the person's again, as it was;
 * shown again, the page is back as it was left (the same page, what was pressed, what was open). Esc closes it, minimized or not.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { fieldInfo, machineOf, roleName, type FieldInfo, type MachineTransition, type MapData, type MapNode, type MapSection, type RawRole, type SecKind } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { usePageCloser, type SpecModelView } from '@/lib/studio/api';
import type { CloserAsk } from '@/lib/studio/closer';
import { reducedMotion } from '@/lib/reduced-motion';

/** How the diagram is fitted to its canvas: the least and the most it is scaled, and the air it keeps from the pane's edges. */
const FIT = { min: 0.7, max: 1.15, pad: 24 };   // a narrow range: the diagram's words stay near one size from page to page
const DUR = 280, FADE = 180;   // plan-view.css: the same numbers. The camera's move, and the cross from one map to the other inside it
/** A detail's kind, where it says more than "words": the rest are named and no more. */
const KIND: Record<string, string> = { int: 'number', money: 'money', boolean: 'yes or no', date: 'date', datetime: 'date and time' };
/** A record's own colour, by its place among the records: the map's six (from-brief.ts `AV`, its example rows' avatars). */
const HUES = ['#c9b8f0', '#9fd8c4', '#f2c49b', '#a9c7f2', '#e9b8c9', '#b9d39a'];
const hue = (c: string | undefined) => (c ? { '--c': c } as CSSProperties : undefined);
const reduced = () => reducedMotion();
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** A name of the plan's (a column, a state, a field) in words: `CHECKED_IN`, `starts_at`, `dateOfBirth`. */
const words = (s: string) => s.replace(/_id$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A sentence of the plan's with its article right ("a appointment": the plan writes them from a record's name). */
const an = (t: string | undefined) => t?.replace(/\b([Aa]) (?=[aeiouAEIOU])/g, '$1n ');
/** A part of a page by its kind: what it is called on its block, and how the chip names it. A website's parts have their own names. */
const PART: Partial<Record<SecKind, [name: string, chip: string]>> = {
  nums: ['Counts', 'the counts'], list: ['List', 'the list'], table: ['Table', 'the table'], cal: ['Week', 'the week'], chips: ['Filters', 'the filters'],
  times: ['Times', 'the times'], search: ['Search', 'the search'], form: ['Form', 'the form'], rec: ['Record', 'the record'],
};
/** The pages in reading order: lane by lane down the journey (a website: the home page, then its row), Sign in last. */
const inOrder = (d: MapData) => [...d.nodes].sort((a, b) => Number(!!a.gate) - Number(!!b.gate) || (a.lane ?? a.depth ?? 0) - (b.lane ?? b.depth ?? 0) || (a.col ?? a.idx ?? 0) - (b.col ?? b.idx ?? 0));

/** What a pressed part or step is: its id (what is sent) and its name (what the chip says). */
export type Picked = { id: string; label: string };

/** Who takes a step. */
function whoOf(t: MachineTransition, roles: RawRole[]) {
  // ponytail: a group other than @STAFF (`@FRONT`) is declared in backend.groups, which the model does not carry, so it is read as the roles whose name starts with it. Read the groups once the model has them.
  return roles.filter((r) => t.roles.some((x) => x === r.name || (x === '@STAFF' && r.staff) || (x.startsWith('@') && x !== '@STAFF' && r.name.startsWith(x.slice(1)))));
}
/** Every `message` in a step's conditions: the rule, in the plan's own words. */
const rulesOf = (x: unknown): string[] => (!x || typeof x !== 'object' ? [] : Array.isArray(x) ? x.flatMap(rulesOf) : Object.entries(x).flatMap(([k, v]) => (k === 'message' && typeof v === 'string' ? [v] : rulesOf(v))));
/** Who a `notify` step's `to` names, in words: a person of the record (`$row.reportedBy.user`: the last name on the way, "reported by"), `{ roles: [...] }` (by the role's label), or a list of them. */
const toldOf = (to: unknown, roles: RawRole[]): string[] => Array.isArray(to) ? to.flatMap((t) => toldOf(t, roles))
  : typeof to === 'string' ? [words(to.replace(/^\$\w+\./, '').split('.').filter((p) => p !== 'user').at(-1) ?? '')]
  : Array.isArray((to as { roles?: unknown } | null)?.roles) ? (to as { roles: unknown[] }).roles.map((r) => roles.find((x) => x.name === r)?.label?.toLowerCase() ?? words(String(r))) : [];
/** What a step sets off that a person would notice: who it tells, and how. */
const afterOf = (effects: unknown[] = [], roles: RawRole[] = []) => effects.flatMap((e) => {
  const n = (e as { notify?: { to?: unknown; via?: string } } | null)?.notify;
  if (!n) return [];
  const to = toldOf(n.to, roles).filter(Boolean);
  return [`Then ${n.via === 'sms' ? 'texts' : n.via === 'email' ? 'emails' : 'tells'} ${to.length ? `the ${to.join(' and the ')}` : 'them'}`];
});

/** A part of a page as a ghost of its kind: its shape in outlines, bars where its words will be. A sketch, never the page's own look. */
function Ghost({ kind, says }: { kind: SecKind; /** What the part is, in the plan's sentence: said when the pointer is on the sketch (over the part's own name, never over what is above the part). */ says?: string }) {
  const t = tip(says);
  const bar = (w: number, tall = false) => <i className="s-gh__bar" data-tall={tall ? '' : undefined} style={{ width: `${w}%` }} />;
  const many = <T,>(xs: T[], draw: (x: T, i: number) => ReactNode) => xs.map((x, i) => <span key={i}>{draw(x, i)}</span>);
  switch (kind) {
    case 'nums': return <span {...t} className="s-gh s-gh--nums">{many([44, 56, 38, 50], (w) => <>{bar(w)}{bar(64, true)}</>)}</span>;
    case 'list': case 'shop': return <span {...t} className="s-gh s-gh--rows">{many([58, 44, 66, 50, 62, 40, 56, 46], (w) => <><i className="s-gh__dot" />{bar(w)}<i className="s-gh__pill" /></>)}</span>;
    case 'table': return <span {...t} className="s-gh s-gh--table">{many([0, 1, 2, 3, 4, 5, 6, 7, 8], (r) => <>{bar(r ? 74 - (r % 4) * 8 : 42)}{bar(r ? 48 + (r % 3) * 6 : 30)}{bar(r ? 40 : 26)}</>)}</span>;
    case 'search': return <span {...t} className="s-gh s-gh--field"><Icon name="magnifying-glass" size="sm" />{bar(30)}</span>;
    case 'form': return <span {...t} className="s-gh s-gh--form">{many([36, 52, 44], (w) => bar(w))}<i className="s-gh__btn" /></span>;
    case 'cal': return <span {...t} className="s-gh s-gh--cal">{many([2, 3, 1, 3, 2], (n) => <>{bar(60)}{Array.from({ length: n }, (_, k) => <i key={k} className="s-gh__slot" />)}</>)}</span>;
    case 'chips': case 'times': case 'ticker': return <span {...t} className="s-gh s-gh--pills">{Array.from({ length: kind === 'times' ? 8 : 5 }, (_, k) => <i key={k} className="s-gh__pill" data-on={k === 1 ? '' : undefined} />)}</span>;
    case 'rec': return <span {...t} className="s-gh s-gh--rows"><span><i className="s-gh__dot" data-big="" />{bar(46, true)}<i className="s-gh__pill" /></span></span>;
    case 'cards': return <span {...t} className="s-gh s-gh--cards">{many([70, 56, 64], (w) => <><i className="s-gh__box" />{bar(w)}</>)}</span>;
    case 'hero': case 'story': return <span {...t} className="s-gh s-gh--hero"><span>{bar(86, true)}{bar(60, true)}{bar(74)}<i className="s-gh__btn" /></span><i className="s-gh__box" /></span>;
    case 'map': return <span {...t} className="s-gh s-gh--hero"><i className="s-gh__box" /></span>;
    default: return <span {...t} className="s-gh s-gh--text">{bar(52, true)}{bar(84)}{bar(62)}</span>;
  }
}

export function PlanPageZoom({ slug, data, node, model, picked, onPick, onSay, piece, mapRoot, instant, onClose, onOpen, minimized = false, onMinimize }: {
  slug: string;
  data: MapData;
  node: MapNode;
  /** The plan's data model: its workflows, roles and each record's details. None for a website, or until it is read. */
  model: SpecModelView | null | undefined;
  /** What the next words are about, and a press on a part or a step (again: none). */
  picked: Picked | null;
  onPick: (pick: Picked | null) => void;
  /** Words for the plan, sent as the person's own: the change that settles what was open. */
  onSay: (text: string) => void;
  /** The page's piece on the app's map as it is laid out now: what the camera moves into, and out of. */
  piece: () => HTMLElement | null;
  /** The app's map itself (the engine's root): it is moved and faded here, and given back as it was. */
  mapRoot: () => HTMLElement | null;
  /** Opened from the keyboard: nothing moves, in or out. */
  instant: boolean;
  onClose: () => void;
  /** Another page at this depth: the next or the one before, or a page beside this one on the journey. */
  onOpen: (id: string) => void;
  /** Minimized to a chip at the pane's foot, the app's map given back; and the person minimizing it or showing it again. */
  minimized?: boolean;
  onMinimize?: (min: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null), plane = useRef<HTMLDivElement>(null), big = useRef<HTMLDivElement>(null), leaving = useRef(false);
  const board = useRef<HTMLDivElement>(null), diagram = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<string | null>(null);   // the mark that is open: `<page>/<part>`, or `<page>/` for the page's own
  const [asked, setAsked] = useState<string[]>([]);   // the changes asked for from here: what was open about them is settled, as far as this page knows
  const site = data.layout === 'tree';
  const look = usePageCloser(slug, node.id, !site), closer = look.data ?? null;

  /**
   * The camera, measured with both maps as they are laid out. Far: the app's map as it lies, and this page's frame drawn small on the page's piece (corner on corner,
   * as wide). Near: this page as it lies, and the app's map drawn large so that the piece is on the frame. One move between the two, seen from either side, so the piece
   * and the frame keep the same corner and the same width all the way through it (the frame is the longer: it has more in it).
   */
  const camera = () => {
    const p = piece(), m = mapRoot(), q = plane.current, b = big.current;
    if (!p || !m || !q || !b) return null;
    m.style.transition = 'none'; m.style.transform = 'none'; q.style.transition = 'none'; q.style.transform = 'none';
    const a = p.getBoundingClientRect(), n = b.getBoundingClientRect(), mr = m.getBoundingClientRect(), qr = q.getBoundingClientRect();
    // one scale both ways, as a camera has: nothing is stretched. (A piece wider than its frame, Sign in's strip or a card on a canvas read close, is drawn down
    // onto it: the piece and the frame are one box all the way, whichever is the larger.)
    const s = Math.max(0.25, n.width / Math.max(1, a.width));
    return {
      far: `translate(${a.left - qr.left - (n.left - qr.left) / s}px, ${a.top - qr.top - (n.top - qr.top) / s}px) scale(${1 / s})`,
      near: `translate(${n.left - mr.left - (a.left - mr.left) * s}px, ${n.top - mr.top - (a.top - mr.top) * s}px) scale(${s})`,
    };
  };
  const MOVE = `transform ${DUR}ms var(--ease-out), opacity ${FADE}ms var(--ease-out)`;

  /**
   * The diagram fills its canvas: it is laid out at its own size, then drawn as large as the pane allows (between FIT's bounds, so a small page is not blown up
   * and a wide one stays readable: past the lower bound the board scrolls) and set in the middle of it, both ways. It is fitted as each page is drawn, before the
   * camera measures it, and again whenever the pane or the diagram changes size (what runs out of its parts arrives, a record opens): it eases to the new fit.
   */
  const fit = (ease: boolean) => {
    const b = board.current, g = diagram.current;
    if (!b || !g) return;
    const w = g.offsetWidth, h = g.offsetHeight, aw = b.clientWidth - 2 * FIT.pad, ah = b.clientHeight - 2 * FIT.pad;
    if (!w || !h) return;
    const k = Math.min(FIT.max, Math.max(FIT.min, Math.min(aw / w, ah / h)));
    b.toggleAttribute('data-scroll', w * k > aw + 1 || h * k > ah + 1);   // it does not fit even at its smallest: the board scrolls
    g.style.transition = ease ? '' : 'none';
    g.style.transform = `translate(${Math.round(FIT.pad + Math.max(0, (aw - w * k) / 2))}px, ${Math.round(FIT.pad + Math.max(0, (ah - h * k) / 2))}px) scale(${k.toFixed(4)})`;
  };
  useLayoutEffect(() => {
    fit(false);
    const ro = new ResizeObserver(() => fit(true));
    ro.observe(board.current!); ro.observe(diagram.current!);
    return () => ro.disconnect();
  }, [node.id]);   // a page's board and diagram are its own: fitted as it is drawn, watched from then

  useLayoutEffect(() => {
    const o = root.current!, q = plane.current!, m = mapRoot();
    const c = instant || reduced() ? null : camera();
    q.style.transition = 'none'; q.style.transform = 'none';
    if (m) { m.inert = true; m.style.transformOrigin = '0 0'; m.style.transition = 'none'; m.style.transform = 'none'; }
    if (instant) { if (m) m.style.opacity = '0'; }
    else {
      delete o.dataset.open;   // far first, and drawn so (StrictMode runs this twice): the camera moves in from there (a fade with reduced motion)
      if (m) m.style.opacity = '1';
      if (c) q.style.transform = c.far;
      void q.offsetWidth;
      if (m) { m.style.transition = MOVE; m.style.opacity = '0'; if (c) m.style.transform = c.near; }
      q.style.transition = '';
    }
    q.style.transform = '';
    o.dataset.open = '';
    o.focus({ preventScroll: true });
    return () => { if (m) { m.inert = false; m.style.transition = m.style.transform = m.style.opacity = m.style.transformOrigin = ''; } };   // the app's map, as it was
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  // minimized: the app's map is given back as it was (a fade); shown again, it is put away under the page again
  const was = useRef(minimized);
  useLayoutEffect(() => {
    if (was.current === minimized) return;
    was.current = minimized;
    const m = mapRoot();
    if (m) { m.inert = !minimized; m.style.transition = reduced() ? 'none' : `opacity ${FADE}ms var(--ease-out)`; m.style.transform = 'none'; m.style.opacity = minimized ? '1' : '0'; }
    (minimized ? root.current?.querySelector<HTMLElement>('.s-pm__min button') : root.current)?.focus({ preventScroll: true });   // (on Show, or on the page again)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it is minimized or shown again
  }, [minimized]);

  /** Back to the app's map: the camera moves out of the page shown now, onto its piece (minimized, the map is already back: it simply goes). */
  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    const o = root.current!, q = plane.current!, m = mapRoot();
    if (m) m.inert = false;
    piece()?.focus({ preventScroll: true });
    if (instant || minimized) { onClose(); return; }
    const c = reduced() ? null : camera();
    if (m) {
      m.style.transition = 'none'; m.style.transform = c ? c.near : 'none'; m.style.opacity = '0';
      void m.offsetWidth;
      m.style.transition = MOVE; m.style.transform = 'none'; m.style.opacity = '1';
    }
    void q.offsetWidth;
    q.style.transition = '';
    delete o.dataset.open;
    if (c) q.style.transform = c.far;
    window.setTimeout(onClose, DUR);
  };
  const order = inOrder(data), at = order.findIndex((n) => n.id === node.id);
  /** Another page at this depth: it crosses to the new page, at once when a key asked. */
  const go = (id: string | undefined, byKey = false) => {
    if (!id || id === node.id) return;
    root.current!.toggleAttribute('data-quiet', byKey);
    onOpen(id);
  };
  const keys = useRef({ close, go, order, at, asking, minimized });
  useLayoutEffect(() => { keys.current = { close, go, order, at, asking, minimized }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = keys.current, typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (e.key === 'Escape') { e.preventDefault(); if (k.asking && !k.minimized) setAsking(null); else k.close(); }   // an open mark closes first
      else if (!typing && !k.minimized && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); k.go(k.order[k.at + (e.key === 'ArrowLeft' ? -1 : 1)]?.id, true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const lane = node.lane != null ? data.lanes[node.lane] : null, me = lane ? roleName(lane[1]) : null;
  const records = [...new Set(node.secs.flatMap((s) => s.uses))].flatMap((id) => data.records.find((r) => r.id === id) ?? []);
  const main = records[0];   // the record the page is about: its sections name it first
  // the journey through this page (a quiet link down a lane is the lane's order, not a move)
  const legs = (end: 'a' | 'b') => data.edges.filter((e) => e[end] === node.id && !e.kind && !e.ghost).flatMap((e) => {
    const other = data.nodes.find((n) => n.id === (end === 'a' ? e.b : e.a));
    return other ? [{ id: e.id, verb: data.verbs.find((v) => v.edge === e.id)?.t[0], page: other }] : [];
  });
  const hueOf = (rec: string) => { const i = data.records.findIndex((r) => norm(r.id) === norm(rec)); return i < 0 ? undefined : HUES[i % HUES.length]; };
  // the steps the page's record goes through
  const flowOf = (rec: string) => model?.workflows.find((w) => w.kind === 'stateMachine' && norm(w.subject ?? '') === norm(rec));
  const flow = main && flowOf(main.id);
  const machine = flow ? machineOf(flow) : null;
  const here = (t: MachineTransition) => !me || whoOf(t, model?.roles ?? []).some((r) => r.name === me);
  const pick = (p: Picked) => onPick(picked?.id === p.id ? null : p);

  /** A step: its verb on its line (who takes it, when that is not this page's people; its rule and what it sets off, as labels), then where it leads. A step this page's people take is followed on; one that someone else takes shows where it leads and stops there. */
  const step = (t: MachineTransition) => {
    const id = `step:${t.action}`, raw = flow?.transitions?.find((x) => x.action === t.action), mine = here(t), takes = mine ? [] : whoOf(t, model?.roles ?? []);
    return (
      <li key={t.action} className="s-flow__out">
        <button type="button" className="s-flow__step" data-here={mine ? '' : undefined} aria-pressed={picked?.id === id} onClick={() => pick({ id, label: t.label })}>
          <span><b>{t.label}</b>{t.system ? <small>on its own</small> : takes.length > 0 && <small>{takes.map((r) => r.label).join(', ')}</small>}</span>
          {rulesOf(raw?.pre).map((n) => <em key={n} data-rule="">{n}</em>)}
          {afterOf(raw?.effects, model?.roles).map((n) => <em key={n}>{n}</em>)}
        </button>
        <i className="s-flow__arrow" aria-hidden="true" />
        {mine ? state(t.to) : (
          <div className="s-flow__node">
            <span className="s-flow__state" data-end={machine?.final.includes(t.to) ? '' : undefined}>{cap(words(t.to))}</span>
            {machine?.transitions.some((x) => x.from.includes(t.to)) && <i className="s-flow__on" {...tip('It goes on from here, on another page')} />}
          </div>
        )}
      </li>
    );
  };
  /** A state and what leaves it. A state is drawn once, where a step first reaches it; a later step to it names it again, dashed. */
  const drawn = new Set<string>();
  const state = (s: string): ReactNode => {
    if (drawn.has(s)) return <div className="s-flow__node"><span className="s-flow__state" data-again="">{cap(words(s))}</span></div>;
    drawn.add(s);
    const outs = machine?.transitions.filter((t) => t.from.includes(s)) ?? [];
    return (
      <div className="s-flow__node">
        <span className="s-flow__state" data-end={machine?.final.includes(s) ? '' : undefined}>{cap(words(s))}</span>
        {outs.length > 0 && <ul className="s-flow__outs">{outs.map(step)}</ul>}
      </div>
    );
  };
  /** What starts from a part: the steps Studio's closer look hangs on it, and what else it lets a person do. With no closer look, the steps this page's people can take hang on its main part. */
  const lead = node.secs.find((s) => ['list', 'table', 'form', 'cal'].includes(s.kind)) ?? node.secs[0];
  const flowsOf = (s: MapSection): ReactNode => {
    if (look.isLoading) return null;
    const part = closer?.parts[s.kind];
    const steps = (closer ? part?.steps?.flatMap((a) => machine?.transitions.find((t) => t.action === a) ?? []) : s === lead ? machine?.transitions.filter(here) : undefined) ?? [];
    const acts = part?.acts ?? [];
    if (!steps.length && !acts.length) return null;
    return (
      <ul className="s-flow__outs">
        {steps.map(step)}
        {acts.map((a) => {
          const id = `act:${s.id}:${a.label}`;
          return (
            <li key={id} className="s-flow__out">
              <button type="button" className="s-flow__step" data-here="" aria-pressed={picked?.id === id} onClick={() => pick({ id, label: a.label })}><span><b>{a.label}</b></span></button>
              <i className="s-flow__arrow" aria-hidden="true" />
              {machine?.states.includes(a.to) ? state(a.to) : <div className="s-flow__node"><span className="s-flow__state" data-end="">{a.to}</span></div>}
            </li>
          );
        })}
      </ul>
    );
  };

  /** What is open about a part (or, with none, about the page): its mark, and, when the mark is open, what the plan leaves open with the change that would settle it. */
  const asksOf = (kind?: string) => closer?.asks.filter((a) => a.on === kind) ?? [];
  const settled = (a: CloserAsk) => a.fixes.find((f) => asked.includes(f.say));
  const mark = (key: string, asks: CloserAsk[]) => {
    const left = asks.filter((a) => !settled(a)).length;
    return asks.length > 0 && (
      <button type="button" className="s-pg__q" data-done={left ? undefined : ''} aria-expanded={asking === key} aria-label={left ? `${left} to decide here` : 'Nothing left to decide here'} {...tip(left ? `${left} to decide` : 'Asked for')} onClick={() => setAsking(asking === key ? null : key)}>
        <Icon name={left ? 'question' : 'check'} size="sm" />{left > 1 && <span className="k-num">{left}</span>}
      </button>
    );
  };
  const notes = (key: string, asks: CloserAsk[]) => asking === key && (
    <div className="s-pg__asks" role="group" aria-label="To decide here">
      {asks.map((a) => {
        const sent = settled(a);
        return (
          <div key={a.q} className="s-pg__ask" data-asked={sent ? '' : undefined}>
            <p>{a.q}</p>
            {sent ? <span>Asked for: {sent.label}</span>
              : <span>{a.fixes.map((f) => <button key={f.say} type="button" className="k-btn k-btn--sm k-btn--primary" onClick={() => { setAsked((x) => [...x, f.say]); onSay(f.say); root.current?.focus({ preventScroll: true }); }}>{f.label}</button>)}</span>}
          </div>
        );
      })}
    </div>
  );

  /** A record's details as the model has them, by name (`starts_at` on the map is `startsAt` there). */
  const fieldsOf = (rec: string) => new Map(Object.entries(model?.entities.find((e) => norm(e.model) === norm(rec))?.fields ?? {}).map(([k, raw]): [string, FieldInfo] => [norm(k), fieldInfo(k, raw)]));
  /** What kind of thing a detail is, where that says something: the record it points to, a word, or the step it is at. Its choices are drawn under it. */
  const kindOf = (f: FieldInfo | undefined, col: string, rec: string): ReactNode =>
    f?.type === 'relation' ? <small><i className="s-pm__dot" style={hue(hueOf(f.target ?? ''))} />{data.records.find((x) => norm(x.id) === norm(f.target ?? ''))?.name ?? cap(words(f.target ?? ''))}</small>
    : f && KIND[f.type] ? <small>{KIND[f.type]}</small>
    : !f && norm(col) === 'status' && flowOf(rec) ? <small>the step it is at</small> : null;
  /** A page beside this one on the journey: its piece as the app's map has it (its head), on the line that joins them. Pressed, the camera is on that page. */
  const beside = (m: { id: string; verb?: string; page: MapNode }, before: boolean) => (
    <div key={m.id} className="s-pg__beside" data-before={before ? '' : undefined}>
      <button type="button" className="s-pg__stub" onClick={() => go(m.page.id)}><Icon name={m.page.icon} size="sm" className="s-pg__ico" /><span>{m.page.name}</span></button>
      <span className="s-pg__line" aria-hidden="true">{m.verb && <span className="s-pg__verb">{m.verb}</span>}</span>
    </div>
  );
  const own = asksOf(undefined), ownKey = `${node.id}/`;

  return (
    <div
      ref={root} className="s-pm" data-page={node.id} role="region" aria-label={`${node.name}, a page of the plan${minimized ? ', minimized' : ''}`} tabIndex={-1} data-instant={instant ? '' : undefined} data-min={minimized ? '' : undefined}
      onPointerDown={(e) => { if (asking && !(e.target as Element).closest('.s-pg__asks, .s-pg__q')) setAsking(null); }}   // a press anywhere else closes an open mark
    >
      {minimized && onMinimize && (
        <div className="s-pm__min">
          <Icon name={node.icon} size="sm" className="s-pg__ico" />
          <span>{node.name}</span>
          <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label={`Show the ${node.name} page`} onClick={() => onMinimize(false)} {...tip('Show the page')}><Icon name="arrows-out-simple" size="sm" /></button>
        </div>
      )}
      <div ref={plane} className="s-pm__plane">
        <div className="s-pm__ways">
          <button type="button" className="s-pm__way" onClick={close} {...tip('Back to the whole app', 'Esc')}><Icon name="arrows-in-simple" size="sm" />{data.name}</button>
          <span>
            <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label="The page before" {...tip(at > 0 ? order[at - 1].name : null, '←')} disabled={at <= 0} onClick={() => go(order[at - 1]?.id)}><Icon name="caret-left" size="sm" /></button>
            <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label="The next page" {...tip(at < order.length - 1 ? order[at + 1].name : null, '→')} disabled={at >= order.length - 1} onClick={() => go(order[at + 1]?.id)}><Icon name="caret-right" size="sm" /></button>
            {onMinimize && <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label="Minimize the page" {...tip('Minimize')} onClick={() => onMinimize(true)}><Icon name="minus" size="sm" /></button>}
          </span>
        </div>

        <div ref={board} key={node.id} className="s-pm__board s-pm__fade">
          <div ref={diagram} className="s-pg" data-keeps={records.length ? '' : undefined} style={{ '--before': legs('b').length } as CSSProperties}>
            {records.length > 0 && (
              <div className="s-pg__keeps">
                <h4 className="s-pm__lanename">{data.keeps[0]}</h4>
                {records.map((r) => {
                  const fields = fieldsOf(r.id);
                  return (
                    <details key={r.id} className="s-pm__rec" style={hue(hueOf(r.id))}>
                      <summary className="s-pm__rechead"><i className="s-pm__dot" /><b>{r.name}</b><small className="k-num">{r.cols.length}</small><Icon name="caret-down" size="sm" className="s-pm__caret" /></summary>
                      <div className="s-pm__fields">
                        {r.cols.map(([c]) => {
                          const f = fields.get(norm(words(c)));
                          return (
                            <span key={c} className="s-pm__field">
                              <span>{cap(words(c))}{kindOf(f, c, r.id)}</span>
                              {!!f?.values?.length && <span className="s-pm__choice">{f.values.map((v) => <u key={v}>{cap(words(v))}</u>)}</span>}
                            </span>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            )}

            <div className="s-pg__main">
              {legs('b').map((m) => beside(m, true))}
              <div className="s-pg__page">
                <div ref={big} className="s-pg__frame" aria-hidden="true" />
                <div className="s-pg__row" data-asking={asking === ownKey ? '' : undefined}>
                  <div className="s-pg__head" {...tip(an(node.sub))}>
                    <Icon name={node.icon} size="sm" className="s-pg__ico" />
                    <h3><span>{node.name}</span>{(lane || node.gate) && <small>{lane?.[0] ?? 'Staff'}</small>}</h3>
                    {mark(ownKey, own)}
                  </div>
                  <div className="s-pg__flows"><div className="s-pg__tree">{look.isLoading && <span className="s-pg__looking"><span className="k-live" aria-hidden="true" />Studio is taking a closer look</span>}{notes(ownKey, own)}</div></div>
                </div>
                {node.secs.map((s) => {
                  const k = PART[s.kind], asks = asksOf(s.kind), key = `${node.id}/${s.id}`;
                  return (
                    <div key={s.id} className="s-pg__row" data-asking={asking === key ? '' : undefined}>
                      <div className="s-pg__cell">
                        <button type="button" className="s-pg__block" aria-pressed={picked?.id === s.id} aria-label={`${k?.[0] ?? s.label?.[0] ?? cap(s.kind)}: ${an(s.tip[0])}`} onClick={() => pick({ id: s.id, label: k?.[1] ?? s.label?.[0] ?? s.tip[0] })}>
                          <b>{k?.[0] ?? s.label?.[0] ?? cap(s.kind)}</b>
                          <Ghost kind={s.kind} says={an(s.tip[0])} />
                        </button>
                        {mark(key, asks)}
                      </div>
                      <div className="s-pg__flows"><div className="s-pg__tree">{flowsOf(s)}{notes(key, asks)}</div></div>
                    </div>
                  );
                })}
              </div>
              {legs('a').map((m) => beside(m, false))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
