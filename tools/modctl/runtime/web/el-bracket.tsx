'use client';

/**
 * Kit element `bracket`: a knock-out tournament drawn from its match rows. Each row is one match: its `round` (1 is the
 * first), its `slot` (its place in the round, from 1), the two sides' names and scores, the winner, when it is played.
 * Matches that have no row yet are drawn as "to be decided", their sides filled in from the winners of the two
 * matches that feed them; a side with no name in the first round is a bye, and the other side goes through. The round
 * being played now (the first with a match still to play) is marked.
 *
 * Three looks (`variant`), each its own arrangement:
 *   tree      the classic bracket: rounds as columns left to right, elbow lines from each pair to the match they feed;
 *   mirrored  two halves that meet in the middle: the top half runs left to right, the bottom half right to left, the
 *             final between them;
 *   list      phone first: each round a section of match cards stacked down the page, no lines.
 * The tree and mirrored looks zoom (buttons, ctrl + wheel) and scroll; the arrow keys move between matches the way
 * the lines run (→ to the match a winner goes to, ← back to the first that fed it, ↑ ↓ within a round).
 */
import * as React from 'react';
import Link from 'next/link';
import { Check, Minus, Plus, Scan, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { formatDateTime } from './format';
import { t } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface BracketProps extends ElBase {
  source: ViewQuery;
  /** the int field holding a match's round (1 is the first) */
  round: string;
  /** the int field holding its place in the round (from 1) */
  slot: string;
  home?: (row: ViewRow) => React.ReactNode;
  away?: (row: ViewRow) => React.ReactNode;
  homeScore?: string;
  awayScore?: string;
  /** the winner's name (matched against the two sides); without it the higher score wins */
  winner?: (row: ViewRow) => React.ReactNode;
  /** a date or date-time field: when the match is played */
  at?: string;
  to?: (row: ViewRow) => string | undefined;
  /** how many rounds in all (default: worked out from the matches) */
  rounds?: number;
  label?: string;
  live?: number;
}

type Side = 'home' | 'away';
interface Match {
  key: string;
  round: number;
  index: number;
  row?: ViewRow;
  home: string;
  away: string;
  hs: string;
  as: string;
  win: Side | null;
  bye: boolean;
  when?: string;
}

const EL = 'bracket';
const W = 208;
const GAP_X = 44;
const GAP_Y = 18;
/** the most rounds drawn: 8 (256 entrants, 255 matches) */
const MAX_ROUNDS = 8;

const txt = (n: React.ReactNode) => (n === null || n === undefined || n === false ? '' : typeof n === 'string' || typeof n === 'number' ? String(n).trim() : '');
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

export function roundName(r: number, total: number): string {
  const left = total - r;
  if (left === 0) return t('el.bracket.final');
  if (left === 1) return t('el.bracket.semi');
  if (left === 2) return t('el.bracket.quarter');
  if (left <= 6) return t('el.bracket.roundOf', { n: 2 ** (left + 1) });
  return t('el.bracket.round', { n: r });
}

export function ElBracket(props: BracketProps) {
  const { v: _v, variant = 'tree', studio, parts, className, source, round, slot, home, away, homeScore, awayScore, winner, at, to, rounds: roundsProp, label, live } = props;
  const list = useViewList({ ...source, ...(live ? { live } : {}), limit: source.limit ?? 255 });
  const heading = label ?? t('el.bracket.label');

  // the matches, round by round, every slot filled (rows where there are rows, "to be decided" elsewhere)
  const { cols, total, current } = React.useMemo(() => {
    // a round is a whole number from 1; a bracket of more than MAX_ROUNDS rounds (256 entrants) isn't drawn, so a
    // stray number (round 91) can't ask for 2^90 boxes: those rows are left out
    const whole = (v: unknown) => { const n = num(v); return n !== null && Number.isInteger(n) ? n : null; };
    const valid = list.rows.filter((r) => { const rn = whole(r[round]); return rn !== null && rn >= 1 && rn <= MAX_ROUNDS && whole(r[slot]) !== null && whole(r[slot])! >= 0; });
    const zeroBased = valid.some((r) => num(r[slot]) === 0);
    const at0 = (r: ViewRow) => num(r[slot])! - (zeroBased ? 0 : 1);
    const maxRound = Math.max(0, ...valid.map((r) => num(r[round])!));
    const firstSlots = Math.max(1, ...valid.filter((r) => num(r[round]) === 1).map((r) => at0(r) + 1));
    const total = Math.min(MAX_ROUNDS, Math.max(Math.min(roundsProp ?? 0, MAX_ROUNDS), maxRound, Math.ceil(Math.log2(firstSlots)) + 1));
    const rows = valid.filter((r) => at0(r) < 2 ** (total - num(r[round])!));
    const byKey = new Map(rows.map((r) => [`${num(r[round])}:${at0(r)}`, r]));
    const cols: Match[][] = [];
    for (let r = 1; r <= total; r++) {
      const size = 2 ** (total - r);
      const col: Match[] = [];
      for (let i = 0; i < size; i++) {
        const row = byKey.get(`${r}:${i}`);
        const prev = cols[r - 2];
        const fed = (j: number) => {
          const m = prev?.[j];
          return m?.win ? (m.win === 'home' ? m.home : m.away) : '';
        };
        const h = (row && txt(home?.(row))) || fed(2 * i);
        const a = (row && txt(away?.(row))) || fed(2 * i + 1);
        const hsN = row && homeScore ? num(row[homeScore]) : null;
        const asN = row && awayScore ? num(row[awayScore]) : null;
        const named = row ? txt(winner?.(row)) : '';
        let win: Side | null = named ? (named === h ? 'home' : named === a ? 'away' : null) : null;
        if (!win && hsN !== null && asN !== null && hsN !== asN) win = hsN > asN ? 'home' : 'away';
        // a bye: one side and no other in the first round, unplayed; that side goes through
        const bye = r === 1 && !!h !== !!a && hsN === null && asN === null;
        if (bye && !win) win = h ? 'home' : 'away';
        const when = row && at && row[at] ? formatDateTime(row[at]) : undefined;
        col.push({ key: `${r}:${i}`, round: r, index: i, row, home: h, away: a, hs: hsN === null ? '' : String(hsN), as: asN === null ? '' : String(asN), win, bye, when });
      }
      cols.push(col);
    }
    const current = cols.findIndex((col) => col.some((m) => !m.win && m.home && m.away)) + 1 || 0;
    return { cols, total, current };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.rows, round, slot, homeScore, awayScore, at, roundsProp]);

  const champion = (() => {
    const f = cols[total - 1]?.[0];
    return f?.win ? (f.win === 'home' ? f.home : f.away) : '';
  })();

  const [focus, setFocus] = React.useState<string>('1:0');
  const [zoom, setZoom] = React.useState(1);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const mirrored = variant === 'mirrored' && total > 1;
  // the right half of a mirrored bracket: the second half of each round before the final
  const onRight = (m: { round: number; index: number }) => mirrored && m.round < total && m.index >= 2 ** (total - m.round) / 2;

  const matchLabel = (m: Match) => {
    const rn = roundName(m.round, total);
    const h = m.home || t('el.bracket.tbd');
    const a = m.away || (m.bye ? t('el.bracket.bye') : t('el.bracket.tbd'));
    const base = m.hs !== '' && m.as !== '' ? t('el.bracket.played', { round: rn, n: m.index + 1, home: h, away: a, homeScore: m.hs, awayScore: m.as }) : t('el.bracket.upcoming', { round: rn, n: m.index + 1, home: h, away: a });
    const won = m.win ? ` ${t('el.bracket.winner', { name: m.win === 'home' ? h : a })}` : '';
    return `${base}${won}${m.when ? `, ${m.when}` : ''}`;
  };

  const go = (key: string) => {
    setFocus(key);
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-match="${key}"]`)?.focus());
  };
  const onKey = (e: React.KeyboardEvent) => {
    const [r, i] = focus.split(':').map(Number);
    const size = (rr: number) => 2 ** (total - rr);
    let toward = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    // in a mirrored bracket's right half the lines run right to left
    if (toward && onRight({ round: r, index: i })) toward = -toward;
    if (toward && r === total && mirrored && e.key === 'ArrowRight') {
      // from the final, → goes into the right half's semi-final
      go(`${r - 1}:1`);
      e.preventDefault();
      return;
    }
    let next: string | null = null;
    if (toward === 1 && r < total) next = `${r + 1}:${Math.floor(i / 2)}`;
    else if (toward === -1 && r > 1) next = `${r - 1}:${r === total && mirrored ? 0 : i * 2}`;
    else if (e.key === 'ArrowDown') next = `${r}:${Math.min(size(r) - 1, i + 1)}`;
    else if (e.key === 'ArrowUp') next = `${r}:${Math.max(0, i - 1)}`;
    else if (e.key === 'Home') next = `${r}:0`;
    else if (e.key === 'End') next = `${r}:${size(r) - 1}`;
    else if ((e.key === '+' || e.key === '=') && variant !== 'list') setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)));
    else if (e.key === '-' && variant !== 'list') setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)));
    else return;
    e.preventDefault();
    if (next) go(next);
  };

  // the round being played comes into view
  React.useEffect(() => {
    if (!current || variant === 'list' || !scrollRef.current) return;
    const el = scrollRef.current.querySelector<HTMLElement>(`[data-match="${current}:0"]`);
    if (el && scrollRef.current.scrollWidth > scrollRef.current.clientWidth) scrollRef.current.scrollLeft = Math.max(0, el.offsetLeft * zoom - 24);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, variant, list.rows.length]);

  const rootCls = { ...part(EL, 'root', parts, cn('@container grid min-w-0 gap-3', className)), 'data-studio': studio };
  if (list.loading)
    return (
      <div data-variant={variant} aria-busy {...rootCls}>
        <span role="status" className="sr-only">
          {t('el.bracket.loading')}
        </span>
        <div className={cn('grid gap-4', variant === 'list' ? 'grid-cols-1' : 'grid-cols-3')}>
          {Array.from({ length: 3 }, (_, c) => (
            <div key={c} className="grid content-around gap-3">
              {Array.from({ length: variant === 'list' ? 2 : 4 >> c }, (_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  if (list.error)
    return (
      <div data-variant={variant} {...rootCls}>
        <p role="alert" {...part(EL, 'error', parts, 'rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground')}>
          {t('el.bracket.error')}
        </p>
      </div>
    );
  if (!list.rows.length)
    return (
      <div data-variant={variant} {...rootCls}>
        <div {...part(EL, 'empty', parts, 'grid justify-items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center')}>
          <Trophy aria-hidden className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('el.bracket.empty')}</p>
        </div>
      </div>
    );

  const sideLine = (m: Match, side: Side) => {
    const name = side === 'home' ? m.home : m.away;
    const score = side === 'home' ? m.hs : m.as;
    const won = m.win === side;
    const lost = !!m.win && !won;
    return (
      <span
        {...part(
          EL,
          'side',
          parts,
          cn('flex min-w-0 items-center gap-2 px-2.5 py-1.5', won && 'bg-[var(--sel,var(--foreground))]/10 font-semibold text-foreground', lost && 'text-muted-foreground', !m.win && 'text-foreground'),
          won ? 'won' : lost ? 'lost' : undefined,
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate text-sm', !name && 'italic text-muted-foreground')}>{name || (m.bye ? t('el.bracket.bye') : t('el.bracket.tbd'))}</span>
        {won ? <Check aria-hidden className="size-3.5 shrink-0 text-[var(--sel,var(--foreground))]" /> : null}
        <span {...part(EL, 'score', parts, cn('w-6 shrink-0 text-end text-sm tabular-nums', won ? 'font-bold' : ''))}>{score}</span>
      </span>
    );
  };

  const card = (m: Match, style?: React.CSSProperties) => {
    const href = m.row ? to?.(m.row) : undefined;
    const now = m.round === current && !m.win && !!m.home && !!m.away;
    const common = {
      'data-match': m.key,
      tabIndex: focus === m.key ? 0 : -1,
      'aria-label': matchLabel(m),
      onFocus: () => setFocus(m.key),
      style,
      ...part(
        EL,
        'match',
        parts,
        cn(
          'block overflow-hidden rounded-lg border bg-card text-start shadow-sm outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
          now ? 'border-primary ring-1 ring-primary/40' : 'border-border',
          !m.row && !m.home && !m.away && 'border-dashed bg-muted/30 shadow-none',
          href && 'hover:shadow-md',
          variant !== 'list' && 'absolute',
        ),
        m.win ? 'played' : now ? 'current' : m.row ? 'upcoming' : 'open',
      ),
    };
    const body = (
      <>
        {m.when ? <span {...part(EL, 'when', parts, 'block truncate border-b border-border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground')}>{m.when}</span> : null}
        <span aria-hidden className="block divide-y divide-border">
          {sideLine(m, 'home')}
          {sideLine(m, 'away')}
        </span>
      </>
    );
    return href ? (
      <Link key={m.key} href={href} {...common}>
        {body}
      </Link>
    ) : (
      <div key={m.key} role="group" {...common}>
        {body}
      </div>
    );
  };

  const toolbar =
    variant === 'list' ? null : (
      <div {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center justify-between gap-2')}>
        <p {...part(EL, 'title', parts, 'text-sm font-semibold text-foreground')}>{heading}</p>
        <div role="group" aria-label={t('el.bracket.zoom')} {...part(EL, 'zoom', parts, 'inline-flex overflow-hidden rounded-lg border border-border bg-card')}>
          {[
            { on: () => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))), label: t('el.bracket.zoomOut'), Icon: Minus, off: zoom <= 0.5 },
            { on: () => setZoom(1), label: t('el.bracket.zoomReset'), Icon: Scan, off: zoom === 1 },
            { on: () => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2))), label: t('el.bracket.zoomIn'), Icon: Plus, off: zoom >= 1.5 },
          ].map(({ on, label: l, Icon, off }) => (
            <button key={l} type="button" onClick={on} disabled={off} aria-label={l} title={l} className="inline-flex size-9 items-center justify-center text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-40">
              <Icon aria-hidden className="size-4" />
            </button>
          ))}
        </div>
      </div>
    );

  const say = (
    <p className="sr-only" aria-live="polite">
      {champion ? t('el.bracket.champion', { name: champion }) : ''}
    </p>
  );

  if (variant === 'list')
    return (
      <div ref={rootRef} data-variant={variant} role="region" aria-label={heading} onKeyDown={onKey} {...rootCls}>
        {cols.map((col, c) => {
          const r = c + 1;
          return (
            <section key={r} aria-labelledby={`${EL}-${r}`} {...part(EL, 'round', parts, 'grid gap-2', r === current ? 'current' : r < current || !current ? 'done' : 'later')}>
              <h3 id={`${EL}-${r}`} {...part(EL, 'roundTitle', parts, 'flex items-center gap-2 text-sm font-semibold text-foreground')}>
                {roundName(r, total)}
                {r === current ? <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">{t('el.bracket.current')}</span> : null}
              </h3>
              <ol className="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-4">
                {col.map((m) => (
                  <li key={m.key}>{card(m)}</li>
                ))}
              </ol>
            </section>
          );
        })}
        {champion ? (
          <p {...part(EL, 'champion', parts, 'flex items-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground')}>
            <Trophy aria-hidden className="size-4" />
            {t('el.bracket.champion', { name: champion })}
          </p>
        ) : null}
        {say}
      </div>
    );

  // tree and mirrored: every match placed; a later match sits midway between the two that feed it
  const cardH = at ? 86 : 64;
  const half = mirrored ? 2 : 1;
  const firstCount = Math.max(1, (cols[0]?.length ?? 1) / half);
  const height = firstCount * (cardH + GAP_Y) - GAP_Y + 28;
  const colsShown = mirrored ? 2 * total - 1 : total;
  const width = colsShown * W + (colsShown - 1) * GAP_X;
  const yOf = new Map<string, number>();
  for (const col of cols)
    for (const m of col) {
      const local = mirrored && m.round < total ? m.index % (col.length / 2) : m.index;
      const y =
        m.round === 1 ? local * (cardH + GAP_Y) : m.round === total && mirrored ? yOf.get(`${m.round - 1}:0`)! : (yOf.get(`${m.round - 1}:${m.index * 2}`)! + yOf.get(`${m.round - 1}:${m.index * 2 + 1}`)!) / 2;
      yOf.set(m.key, y);
    }
  const xOf = (m: { round: number; index: number }) => {
    if (!mirrored) return (m.round - 1) * (W + GAP_X);
    if (m.round === total) return (total - 1) * (W + GAP_X);
    return (onRight(m) ? 2 * total - 1 - m.round : m.round - 1) * (W + GAP_X);
  };
  const lines: string[] = [];
  for (const col of cols)
    for (const m of col) {
      if (m.round === total) continue;
      const next = { round: m.round + 1, index: Math.floor(m.index / 2) };
      const right = onRight(m);
      // lines leave a card on the side facing the final and reach the next card's near side
      const x1 = xOf(m) + (right ? 0 : W);
      const x2 = xOf(next) + (right ? W : 0);
      const y1 = yOf.get(m.key)! + 28 + cardH / 2;
      const y2 = yOf.get(`${next.round}:${next.index}`)! + 28 + cardH / 2;
      lines.push(`M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`);
    }
  const heads = mirrored ? [...Array.from({ length: total }, (_, c) => c + 1), ...Array.from({ length: total - 1 }, (_, c) => total - 1 - c)] : Array.from({ length: total }, (_, c) => c + 1);

  return (
    <div ref={rootRef} data-variant={variant} {...rootCls}>
      {toolbar}
      <div
        ref={scrollRef}
        role="region"
        aria-label={heading}
        onKeyDown={onKey}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          setZoom((z) => Math.min(1.5, Math.max(0.5, +(z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
        }}
        {...part(EL, 'frame', parts, 'max-h-[80vh] overflow-auto overscroll-contain rounded-lg border border-border bg-background p-3 [scrollbar-width:thin]')}
      >
        <div style={{ width: width * zoom, height: height * zoom }} className="relative">
          <div className="absolute start-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${zoom})` }}>
            {heads.map((r, c) => (
              <p
                key={`${r}-${c}`}
                {...part(EL, 'roundTitle', parts, cn('absolute top-0 truncate text-xs font-semibold uppercase tracking-wide', r === current ? 'text-primary' : 'text-muted-foreground'), r === current ? 'current' : undefined)}
                style={{ left: c * (W + GAP_X), width: W, textAlign: mirrored && r === total ? 'center' : undefined }}
              >
                {roundName(r, total)}
              </p>
            ))}
            <svg aria-hidden {...part(EL, 'lines', parts, 'pointer-events-none absolute inset-0 text-border')} width={width} height={height}>
              {lines.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
              ))}
            </svg>
            {cols.map((col, c) => (
              <div key={c} role="list" aria-label={roundName(c + 1, total)} {...part(EL, 'round', parts, 'contents', c + 1 === current ? 'current' : undefined)}>
                {col.map((m) => (
                  <div key={m.key} role="listitem" className="contents">
                    {card(m, { left: xOf(m), top: yOf.get(m.key)! + 28, width: W, height: cardH })}
                  </div>
                ))}
              </div>
            ))}
            {champion ? (
              <p
                {...part(EL, 'champion', parts, 'absolute inline-flex items-center justify-center gap-1.5 truncate rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground')}
                style={{ left: xOf({ round: total, index: 0 }), width: W, top: yOf.get(`${total}:0`)! + 28 + cardH + 10 }}
              >
                <Trophy aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">{champion}</span>
              </p>
            ) : null}
          </div>
        </div>
      </div>
      {say}
    </div>
  );
}
