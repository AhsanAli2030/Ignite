'use client';

/**
 * The crew on a board of its own (mock mode only; page.tsx): tiles for pages in an area's column, the crew standing on them (CrewLayer), and buttons to
 * bring members in, move them, finish them, fail them or stop them all, to fill the board (1, 5, 12, 16: past `max` the rest are a "+N"), to put two on
 * one tile, and to draw them as Cinder. "Play a build" runs a made-up build through `crewOf` (lib/studio/theater/crew.ts): mappers, then writers page by
 * page, a fixer now and then. The corner says how fast the page draws (its frames, from requestAnimationFrame) and what the crew costs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuildPage, BuildState } from '@/components/studio/build/build-state';
import { CrewLayer } from '@/components/studio/characters/crew-layer';
import type { Crew, CrewExit } from '@/components/studio/characters/crew';
import type { Track } from '@/lib/studio/theater/agents';
import { crewOf, type CrewMember } from '@/lib/studio/theater/crew';

type Area = { key: string; title: string; pages: { id: string; title: string; path: string }[] };
const AREAS: Area[] = [
  { key: 'public', title: 'Public site', pages: ['Home', 'Pricing', 'Classes', 'Class', 'Book a class', 'Contact'].map((t, i) => ({ id: `pub-${i}`, title: t, path: `/${i ? t.toLowerCase().replace(/ /g, '-') : ''}` })) },
  { key: 'member', title: 'Member area', pages: ['My bookings', 'Booking', 'Membership', 'Invoices', 'Invoice', 'Profile'].map((t, i) => ({ id: `mem-${i}`, title: t, path: `/me/${t.toLowerCase().replace(/ /g, '-')}` })) },
  { key: 'staff', title: 'Staff console', pages: ['Today', 'Schedule', 'Members', 'Member', 'Payments', 'Reports'].map((t, i) => ({ id: `stf-${i}`, title: t, path: `/staff/${t.toLowerCase()}` })) },
];
const PAGES = AREAS.flatMap((a) => a.pages.map((p) => ({ ...p, surface: a.key })));
const titleOf = (id: string) => PAGES.find((p) => p.id === id)?.title ?? id;
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** A member made by hand: a writer, a fixer or a mapper on a page. */
function member(kind: CrewMember['kind'], n: number, page: string): CrewMember {
  const t = titleOf(page);
  if (kind === 'writer') return { id: `lab:w${n}`, kind, lane: `w${n}`, on: `page:${page}`, page, name: `Writer ${n}`, doing: `Writing ${t}`, label: `Writer ${n} · Writing ${t}`, mood: 'working' };
  if (kind === 'fixer') return { id: `lab:fixer:${page}:${n}`, kind, lane: 'fixer', on: `page:${page}`, page, name: 'Fixer', doing: `Fixing ${t}`, label: `Fixer · Fixing ${t}`, mood: 'working', arriving: 'help' };
  return { id: `lab:map-${n}`, kind, lane: `map-${n}`, on: `page:${page}`, page, name: `Mapper ${n}`, doing: `Mapping ${t}`, label: `Mapping ${t}`, mood: 'listening' };
}

/** A made-up build, step by step, as the theater would have it at each moment: the build's pages, every agent's track, what is mapped. */
type Sim = { tick: number; pages: Map<string, BuildPage>; tracks: Map<string, Track>; mapped: Record<string, number>; writers: { lane: string; pages: string[]; at: number; wait: number }[]; fixing: Map<string, number> };
function newSim(): Sim {
  const tracks = new Map<string, Track>();
  const track = (id: string, group: string, label: string, pages: string[]): Track => ({ id, group, label, who: '', kind: 'ai', state: 'working', since: 0, intervals: [], pages, task: '' });
  const order = PAGES.map((p) => p.id);
  for (let i = 0; i < 4; i++) tracks.set(`map-${i + 1}`, track(`map-${i + 1}`, 'map', `Mapper ${i + 1}`, order.filter((_, k) => k % 4 === i)));
  const writers = Array.from({ length: 9 }, (_, i) => ({ lane: `w${i + 1}`, pages: order.filter((_, k) => k % 9 === i), at: 0, wait: i % 3 }));
  return { tick: 0, pages: new Map(PAGES.map((p, i) => [p.id, { id: p.id, title: p.title, path: p.path, surface: p.surface, sketch: [], at: i, state: 'planned' }])), tracks, mapped: {}, writers, fixing: new Map() };
}
/** Whether the made-up build is still going: anyone at work, or a writer with pages still to write. */
const working = (s: Sim) => [...s.tracks.values()].some((t) => t.state === 'working') || s.writers.some((w) => w.at < w.pages.length);
/** One step on (a new state; the one before is left as it was): each mapper maps a page; once all are mapped, each writer writes (two steps a page),
 * puts it, and moves on; one in five needs a fixer. */
