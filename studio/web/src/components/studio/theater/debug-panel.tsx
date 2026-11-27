'use client';

/**
 * A developer's readout of the Build film (`?theater=debug` on the Build view, build-view.tsx; with `&watch=<spec job>&speed=4` to replay a finished run,
 * `&sim=1` to replay it uncompressed, `&from=<ms>` to start part-way): the clock, the frame and the schedule of the stage's own theater (an app's, `th`) or
 * film (a website's, `film`). It reads what the stage has: it makes no theater of its own.
 */
import type { SiteFilm } from '@/lib/studio/theater/use-site-film';
import type { Theater } from '@/lib/studio/theater/use-theater';

const s = (ms: number | null | undefined) => (ms === null || ms === undefined || !Number.isFinite(ms) ? '—' : `${(ms / 1000).toFixed(1)} s`);

export function TheaterDebug({ th, film }: { th?: Theater | null; film?: SiteFilm | null }) {
  if (film) return <SiteDebug film={film} />;
  if (!th) return <section className="s-build-debug" data-testid="theater-debug">No run.</section>;
  const { m, frame: f, schedule: sc, clock } = th;
  return (
    <section className="s-build-debug" data-testid="theater-debug">
      <div>mode {th.mode} · t {s(th.t)} · v {s(clock.v)} · speed {clock.speed}× · hz {f.hz} · cost ${th.cost.toFixed(2)} · reduced {String(th.reduced)}</div>
      <div className="s-build-debug__big">scene <b>{f.scene}</b> · camera {f.camera.region}{f.camera.focus ? `/${f.camera.focus}` : ''} ({f.camera.zoom}) · map {f.map.phase} · grown {String(f.grown)} · launch {f.launch} · accent {String(f.accent)}</div>
      <div className="s-build-debug__big">{f.caption.title} — {f.caption.line}</div>
      <div>focus {f.pagesFocus ?? '—'} · canSkip {String(f.canSkip)} · studio at {s(th.studio.at)} ×{th.studio.k.toFixed(1)}{th.studio.catching ? ' (catching up)' : ''}</div>
      <div className="s-build-debug__row">{f.rail.map((r) => <span key={r.scene}>{r.label}: {r.status} · {r.text}</span>)}</div>
      <div>beats: {sc.beats.map((b) => `${b.scene}[${b.mode}] ${s(b.start)}–${s(b.end)}`).join(' | ')}</div>
      <div>board {s(sc.intro.boardAt)} · reveal end {s(sc.intro.revealEnd)} · caught {s(sc.intro.caught)} · burst {s(sc.intro.burstAt)} · pages {s(sc.intro.pages)} · launch {s(sc.intro.launch)} · end {s(sc.intro.end)}</div>
      <div>performedEnd {s(sc.performedEnd)} · skipped {String(sc.skipped)} · tables {th.sizes.tables.length} · machines {th.sizes.machines.map((x) => `${x.key}(${x.states.length}/${x.moves.length})`).join(', ')} · featured {th.sizes.featured.map((x) => `${x.model}×${x.rows}`).join(', ')} · people {th.sizes.people.length}</div>
      <div>milestones: plan {s(m.plan)} schema {s(m.schemaDone)} flows {s(m.workflowsDone)} look {s(m.look)} ({m.lookMode}) seed {s(m.seedMade)} frame {s(m.frame)} writer {s(m.firstWriter)} ready {s(m.allPagesReady)} done {s(m.done)} · mapped {Object.keys(m.mapAt).length} · shots {Object.keys(m.shotAt).length}</div>
      <div>agents at work: {th.tracks.filter((x) => x.state === 'working').map((x) => `${x.label} (${x.who})`).join(', ') || '—'}</div>
      <Buttons clock={clock} skip={f.canSkip ? th.skip : null} />
    </section>
  );
}

function SiteDebug({ film }: { film: SiteFilm }) {
  const { frame: f, schedule: sc, clock, ms } = film;
  return (
    <section className="s-build-debug" data-testid="theater-debug">
      <div>mode {film.mode} · t {s(film.t)} · v {s(clock.v)} · speed {clock.speed}× · hz {f.hz} · reduced {String(film.reduced)}</div>
      <div className="s-build-debug__big">scene <b>{f.scene}</b> · end {f.end} · accent {String(f.accent)} · crew out {String(f.crewOut)} · bursting {String(f.bursting)}</div>
      <div className="s-build-debug__big">{f.caption.title} — {f.caption.line}</div>
      <div className="s-build-debug__row">{f.rail.map((r) => <span key={r.scene}>{r.label}: {r.status} · {r.text}</span>)}</div>
      <div>design {s(sc.designStart)}–{s(sc.designEnd)} · map {s(sc.mapStart)}–{s(sc.mapEnd)} (step {sc.step} ms) · burst {s(sc.burstAt)} · pages {s(sc.pagesAt)} · launch {s(sc.launchAt)} · end {s(sc.endAt)} · cut {s(sc.cut)}</div>
      <div>milestones: design {s(ms.designAt)} shell {s(ms.shellAt)} work {s(ms.workAt)} check {s(ms.checkAt)} done {s(ms.doneAt)} · ready {Object.keys(ms.readyAt).length} · board {film.board.ready}/{film.board.total}</div>
      <Buttons clock={clock} skip={f.canSkip ? film.skip : null} />
    </section>
  );
}

function Buttons({ clock, skip }: { clock: Theater['clock']; skip: (() => void) | null }) {
  return (
    <div className="s-build-debug__row">
      <button type="button" onClick={() => clock.seek(0)}>restart</button>
      <button type="button" onClick={() => (clock.playing ? clock.pause() : clock.play())}>{clock.playing ? 'pause' : 'play'}</button>
      {([1, 2, 4] as const).map((x) => <button key={x} type="button" aria-pressed={clock.speed === x} onClick={() => clock.setSpeed(x)}>{x}×</button>)}
      {skip && <button type="button" onClick={skip}>skip</button>}
    </div>
  );
}
