'use client';

/**
 * Technical's side of the Build view (technical-build.html; build-run.js checksHTML/sideHTML): the checks (Kiln CheckList) over
 * the log (Kiln LogView), both read from the build's events. The gates are the build's own (check, generate, start); the log
 * is the machine's words, a line per event that says something, with the phases as dividers. The log follows the newest line
 * until you scroll up; Latest (or "3 new") brings it back. Copy gives a developer the plain text.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StoredJobEvent } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSwap } from '@/components/kiln/use-swap';
import { size } from '@/components/studio/build/describe';
import { GATE_WORDS, type BuildRun } from '@/components/studio/thread/build-run';
import { useTicks } from '@/components/studio/thread/runs';

type Level = 'info' | 'warn' | 'error';
type LogLine = { t: number; level: Level; text: string } | { t: number; phase: string; secs?: number };

const GATES = [['check', 'Check', 'check'], ['seed', 'Generate', 'seed'], ['run', 'Start', 'start']] as const;
const WORD = { passed: 'Passed', running: 'Running', waiting: 'Waiting', failed: 'Failed' } as const;
const GLYPH = { passed: 'check-circle', waiting: 'circle-dashed', failed: 'x-circle' } as const;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const wall = (t: number) => (t ? new Date(t).toTimeString().slice(0, 8) : '--:--:--');

/** The log, in the machine's words: what each event says, and the phases with how long each took. */
export function logOf(events: StoredJobEvent[]): LogLine[] {
  const out: LogLine[] = [], was: Record<string, string | undefined> = {};
  let phase: { t: number; phase: string; secs?: number } | null = null;
  for (const e of events) {
    const t = Date.parse(e.at) || 0, line = (level: Level, text: string) => out.push({ t, level, text });
    switch (e.type) {
      case 'phase':
        if (phase) phase.secs = (t - phase.t) / 1000;
        if (e.phase === 'done') { phase = null; break; }
        phase = { t, phase: e.label };
        out.push(phase);
        break;
      case 'note': line('info', e.text); break;
      case 'file': line('info', `Wrote ${e.path} · ${size(e.bytes)}`); break;
      case 'gate':
        if (!e.ok) line('error', `${e.gate}: ${plural(e.errors, 'error')}${e.detail ? ` · ${e.detail}` : ''}`);
        else line(e.warnings ? 'warn' : 'info', `${e.gate}: ok${e.warnings ? ` · ${plural(e.warnings, 'warning')}` : ''}${e.detail ? ` · ${e.detail}` : ''}`);
        break;
      case 'build.page': {
        if (e.op !== 'put' || !e.state || was[e.id] === e.state) break;
        const where = e.path ?? `/${e.id}`;
        if (e.state === 'writing') line('info', `Writing ${where}`);
        else if (e.state === 'checking' && was[e.id] === 'writing') line('info', `Wrote ${where} · ${plural(e.sketch?.length ?? 0, 'part')}`);
        else if (e.state === 'fixing') line('warn', `Fixing ${plural(e.errors ?? 1, 'error')} in ${where}`);
        else if (e.state === 'ready') line('info', `${where}: ok`);
        else if (e.state === 'failed') line('error', `${where}: ${plural(e.errors ?? 1, 'error')} left`);
        was[e.id] = e.state;
        break;
      }
      case 'site.page': {
        if (was[e.path] === e.state) break;
        if (e.state === 'writing') line('info', `Writing ${e.path}`);
        else if (e.state === 'checked') line('info', `${e.path}: ok`);
        else if (e.state === 'fixing') line('warn', `Fixing ${e.path}${e.error ? ` · ${e.error}` : ''}`);
        else if (e.state === 'failed') line('error', `${e.path}: ${e.error ?? 'failed'}`);
        else if (e.state === 'visited') line('info', `Visited ${e.path}`);
        was[e.path] = e.state;
        break;
      }
      case 'site.gate':
        if (!e.ok) line('error', `${e.gate}: ${plural(e.errors, 'error')}${e.detail ? ` · ${e.detail}` : ''}`);
        else line('info', `${e.gate}: ok${e.detail ? ` · ${e.detail}` : ''}`);
        break;
      case 'error': line('error', e.message); break;
      case 'done':
        if (phase) phase.secs = (t - phase.t) / 1000;
        line(e.ok ? 'info' : 'error', e.summary);
        break;
    }
  }
  return out;
}


