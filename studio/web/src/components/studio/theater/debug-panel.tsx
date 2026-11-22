'use client';

/**
 * A developer's readout of the theater (`?theater=debug`, with `&watch=<spec job>&speed=4` to replay a finished run,
 * `&sim=1` to replay it uncompressed, `&from=<ms>` to start part-way): the clock, the frame and the schedule.
 */
import { useEffect } from 'react';
import { useTheater } from '@/lib/studio/theater/use-theater';

const s = (ms: number | null | undefined) => (ms === null || ms === undefined || !Number.isFinite(ms) ? '—' : `${(ms / 1000).toFixed(1)} s`);

export function TheaterDebug({ slug, watch, sim, speed, from }: { slug: string; watch?: string | null; sim?: boolean; speed?: number; from?: number }) {
  const th = useTheater({ slug, watch, sim, from });
  const setSpeed = th?.clock.setSpeed;
  useEffect(() => { if (setSpeed && (speed === 2 || speed === 4)) setSpeed(speed); }, [setSpeed, speed]);
  if (!th) return <p className="text-sm text-muted-foreground">No run.</p>;
  const { m, frame: f, schedule: sc, clock } = th;
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4 font-mono text-[12px]" data-testid="theater-debug">
      <div>mode {th.mode} · t {s(th.t)} · v {s(clock.v)} · speed {clock.speed}× · hz {f.hz} · cost ${th.cost.toFixed(2)} · reduced {String(th.reduced)}</div>
      <div className="text-[15px]">scene <b>{f.scene}</b> · camera {f.camera.region}{f.camera.focus ? `/${f.camera.focus}` : ''} ({f.camera.zoom}) · map {f.map.phase} · grown {String(f.grown)} · launch {f.launch} · accent {String(f.accent)}</div>
      <div className="text-[15px]">{f.caption.title} — {f.caption.line}</div>
      <div>focus {f.pagesFocus ?? '—'} · canSkip {String(f.canSkip)}</div>
      <div className="flex flex-wrap gap-2">{f.rail.map((r) => <span key={r.scene} className="rounded border border-border px-1.5">{r.label}: {r.status} · {r.text}</span>)}</div>
      <div>beats: {sc.beats.map((b) => `${b.scene}[${b.mode}] ${s(b.start)}–${s(b.end)}`).join(' | ')}</div>
      <div>performedEnd {s(sc.performedEnd)} · skipped {String(sc.skipped)} · tables {th.sizes.tables.length} · machines {th.sizes.machines.map((x) => `${x.key}(${x.states.length}/${x.moves.length})`).join(', ')} · featured {th.sizes.featured.map((x) => `${x.model}×${x.rows}`).join(', ')} · people {th.sizes.people.length}</div>
      <div>milestones: plan {s(m.plan)} schema {s(m.schemaDone)} flows {s(m.workflowsDone)} look {s(m.look)} ({m.lookMode}) seed {s(m.seedMade)} frame {s(m.frame)} writer {s(m.firstWriter)} ready {s(m.allPagesReady)} done {s(m.done)} · mapped {Object.keys(m.mapAt).length} · shots {Object.keys(m.shotAt).length}</div>
      <div>agents at work: {th.tracks.filter((x) => x.state === 'working').map((x) => `${x.label} (${x.who})`).join(', ') || '—'}</div>
      <div className="flex gap-2">
        <button type="button" className="rounded border px-2" onClick={() => clock.seek(0)}>restart</button>
        <button type="button" className="rounded border px-2" onClick={() => (clock.playing ? clock.pause() : clock.play())}>{clock.playing ? 'pause' : 'play'}</button>
        {f.canSkip && <button type="button" className="rounded border px-2" onClick={th.skip}>skip</button>}
      </div>
    </section>
  );
}