function stepSim(prev: Sim): Sim {
  const s: Sim = {
    tick: prev.tick + 1, pages: new Map([...prev.pages].map(([k, v]) => [k, { ...v }])), tracks: new Map([...prev.tracks].map(([k, v]) => [k, { ...v }])),
    mapped: { ...prev.mapped }, writers: prev.writers.map((w) => ({ ...w })), fixing: new Map(prev.fixing),
  };
  const mappers = [...s.tracks.values()].filter((t) => t.group === 'map' && t.state === 'working');
  for (const t of mappers) {
    const next = t.pages!.find((id) => !(id in s.mapped));
    if (next) s.mapped[next] = s.tick; else t.state = 'done';
  }
  if (mappers.length) return s;
  for (const w of s.writers) {
    const id = `b:${w.lane}`;
    let tr = s.tracks.get(id);
    if (!tr) { if (w.wait-- > 0) continue; s.tracks.set(id, tr = { id, group: 'pages', label: `Writer ${w.lane.slice(1)}`, who: '', kind: 'ai', state: 'working', since: 0, intervals: [], pages: w.pages, task: 'Starting' }); }
    if (tr.state !== 'working') continue;
    const cur = w.pages[w.at];
    if (!cur) { tr.state = 'done'; continue; }
    const p = s.pages.get(cur)!;
    if (p.state === 'planned') { s.pages.set(cur, { ...p, state: 'writing', by: w.lane }); tr.page = cur; tr.task = `Writing ${p.title}`; }
    else if (p.state === 'writing') {
      const broken = Math.random() < .2;
      s.pages.set(cur, { ...p, state: broken ? 'fixing' : 'ready', by: broken ? 'Sonnet' : w.lane, errors: broken ? 2 : undefined });
      if (broken) s.fixing.set(cur, 2);
      tr.task = `Put ${p.title}`; w.at++;
    }
  }
  for (const [id, n] of s.fixing) {
    if (n > 1) { s.fixing.set(id, n - 1); continue; }
    s.fixing.delete(id); const p = s.pages.get(id)!; s.pages.set(id, { ...p, state: 'ready', by: 'fixer:1' });
  }
  const fixer: Track = { id: 'b:fixer', group: 'pages', label: 'Fixer', who: '', kind: 'ai', state: s.fixing.size ? 'working' : 'done', since: 0, intervals: [], pages: [...s.fixing.keys()] };
  s.tracks.set('b:fixer', fixer);
  return s;
}