/** The checks and the log of a build (nothing yet: the checks wait and the log says so); a website's checks are its four. */
export function BuildTechPanel({ run, site = false }: { run: BuildRun | null; site?: boolean }) {
  useTicks(run);
  const n = run?.events.length ?? 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` says the events changed
  const lines = useMemo(() => logOf(run?.events ?? []), [run, n]);
  return (
    <>
      {site ? <SiteChecks run={run} /> : <Checks run={run} />}
      <Log lines={lines} live={!!run?.live} ended={!!run && !run.live} />
    </>
  );
}

type Row = { key: string; name: string; plain: string; state: keyof typeof WORD; n: string };

function Checks({ run }: { run: BuildRun | null }) {
  const gates = new Map((run?.events ?? []).flatMap((e) => (e.type === 'gate' ? [[e.gate, e] as const] : [])));
  const rows = GATES.map(([key, name, phase]): Row => {
    const g = gates.get(key);
    const state: keyof typeof WORD = g?.ok ? 'passed' : run?.live && run.phase === phase ? 'running' : g && run?.outcome && !run.outcome.ok ? 'failed' : 'waiting';
    const n = state === 'passed' ? (g?.warnings ? plural(g.warnings, 'warning') : '0 errors') : state === 'failed' ? plural(g?.errors ?? 1, 'error') : '';
    return { key, name, plain: GATE_WORDS[key], state, n };
  });
  return <CheckList rows={rows} />;
}

/** A website's four final checks, one after another: the code, the production build, every page, every form. */
const SITE_GATES = [['types', 'Types', 'The code has no mistakes'], ['bundle', 'Production build', 'The site builds'], ['pages', 'Pages', 'Every page opens on desktop and phone'], ['forms', 'Forms', 'Every form sends']] as const;
function SiteChecks({ run }: { run: BuildRun | null }) {
  const gates = new Map((run?.events ?? []).flatMap((e) => (e.type === 'site.gate' ? [[e.gate, e] as const] : [])));
  const over = !!run && !run.live;
  const next = SITE_GATES.findIndex(([key]) => !gates.get(key)?.ok);   // the one being checked now: the first not passed
  const rows = SITE_GATES.map(([key, name, plain], i): Row => {
    const g = gates.get(key);
    // a check that failed while a fixer is still at work is running again; once the build is over it failed
    const state: keyof typeof WORD = g?.ok ? 'passed' : g && over ? 'failed' : run?.live && run.phase === 'check' && i === next ? 'running' : 'waiting';
    const n = state === 'passed' ? '0 errors' : state === 'failed' ? plural(g?.errors ?? 1, 'error') : '';
    return { key, name, plain, state, n };
  });
  return <CheckList rows={rows} />;
}

function CheckList({ rows }: { rows: Row[] }) {
  const passed = rows.filter((r) => r.state === 'passed').length;
  return (
    <section className="k-checklist" aria-label="Build checks">
      <div className="k-checklist__head">
        <h3 className="k-checklist__title">Checks</h3>
        <span className="k-checklist__count">
          <span className="k-checklist__tech"><span className="k-num">{passed}</span> of <span className="k-num">{rows.length}</span> passed</span>
          <span className="k-checklist__plain"><span className="k-num">{passed}</span> of <span className="k-num">{rows.length}</span> done</span>
        </span>
      </div>
      <ul className="k-checklist__list">
        {rows.map((r) => (
          <li key={r.key} className="k-checklist__item" data-state={r.state} data-gate={r.key}>
            <div className="k-checklist__row k-checklist__row--static">
              <span className="k-checklist__glyph" {...tip(WORD[r.state])}>{r.state === 'running' ? <span className="k-live" /> : <Icon name={GLYPH[r.state]} />}<span className="k-sr">{WORD[r.state]}</span></span>
              <span className="k-checklist__name"><span className="k-checklist__tech">{r.name}</span><span className="k-checklist__plain">{r.plain}</span></span>
              <span className="k-checklist__n"><span className="k-checklist__tech">{r.n}</span><span className="k-checklist__plain">{r.state === 'running' ? 'Checking' : r.state === 'failed' ? 'Problem' : ''}</span></span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Log({ lines, live, ended }: { lines: LogLine[]; live: boolean; ended: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<'all' | 'warn' | 'error'>('all');
  const [follow, setFollow] = useState(true);
  const [seen, setSeen] = useState(0);   // lines read when Follow went off: the rest are new
  const [copied, setCopied] = useState(false);
  const [copyShown, swapping] = useSwap(copied);
  const msgs = lines.filter((l): l is Extract<LogLine, { level: Level }> => 'level' in l);
  const count = { all: msgs.length, warn: msgs.filter((l) => l.level === 'warn').length, error: msgs.filter((l) => l.level === 'error').length };
  const following = follow || !live;   // a finished log has nothing to follow: no jump button
  const fresh = following ? 0 : Math.max(0, msgs.length - seen);
  const none = filter !== 'all' && !count[filter];

  // following: the newest line stays in view (instantly; Kiln: scrolling to follow does not animate)
  useLayoutEffect(() => { const b = body.current; if (b && following) b.scrollTop = b.scrollHeight; }, [lines.length, following, filter]);

  const onScroll = () => {
    const b = body.current;
    if (!b) return;
    const atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 4;
    if (!atEnd && follow && live) { setFollow(false); setSeen(msgs.length); } else if (atEnd && !follow) setFollow(true);
  };
  const copy = () => {
    if (copied) return;
    const text = lines.map((l) => ('phase' in l ? `--- ${l.phase} ---` : `${wall(l.t)} ${l.level.toUpperCase()} ${l.text}`)).join('\n');
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section className="k-log" data-theme="dark" data-filter={filter} data-follow={following ? 'on' : 'off'} data-live={live ? '' : undefined} data-empty={none ? '' : undefined} aria-label="Build log">
      <header className="k-log__bar">
        <div className="k-seg k-seg--sm k-log__seg" role="group" aria-label="Show">
          <button type="button" className="k-seg__item" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All <span className="k-num">{count.all}</span></button>
          <button type="button" className="k-seg__item" aria-pressed={filter === 'warn'} {...tip('Warnings')} onClick={() => setFilter('warn')}><Icon name="warning" size="sm" /><span className="k-sr">Warnings</span><span className="k-num">{count.warn}</span></button>
          <button type="button" className="k-seg__item" aria-pressed={filter === 'error'} {...tip('Errors')} onClick={() => setFilter('error')}><Icon name="x-circle" size="sm" /><span className="k-sr">Errors</span><span className="k-num">{count.error}</span></button>
        </div>
        <span className="k-log__spacer" />
        <span className="k-log__live"><span className="k-live" />Running</span>
        <button type="button" className="k-iconbtn k-log__follow" aria-label="Follow" aria-pressed={following} aria-disabled={live ? undefined : true}
          {...tip(live ? 'Follow' : ended ? 'The build has finished' : 'The build isn’t running')} onClick={() => { if (live) { setFollow(!follow); setSeen(msgs.length); } }}>
          <Icon name="arrow-line-down" />
        </button>
        <button type="button" className="k-iconbtn k-log__copy" aria-label="Copy for a developer" data-swapping={swapping ? '' : undefined} {...tip(copyShown ? 'Copied' : 'Copy for a developer')} onClick={copy}>
          <Icon name={copyShown ? 'check' : 'copy'} />
        </button>
      </header>
      <div className="k-log__body" role="log" aria-live="off" tabIndex={0} aria-label="Log lines" ref={body} onScroll={onScroll}>
        {lines.map((l, i) => ('phase' in l ? (
          <div key={i} className="k-log__phase" role="separator" aria-label={l.phase}><span>{l.phase}</span><span className="k-log__rule" /><span className="k-num">{l.secs != null ? `${l.secs.toFixed(1)}s` : ''}</span></div>
        ) : (
          <div key={i} className="k-log__line" data-level={l.level}>
            <time className="k-log__time">{wall(l.t)}</time>
            <span className="k-log__lvl">{l.level === 'warn' ? <><Icon name="warning" size="sm" /><span className="k-sr">Warning</span></> : l.level === 'error' ? <><Icon name="x-circle" size="sm" /><span className="k-sr">Error</span></> : null}</span>
            <span className="k-log__msg">{l.text}</span>
          </div>
        )))}
        <div className="k-log__empty"><Icon name="check-circle" /><span>{filter === 'warn' ? 'No warnings' : 'No errors'}</span></div>
      </div>
      <div className="k-log__jump">
        <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setFollow(true)}>
          <span className="k-btn__label"><Icon name="arrow-down" />{fresh ? `${fresh} new` : 'Latest'}</span>
        </button>
      </div>
    </section>
  );
}
