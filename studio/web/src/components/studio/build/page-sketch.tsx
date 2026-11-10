'use client';

/** A page as the Build map draws it in its node (PageMini, below), and the app's typefaces loaded for it. */
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { formFields, type MapData, type MapNode, type MapRecord, type MapSection, type RecordRow } from 'studio-shared';
import { cn } from '@/lib/utils';
import './page-sketch.css';

/** Loads a Google font family once per page (only the app's two typefaces are ever asked for). */
const loaded = new Set<string>();
export function useGoogleFonts(families: (string | undefined)[]) {
  const key = families.filter(Boolean).join('|');
  useEffect(() => {
    for (const f of key.split('|').filter(Boolean)) {
      if (loaded.has(f)) continue;
      loaded.add(f);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, '+')}&display=swap`;
      document.head.appendChild(link);
    }
  }, [key]);
}

/* =====================================================================
   A page drawn small for its node on the Build map (studio/design/screens/assets/build-pages.js): the app's own page, in its
   look (the map's --a-* variables, which the node wears), at a design width of 288px that the slot scales. Its parts are the
   plan's: the top (the app bar and the title), then the sections in the plan's grid areas, each drawn by kind with the seed's
   example rows and counts. A part is raw (the plan, dashed, its label), hot (being written: the ember edge), in, failed (the
   danger edge and a warning by its label), or plan (the plan before anything is written, drawn by kind in the app's look with
   bars where the words will be: Home's plan-ready tile). Sign in, the gate, is one strip. Markup is phrasing content only: a node is a button.
   Classes: s-build-* (page-sketch.css).
   ===================================================================== */
export type MiniPart = 'in' | 'hot' | 'raw' | 'failed' | 'plan';
/** What a page is drawn from beyond its node: the app's name, the map (its lanes, menus and records), who is signed in per lane and the gate's email (`miniWho`, or a tile's picture). */
export type MiniCtx = { app: string; data: MapData; me: Record<number, string>; email: string; tech: boolean };

const SK = [[64, 40], [52, 72], [70, 46], [58, 64]];
const COMPACT = new Set(['nums', 'chips', 'search']);
const ON = /^(PAID|DONE|SEEN|COMPLETE|COMPLETED|ACTIVE|CHECKED_IN|APPROVED|LIVE)$/;
const enumy = (v: string) => /^[A-Z][A-Z_]+$/.test(v);
const timey = (v: string) => /\d/.test(v) && v.length <= 12;
const words = (v: string) => (enumy(v) ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') : v);
/** The time in a value ("Tue 10:30" → "10:30"): the list's time column is a clock's width. */
const clock = (v: string) => v.match(/\d{1,2}:\d{2}/)?.[0] ?? v;
const initials = (v: string) => v.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

const Pill = ({ v }: { v: string }) => <em className="s-build-pill" data-k={ON.test(v) ? 'on' : undefined}>{words(v)}</em>;
/** The initials in a drawing of a page (an avatar, in the app's own two colours, a few pixels high): a picture; the name beside it is what is read. */
const Av = ({ v }: { v: string }) => <i className="s-build-av" aria-hidden="true">{initials(v)}</i>;

/** A record's example row in a list: a time first when it leads with one, a status as a badge. */
function Row({ r, i }: { r: RecordRow; i: number }) {
  const [, who, detail] = r, style = { '--i': i } as CSSProperties;
  if (timey(who)) return <span className="s-build-row" style={style}><time>{clock(who)}</time><Av v={detail} /><span className="s-build-nm">{detail}</span><span /></span>;
  if (enumy(who)) return <span className="s-build-row s-build-row--sm" style={style}><span /><span className="s-build-nm">{detail}</span><Pill v={who} /></span>;
  return <span className="s-build-row s-build-row--sm" style={style}><Av v={who} /><span className="s-build-nm">{who}</span>{enumy(detail) ? <Pill v={detail} /> : <span className="s-build-end">{detail}</span>}</span>;
}

/** The rest of a record's rows (the seed shows a few of its `n`): quiet lines, as a list goes on past what is read. */
const MORE = 8;
const More = ({ rec, shown }: { rec?: MapRecord; shown: number }) => (
  <>{Array.from({ length: Math.max(0, Math.min(rec?.n ?? 0, MORE) - shown) }, (_, i) => <span key={i} className="s-build-row s-build-row--more" style={{ '--i': shown + i } as CSSProperties}><i /><i /></span>)}</>
);

function Card({ head, n, children, table }: { head: string; n?: number; children: ReactNode; table?: boolean }) {
  return (
    <span className={cn('s-build-card', table && 's-build-card--table')}>
      <span className="s-build-ch"><b>{head}</b>{n != null && <small>{n}</small>}</span>
      <span className="s-build-rows">{children}</span>
    </span>
  );
}

/** A record's example rows; none when its rows are its details (a page draws no column or type as a value). */
const examples = (r?: MapRecord) => (r && !r.details ? r.rows : []);

/** A section's UI, by kind, from the records it shows. */
function SectionUI({ s, node, recs, ctx, gate }: { s: MapSection; node: MapNode; recs: MapRecord[]; ctx: MiniCtx; gate: boolean }) {
  const rec = recs[0], rows = examples(rec), label = s.label?.[0] ?? rec?.name ?? '';
  switch (s.kind) {
    case 'nums': {
      const tiles = recs.length ? recs.map((r) => [r.name, String(r.n)]) : (s.nums ?? ['–', '–']).map((v) => ['', v]);
      return <span className="s-build-stats">{tiles.slice(0, Math.max(2, s.nums?.length ?? 3)).map(([k, v], i) => <span key={i} className="s-build-stat" style={{ '--i': i } as CSSProperties}><small>{k}</small><b>{v}</b></span>)}</span>;
    }
    case 'list':
      return <Card head={label} n={rec?.n}>{rows.map((r, i) => <Row key={i} r={r} i={i} />)}<More rec={rec} shown={rows.length} /></Card>;
    case 'table': {
      // a status leads the row (an invoice is its status and amount): the amount first, the status as a badge last
      const [h0, h1] = rec?.heads ?? [label, ''], status = !!rows[0] && enumy(rows[0][1]);
      return (
        <Card head="" table>
          <span className="s-build-row s-build-row--head"><span className="s-build-nm">{status ? h1 : h0}</span><span className="s-build-c">{status ? '' : h1}</span><span className="s-build-c s-build-c--n">{status ? h0 : ''}</span></span>
          {rows.map(([, who, detail], i) => (
            <span key={i} className="s-build-row s-build-row--table" style={{ '--i': i } as CSSProperties}>
              {status ? <><span className="s-build-nm">{detail}</span><span /><span className="s-build-c s-build-c--n"><Pill v={who} /></span></> : <>
                <span className="s-build-who">{!timey(who) && <Av v={who} />}<span className="s-build-nm">{who}</span></span>
                {enumy(detail) ? <><span /><span className="s-build-c s-build-c--n"><Pill v={detail} /></span></> : <><span className="s-build-c">{detail}</span><span /></>}
              </>}
            </span>
          ))}
          <More rec={rec} shown={rows.length} />
        </Card>
      );
    }
    case 'cal': {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
      return (
        <span className="s-build-week">
          {days.map((d, i) => (
            <span key={d} className="s-build-day" style={{ '--i': i } as CSSProperties} data-today={i === 1 ? '' : undefined}>
              <b>{d}</b>{rows.filter((_, j) => j % days.length === i).map(([, who, detail], j) => <span key={j} className="s-build-slot">{timey(who) ? <><time>{who}</time>{detail}</> : who}</span>)}
            </span>
          ))}
        </span>
      );
    }
    case 'chips': {
      const by = [...recs].sort((a, b) => a.n - b.n).find((r) => examples(r).length && !timey(r.rows[0][1]));
      const chips = by ? by.rows.map((r) => r[1]) : [label];
      return <span className="s-build-chips">{chips.map((c, i) => <i key={i} style={{ '--i': i } as CSSProperties} data-on={i ? undefined : ''}>{words(c)}</i>)}</span>;
    }
    case 'times': {
      const times = ['09:00', '09:30', '10:00', '11:15', '12:00', '13:30', '14:00', '15:45', '16:30', '17:15'];
      return <span className="s-build-card s-build-times"><span className="s-build-ch"><b>{label}</b></span><span className="s-build-tgrid">{times.map((x, i) => <i key={x} style={{ '--i': i } as CSSProperties} data-on={i === 3 ? '' : undefined} data-off={i % 3 === 1 ? '' : undefined}>{x}</i>)}</span></span>;
    }
    case 'search':
      return <span className="s-build-search"><i className="s-build-glass" />{s.tip[0]}</span>;
    case 'form': {
      if (gate) return <span className="s-build-login"><Field k="Email" v={ctx.email} /><Field k="Password" v="••••••••••" /><i className="s-build-btn">Sign in</i></span>;
      // its record's details (fields.ts): two with room for a line, all of them with room for a card (fitMini's data-tall)
      return (
        <span className="s-build-form">
          {formFields(rec).map(([k, v]) => <Field key={k} k={k} v={v} />)}
          <i className="s-build-btn">{publicLane(ctx.data, node) ? node.name : 'Save'}</i>
        </span>
      );
    }
    case 'rec': {
      const [, who, detail] = rows[0] ?? ['', label, ''];
      return <span className="s-build-record"><Av v={who} /><span className="s-build-nm">{who}<small>{detail}</small></span><span className="s-build-facts">{recs.slice(0, 3).map((r) => <span key={r.id}><small>{r.name}</small>{r.n}</span>)}</span></span>;
    }
    default:   // a website's sections (Task 14 draws them): the plan's words in the app's look
      return <Card head={label}><span className="s-build-row s-build-row--sm"><span /><span className="s-build-nm">{s.tip[0]}</span><span /></span></Card>;
  }
}
const Field = ({ k, v }: { k: string; v: string }) => <span className="s-build-field"><small>{k}</small><span>{v}</span></span>;
/** A lane outside the gate's (people who don't sign in): its pages are the public site's. */
const publicLane = (d: MapData, n: MapNode) => !!d.gate && n.lane != null && (n.lane < d.gate.from || n.lane > d.gate.to);

/** The top of the page: the app's bar (its name, the menu of the pages in this role's lane, who is signed in), then the title and what the page is for. */
function TopUI({ node, ctx, gate }: { node: MapNode; ctx: MiniCtx; gate: boolean }) {
  if (gate) return <span className="s-build-gatebrand"><b className="s-build-brand">{ctx.app}</b></span>;
  const menu = ctx.data.nodes.filter((n) => !n.gate && n.lane === node.lane).sort((a, b) => (a.col ?? 0) - (b.col ?? 0));
  const pub = publicLane(ctx.data, node);
  return (
    <>
      <span className="s-build-bar">
        <b className="s-build-brand">{ctx.app}</b>
        <span className="s-build-links">{menu.map((n) => <i key={n.id} data-on={n.id === node.id ? '' : undefined}>{n.name}</i>)}</span>
        {!pub && node.lane != null && ctx.me[node.lane] && <i className="s-build-me" aria-hidden="true">{ctx.me[node.lane]}</i>}
      </span>
      <span className={pub ? 's-build-hero' : 's-build-title'}>
        {pub ? <><b>{node.name}</b><small>{node.sub}</small></> : <span className="s-build-title__t"><b>{node.name}</b><small>{node.sub}</small></span>}
      </span>
    </>
  );
}

/**
 * A part as the plan has it, before anything is written (home-tiles.css `.s-home-m--plan`): drawn by kind in the app's look, bars
 * where its words will be, a pill where its button will be, a crossed box where its picture will be.
 */
function Skel({ s }: { s: MapSection }) {
  const bar = (w?: number, k?: 'h') => <i className={k} style={w ? { width: `${w}%` } : undefined} />;
  const copy = (pill: boolean) => <span className="s-sk-copy">{bar(0, 'h')}{bar(64, 'h')}{bar(86)}{bar(58)}{pill && <u />}</span>;
  const kind = s.kind;
  return (
    <span className={cn('s-sk', `s-sk--${kind}`)} aria-hidden="true">
      {kind === 'hero' ? <>{copy(true)}<span className="s-sk-img" /></>
        : kind === 'story' ? <>{copy(false)}<span className="s-sk-img" /></>
        : kind === 'band' ? <>{bar(34)}{bar(22)}</>
        : kind === 'cards' || kind === 'shop' ? [0, 1, 2].map((k) => <span key={k} className="s-sk-card"><span className="s-sk-img" />{bar(0)}{bar(48)}</span>)
        : kind === 'nums' ? Array.from({ length: Math.max(2, s.nums?.length ?? 3) }, (_, k) => <span key={k} className="s-sk-stat">{bar(40)}{bar(70, 'h')}</span>)
        : kind === 'list' || kind === 'table' ? Array.from({ length: 4 }, (_, k) => <span key={k} className="s-sk-row">{bar(k % 2 ? 38 : 52)}{bar(14)}</span>)
        : kind === 'cal' ? [0, 1, 2, 3, 4].map((k) => <span key={k} className="s-sk-day">{bar(60)}<span className="s-sk-slot" data-n={k % 3} /></span>)
        : kind === 'chips' ? [0, 1, 2, 3].map((k) => <span key={k} className="s-sk-pill" data-on={k ? undefined : ''} />)
        : kind === 'times' ? Array.from({ length: 10 }, (_, k) => <span key={k} className="s-sk-pill" data-on={k === 3 ? '' : undefined} />)
        : kind === 'search' ? <span className="s-sk-field">{bar(30)}</span>
        : kind === 'form' ? <>{[0, 1].map((k) => <span key={k} className="s-sk-field">{bar(k ? 52 : 36)}</span>)}<u /></>
        : kind === 'rec' ? <><span className="s-sk-av" /><span className="s-sk-copy">{bar(46, 'h')}{bar(30)}</span></>
        : kind === 'map' ? <span className="s-sk-img" />
        : kind === 'ticker' ? [0, 1, 2, 3, 4].map((k) => <span key={k}>{bar(0)}</span>)
        : <>{bar(0)}{bar(82)}{bar(60)}</>}
    </span>
  );
}

/** The top of a planned page: a website's nav (its name, the links and the call to action its plan has), an app's bar and its page's name over a line. */
function PlanTop({ node, ctx, gate }: { node: MapNode; ctx: MiniCtx; gate: boolean }) {
  if (gate) return <span className="s-build-gatebrand"><b className="s-build-brand">{ctx.app}</b></span>;
  const site = ctx.data.layout === 'tree', nav = ctx.data.nav;
  const menu = ctx.data.nodes.filter((n) => !n.gate && n.lane === node.lane).sort((a, b) => (a.col ?? 0) - (b.col ?? 0)).map((n) => n.name);
  const links = site && nav ? nav.links : menu;
  return (
    <>
      <span className="s-build-bar s-sk-nav">
        <b className="s-build-brand">{ctx.app}</b>
        <span className="s-build-links">{links.map((l, i) => <i key={i} data-on={!site && l === node.name ? '' : undefined}>{l}</i>)}</span>
        {site ? nav?.cta && <u className="s-sk-cta">{nav.cta}</u> : node.lane != null && ctx.me[node.lane] && <i className="s-build-me" aria-hidden="true">{ctx.me[node.lane]}</i>}
      </span>
      {!site && <span className="s-build-title"><span className="s-build-title__t"><b>{node.name}</b><i className="s-sk-line" /></span></span>}
    </>
  );
}

/** A part's plan underneath, dashed: its label in words you can read, and a sketch of what goes there. */
function Raw({ s, i, tech }: { s?: MapSection; i: number; tech: boolean }) {
  if (!s) return <span className="s-build-raw" aria-hidden="true"><i style={{ '--w': '38%' } as CSSProperties} /><i style={{ '--w': '62%' } as CSSProperties} /></span>;
  if (s.kind === 'nums') return <span className="s-build-raw s-build-raw--nums" aria-hidden="true">{(s.nums ?? ['', '']).map((_, j) => <i key={j} />)}</span>;
  const sk = SK[i % SK.length];
  return (
    <span className="s-build-raw" aria-hidden="true">
      <span className="s-build-raw__l"><span className="s-build-raw__t" data-trunc>{s.label?.[tech ? 1 : 0] ?? ''}</span><svg className="k-i s-build-raw__x" aria-hidden="true"><use href="#ph-warning" /></svg></span>
      <i style={{ '--w': `${sk[0]}%` } as CSSProperties} /><i style={{ '--w': `${sk[1]}%` } as CSSProperties} />
    </span>
  );
}

/** The grid rows of a node's areas: a row of counts, filters or a search takes its own height, the rest share the room. */
function rowsOf(node: MapNode, planned: boolean) {
  const rows = [...(node.areas ?? '').matchAll(/"([^"]*)"/g)].map((m) => m[1].trim().split(/\s+/)[0]);
  const kind = (id: string) => node.secs.find((s) => s.id === id)?.kind ?? '';
  // a planned page: a hero is the tall part, a band takes what its two bars need
  return rows.map((id) => (COMPACT.has(kind(id)) || (planned && kind(id) === 'band') ? 'auto' : planned && kind(id) === 'hero' ? 'minmax(0, 1.7fr)' : 'minmax(0, 1fr)')).join(' ');
}

/** A page of the app, drawn small: `parts[0]` is its top, `parts[i + 1]` its section i. */
export function PageMini({ node, parts, ctx }: { node: MapNode; parts: MiniPart[]; ctx: MiniCtx }) {
  const gate = !!node.gate, part = (i: number) => parts[i] ?? 'raw';
  const recs = (s: MapSection) => s.uses.flatMap((u) => ctx.data.records.filter((r) => r.id === u));
  const planned = parts[0] === 'plan';
  const grid = !gate && node.areas ? { gridTemplateAreas: node.areas, gridTemplateRows: rowsOf(node, planned) } : undefined;
  return (
    <span className={cn('s-build-page', gate && 's-build-page--gate')} data-page={node.id}>
      <span className="s-build-part s-build-top" data-p="0" data-b={part(0)}>
        {part(0) === 'plan' ? <PlanTop node={node} ctx={ctx} gate={gate} /> : <>
          <Raw i={0} tech={ctx.tech} />
          <span className="s-build-ui"><TopUI node={node} ctx={ctx} gate={gate} /></span>
        </>}
      </span>
      <span className="s-build-grid" style={grid}>
        {node.secs.map((s, i) => (
          <span key={s.id} className="s-build-part" data-p={i + 1} data-sec={s.id} data-kind={s.kind} data-b={part(i + 1)} style={grid ? { gridArea: s.id } : undefined}>
            {part(i + 1) === 'plan' ? <Skel s={s} /> : <>
              <Raw s={s} i={i} tech={ctx.tech} />
              <span className="s-build-ui"><SectionUI s={s} node={node} recs={recs(s)} ctx={ctx} gate={gate} /></span>
            </>}
          </span>
        ))}
      </span>
    </span>
  );
}

/** A page's design width, and the gate's design height (its strip is scaled by its height). */
const DW = 288, GATE_H = 36;

/**
 * Scales the page in a slot to fill it (build-pages.js fit()); a page that doesn't fit drops its title row, then its bar; a
 * part shows its plan's words only where they fit. `max`: the largest scale (a wide slot gets a wider page, not bigger type).
 * `tile`: a Home tile lays the page out at its own design width (`dw`) and height (`h`), taller than the window shows, and the
 * window crops below, as home-tiles.css draws a page at 640px and shows its top.
 */
export function fitMini(slot: HTMLElement, max = Infinity, tile?: { dw: number; h: number }) {
  const pg = slot.querySelector<HTMLElement>(':scope > .s-build-page');
  const cw = slot.clientWidth, ch = slot.clientHeight;   // what the slot is (a page inside it is absolute: it never changes the slot's size) is read before anything is written
  if (!pg || !cw || !ch) return;   // not laid out yet: the next resize fits it
  const gate = pg.classList.contains('s-build-page--gate'), s = gate ? ch / GATE_H : Math.min(max, cw / (tile?.dw ?? DW));
  slot.style.setProperty('--mini-s', s.toFixed(4));
  if (tile) slot.style.setProperty('--mini-h', `${tile.h}px`); else slot.style.removeProperty('--mini-h');
  const h = tile?.h ?? ch / s;
  const over = () => {   // it overflows, or a part spills onto the next one
    if (pg.scrollHeight > pg.clientHeight + 1) return true;
    const ps = [...pg.querySelectorAll<HTMLElement>('.s-build-grid > .s-build-part')].map((p) => [p.offsetLeft, p.offsetTop, p.offsetLeft + p.offsetWidth, p.offsetTop + p.offsetHeight]);
    return ps.some((a, i) => ps.some((b, j) => j > i && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1));
  };
  // Every read waits for the writes that change what it reads, and no write is made that changes nothing: a page already fitted is read once and written not at all.
  // Short and tiny are judged on the page as it is drawn at its base, so a page that has them is put back to it first (one layout for all the reads).
  if (pg.hasAttribute('data-short') || pg.hasAttribute('data-tiny')) { pg.removeAttribute('data-short'); pg.removeAttribute('data-tiny'); }
  const short = !gate && (h < 140 || over());
  if (short) pg.setAttribute('data-short', '');
  if (!gate && (h < 96 || (short && over()))) pg.setAttribute('data-tiny', '');   // (not short: nothing was written since the first reading, it would say the same)
  pg.toggleAttribute('data-narrow', gate && cw / s < 420);
  // the parts: every height is read, then every change is made; a change can move the others, so they are read again (a pass that changes nothing ends it)
  const parts = [...pg.querySelectorAll<HTMLElement>('.s-build-part')];
  for (let pass = 0; pass < 3; pass++) {
    const hs = parts.map((p) => p.getBoundingClientRect().height);
    let moved = false;
    parts.forEach((p, i) => {
      const ph = hs[i], f = ph >= 32 ? '' : ph >= 13.5 ? 'mid' : 'low';
      if ((p.getAttribute('data-fit') ?? '') !== f) { moved = true; if (f) p.setAttribute('data-fit', f); else p.removeAttribute('data-fit'); }
      if (p.hasAttribute('data-tall') !== ph / s >= 64) { moved = true; p.toggleAttribute('data-tall'); }   // room for a form's fields one under another
    });
    if (!moved) break;
  }
}