/** How fast the page draws: requestAnimationFrame's frames over the last two seconds (their mean, the slowest, and the ones over 25 ms). */
function useFrames() {
  const [f, setF] = useState({ fps: 0, mean: 0, worst: 0, slow: 0 });
  useEffect(() => {
    let raf = 0, last = 0;
    const d: number[] = [];
    const tick = (t: number) => { if (last) { d.push(t - last); if (d.length > 120) d.shift(); } last = t; raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const id = setInterval(() => { if (!d.length) return; const mean = d.reduce((a, b) => a + b, 0) / d.length; setF({ fps: 1000 / mean, mean, worst: Math.max(...d), slow: d.filter((x) => x > 25).length }); }, 500);
    return () => { cancelAnimationFrame(raf); clearInterval(id); };
  }, []);
  return f;
}

export function CrewLab() {
  const board = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState<CrewMember[]>([]);
  const [sim, setSim] = useState<Sim | null>(null);
  const [flat, setFlat] = useState(false);
  const exits = useRef(new Map<string, CrewExit>());
  const n = useRef(0);
  const frames = useFrames();
  const [stats, setStats] = useState<ReturnType<Crew['stats']> | null>(null);

  // the made-up build, a step every 900 ms until every writer is done
  useEffect(() => {
    if (!sim) return;
    const id = setTimeout(() => setSim(sim.tick < 3 || working(sim) ? stepSim(sim) : null), 900);
    return () => clearTimeout(id);
  }, [sim]);
  const simCrew = useMemo(() => {
    if (!sim) return null;
    const build: BuildState = { design: null, pages: [...sim.pages.values()], agents: [], stage: 'pages', done: null, error: null };
    return crewOf(build, [...sim.tracks.values()], {}, { pages: PAGES, mapped: sim.mapped }, { build: 'sim-build', spec: 'sim-spec' });
  }, [sim]);
  const crew = simCrew ?? manual;

  // what the crew costs, read off the layer every half second
  useEffect(() => {
    const id = setInterval(() => { const c = (wrap.current?.querySelector('[data-crew]') as (HTMLElement & { crew?: Crew }) | null)?.crew; setStats(c ? c.stats() : null); }, 500);
    return () => clearInterval(id);
  }, []);

  const anchors = useRef(new Map<string, HTMLElement>());
  const anchorOf = useCallback((m: CrewMember) => anchors.current.get(m.on)?.getBoundingClientRect() ?? null, []);
  const anchor = (key: string) => (el: HTMLElement | null) => { if (el) anchors.current.set(key, el); else anchors.current.delete(key); };

  const free = (taken: CrewMember[]) => PAGES.map((p) => p.id).filter((id) => !taken.some((m) => m.page === id));
  const add = (kind: CrewMember['kind'], count = 1) => setManual((xs) => {
    const out = [...xs];
    for (let i = 0; i < count; i++) { const f = free(out); if (!f.length) break; out.push(member(kind, ++n.current, pick(f))); }
    return out;
  });
  const fill = (count: number) => { exits.current.clear(); setSim(null); setManual(() => { const out: CrewMember[] = []; const ids = PAGES.map((p) => p.id); for (let i = 0; i < count; i++) out.push(member(i % 7 === 6 ? 'fixer' : 'writer', ++n.current, ids[(i * 5) % ids.length])); return out; }); };
  const move = () => setManual((xs) => { if (!xs.length) return xs; const m = pick(xs), to = pick(free(xs)); if (!to) return xs; const t = titleOf(to); return xs.map((x) => (x === m ? { ...x, on: `page:${to}`, page: to, doing: `${x.doing.split(' ')[0]} ${t}`, label: x.kind === 'mapper' ? `Mapping ${t}` : `${x.name} · ${x.doing.split(' ')[0]} ${t}` } : x)); });
  const end = (how: CrewExit) => setManual((xs) => { if (!xs.length) return xs; const m = pick(xs); exits.current.set(m.id, how); return xs.filter((x) => x !== m); });
  const stopAll = () => setManual((xs) => { for (const m of xs) exits.current.set(m.id, 'gone'); return []; });
  const pair = () => setManual((xs) => { const page = xs[0]?.page ?? PAGES[0].id; return [...xs.filter((x) => x.page !== page || x === xs[0]), ...(xs[0] ? [] : [member('writer', ++n.current, page)]), member('fixer', ++n.current, page)]; });

  const btn = 'k-btn k-btn--secondary k-btn--sm';
  return (
    <div className="flex h-dvh flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-3 text-[17px] font-semibold">Crew</h1>
        <button type="button" className={btn} onClick={() => { setSim(null); add('writer'); }}><span className="k-btn__label">Add a writer</span></button>
        <button type="button" className={btn} onClick={() => { setSim(null); add('fixer'); }}><span className="k-btn__label">Add a fixer</span></button>
        <button type="button" className={btn} onClick={() => { setSim(null); add('mapper'); }}><span className="k-btn__label">Add a mapper</span></button>
        <button type="button" className={btn} onClick={move}><span className="k-btn__label">Move one</span></button>
        <button type="button" className={btn} onClick={() => end('done')}><span className="k-btn__label">Finish one</span></button>
        <button type="button" className={btn} onClick={() => end('failed')}><span className="k-btn__label">Fail one</span></button>
        <button type="button" className={btn} onClick={stopAll}><span className="k-btn__label">Stop all</span></button>
        <span className="mx-1 h-5 w-px bg-border" />
        {[1, 5, 12, 16].map((k) => <button key={k} type="button" className={btn} data-fill={k} onClick={() => fill(k)}><span className="k-btn__label">{k}</span></button>)}
        <button type="button" className={btn} onClick={pair}><span className="k-btn__label">Two on one tile</span></button>
        <button type="button" className={btn} onClick={() => { setManual([]); setSim(newSim()); }}><span className="k-btn__label">Play a build</span></button>
        <label className="ml-2 flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={flat} onChange={(e) => setFlat(e.target.checked)} />Cinder</label>
        <output className="ml-auto font-mono text-[12px] text-muted-foreground" data-frames={JSON.stringify(frames)}>
          {frames.fps.toFixed(0)} fps · mean {frames.mean.toFixed(1)} ms · worst {frames.worst.toFixed(0)} ms · {crew.length} at work{stats ? ` · ${stats.drawn} drawn · ${stats.ms.toFixed(1)} ms a frame · ${stats.rendered} drawn of ${stats.frames}` : ''}
        </output>
      </header>
      {/* the board's box: it holds the scroller, and the crew covers it (not what scrolls) */}
      <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-muted/30">
        <div ref={board} className="h-full overflow-auto">
          <div className="flex gap-6 px-6 pt-24 pb-10">
            {AREAS.map((a) => (
              <section key={a.key} className="w-[260px] shrink-0">
                <header ref={anchor(`area:${a.key}`)} className="mb-[100px] rounded-lg border border-border bg-card px-3 py-2 text-[13px] font-semibold">{a.title}</header>
                <div className="flex flex-col gap-[100px]">
                  {a.pages.map((p) => {
                    const st = sim?.pages.get(p.id)?.state ?? (manual.some((m) => m.page === p.id) ? 'writing' : 'planned');
                    return (
                      <article key={p.id} ref={anchor(`page:${p.id}`)} data-crew-anchor={`page:${p.id}`} className="h-[120px] rounded-xl border border-border bg-card/80 p-3 shadow-sm backdrop-blur">
                        <div className="flex items-baseline justify-between gap-2"><span className="truncate text-[15px] font-semibold">{p.title}</span><span className="font-mono text-[11px] text-muted-foreground">{p.path}</span></div>
                        <div className="mt-2 text-[12px] text-muted-foreground">{st}</div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
        <CrewLayer crew={crew} anchorOf={anchorOf} flat={flat} exitOf={(m) => exits.current.get(m.id) ?? (sim ? (sim.pages.get(m.page ?? '')?.state === 'failed' ? 'failed' : 'done') : 'done')} />
      </div>
    </div>
  );
}
