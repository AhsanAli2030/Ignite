'use client';

/**
 * Settings (settings.html, Kiln SettingsRow): admins only. A switch and the builds-at-once choice apply as they change and
 * say so with a toast (writes go one at a time, the last one wins, a failed one puts the control back); the limits wait for
 * Save, keep what was typed when it fails (and when the page is left), and check each number with zod once typing pauses;
 * Stop on a running preview needs no confirmation. Not an admin, or a 403: one sentence, no form. A load that fails: one
 * sentence and Try again. Every state keeps the page's shape.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '@/components/kiln/icon';
import { Notice } from '@/components/kiln/notice';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSwap } from '@/components/kiln/use-swap';
import type { Container, Settings } from '@/lib/mock/studio/schemas';
import { keys, useContainers, useSettings, useStopPreview, useUpdateSettings } from '@/lib/studio/api';
import { useDetail } from '@/lib/studio/detail';
import { LIMITS, builtAgo, limitError, loadFailed, readDraft, sameAs, saveFailed, uptime, whyFailed, writeDraft, type Draft, type Limit, type LimitKey } from '@/lib/studio/settings';
import { useAuthStore } from '@/lib/stores';
import { useDebounced } from '@/lib/use-debounced';
import './settings.css';

const omit = <T,>(o: Record<string, T>, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
const mountCinder = (el: HTMLElement | null) => { if (el) window.Kiln?.cinder.mount(el); };

/** The place of a value that is on its way. */
const Skel = ({ w = 120 }: { w?: number }) => <span className="s-settings-skel" style={{ '--w': `${w}px` } as React.CSSProperties} aria-hidden="true" />;

function Group({ id, title, desc, dirty, children }: { id: string; title: string; desc?: ReactNode; dirty?: boolean; children: ReactNode }) {
  return (
    <section className="k-sgroup" id={id} aria-labelledby={`${id}-t`} data-dirty={dirty ? '' : undefined}>
      <header className="k-sgroup__head"><h2 className="k-sgroup__title" id={`${id}-t`}>{title}</h2>{desc && <p className="k-sgroup__desc">{desc}</p>}</header>
      {children}
    </section>
  );
}

/** One row (Kiln SettingsRow): the label, the key it is stored under (Technical), a hint, an error; the control on the right. */
function Row({ label, htmlFor, name, hint, hintId, error, errorId, children, ...rest }: {
  label: ReactNode; htmlFor?: string; name?: string; hint?: ReactNode; hintId?: string; error?: string | null; errorId?: string; children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  const text = <>{label}{name && <span className="k-srow__key">{name}</span>}</>;
  return (
    <div className="k-srow" {...rest}>
      <div className="k-srow__text">
        {htmlFor ? <label className="k-srow__label" htmlFor={htmlFor}>{text}</label> : <span className="k-srow__label">{text}</span>}
        {hint && <p className="k-srow__hint" id={hintId}>{hint}</p>}
        {error && <span className="k-field__error" id={errorId} role="alert"><Icon name="warning-circle" size="sm" />{error}</span>}
      </div>
      <div className="k-srow__control">{children}</div>
    </div>
  );
}

/**
 * A setting that applies as it changes: the control moves at once, writes go one at a time, and a flip made while one is on
 * its way is what gets written next, so the last one wins. Done, one toast for where it ended. A write that fails puts the
 * control back to what the server has, with one sentence (unless the person has flipped again: that is the answer).
 */
function useAtOnce<T>(saved: T | undefined, write: (v: T) => Promise<unknown>, words: { done: (v: T) => string; failed: (e: unknown, still: T) => string }) {
  const [asked, setAsked] = useState<{ v: T } | null>(null);
  const latest = useRef<{ v: T } | null>(null);
  const running = useRef(false);
  const known = useRef(saved);
  useEffect(() => { known.current = saved; });

  const pump = async () => {
    running.current = true;
    let confirmed: { v: T } | null = { v: known.current as T };   // what the server has; null once a write failed (it may have landed)
    try {
      while (latest.current) {
        const sent = latest.current;
        if (!confirmed || !Object.is(confirmed.v, sent.v)) {
          try {
            await write(sent.v);
            confirmed = { v: sent.v };
          } catch (e) {
            const back = confirmed;
            confirmed = null;
            if (latest.current === sent) {
              latest.current = null;
              setAsked(null);
              toast.error(words.failed(e, (back ?? { v: known.current as T }).v));
            }
            continue;
          }
        }
        if (latest.current === sent) {
          latest.current = null;
          setAsked(null);
          toast.success(words.done(sent.v));
        }
      }
    } finally {
      running.current = false;
    }
  };
  const set = (v: T) => {
    latest.current = { v };
    setAsked({ v });
    if (!running.current) void pump();
  };
  return [asked ? asked.v : saved, set] as const;
}

/* ---------- API key ---------- */

function KeyGroup({ s }: { s?: Settings }) {
  const sub = s?.auth === 'subscription';
  const missing = !!s && !s.apiKeyPresent;
  const hint = !s || sub ? 'Not used with a subscription' : missing ? 'Builds wait until a key is added' : undefined;
  return (
    <Group id="set-key" title="API key" desc={<>Set on the server, not here.<span className="k-srow__tech"> studio/api/.env</span></>}>
      <div className="k-sgroup__card">
        <Row label="Billed to" name="STUDIO_CLAUDE_AUTH">
          <span className="s-settings-value" data-trunc>{s ? (sub ? 'Claude subscription' : 'API key') : <Skel />}</span>
        </Row>
        <Row label="API key" name="ANTHROPIC_API_KEY" hint={hint}>
          {!s ? <Skel w={48} /> : (
            <span className={`k-status k-status--sm${missing ? (sub ? ' k-status--muted' : ' k-status--danger') : ''}`}>
              <span className="k-status__glyph" aria-hidden="true"><Icon name={missing ? (sub ? 'prohibit' : 'warning-circle') : 'check-circle'} size="sm" /></span>
              <span className="k-status__text">{missing ? (sub ? 'Not set' : 'Missing') : 'Set'}</span>
            </span>
          )}
        </Row>
      </div>
    </Group>
  );
}

/* ---------- limits: applied on Save ---------- */

function LimitsGroup({ s }: { s?: Settings }) {
  const write = useUpdateSettings();
  const [draft, setDraft] = useState<Draft>(readDraft);
  const [blurred, setBlurred] = useState<Set<LimitKey>>(() => new Set());
  const [saved, setSaved] = useState(false);
  const working = useRef(false);
  const paused = useDebounced(draft, 500);
  const [label, swapping] = useSwap(saved);
  const busy = write.isPending;

  const text = (l: Limit) => draft[l.key] ?? (s ? String(s.limits[l.key]) : '');
  const changed = (l: Limit) => !!s && draft[l.key] !== undefined && !sameAs(draft[l.key]!, s.limits[l.key]);
  const problem = (l: Limit) => (changed(l) ? limitError(l, text(l)) : null);
  // an error shows once typing pauses, or when the field is left, never on every keystroke
  const shown = (l: Limit) => (blurred.has(l.key) || paused[l.key] === draft[l.key] ? problem(l) : null);
  const dirty = LIMITS.some(changed);
  const invalid = LIMITS.some(problem);

  // what is typed and not saved waits in this tab: leaving the page loses nothing
  const kept = JSON.stringify(s ? Object.fromEntries(LIMITS.filter(changed).map((l) => [l.key, draft[l.key]])) : null);
  useEffect(() => { if (kept !== 'null') writeDraft(JSON.parse(kept) as Draft); }, [kept]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(t);
  }, [saved]);

  const type = (l: Limit, v: string) => { setDraft((d) => ({ ...d, [l.key]: v })); setSaved(false); };
  const leave = (l: Limit) => setBlurred((b) => new Set(b).add(l.key));

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (working.current || !s) return;
    const bad = LIMITS.filter(problem);
    if (bad.length) {
      setBlurred(new Set(bad.map((l) => l.key)));
      document.getElementById(bad[0].id)?.focus();
      return;
    }
    const sent = LIMITS.filter(changed);
    if (!sent.length) return;
    working.current = true;
    const typed = Object.fromEntries(sent.map((l) => [l.key, draft[l.key]]));
    try {
      await write.mutateAsync({ limits: Object.fromEntries(sent.map((l) => [l.key, Number(text(l))])) });
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => typed[k] === undefined || typed[k] !== v)));   // what was typed while it saved stays
      setBlurred(new Set());
      setSaved(true);
    } catch (err) {
      toast.error(saveFailed(err, 'The limits', 'your changes are still here'));
    } finally {
      working.current = false;
    }
  };
  const discard = () => {
    const first = LIMITS.find(changed);
    setDraft({});
    setBlurred(new Set());
    if (first) document.getElementById(first.id)?.focus();   // Discard goes inert: focus stays in the form
  };

  const ready = dirty && !invalid && !busy;
  const why = busy ? null : saved ? 'Everything is saved' : !dirty ? 'Nothing to save yet' : invalid ? 'Fix the highlighted field first' : null;
  return (
    <Group id="set-limits" title="Limits" desc="At a limit, a build stops and keeps its work." dirty={dirty}>
      <form className="k-sgroup__card" noValidate onSubmit={save}>
        {LIMITS.map((l) => {
          const err = shown(l);
          return (
            <Row key={l.key} label={l.label} htmlFor={l.id} name={`limits.${l.key}`} hint={l.hint} hintId={`${l.id}-h`} error={err} errorId={`${l.id}-e`}>
              <span className="k-srow__num">
                <input
                  className="k-input" id={l.id} type="number" inputMode="decimal" min={1} step={l.step} value={text(l)} disabled={!s}
                  aria-invalid={err ? true : undefined} aria-describedby={[l.hint && `${l.id}-h`, err && `${l.id}-e`].filter(Boolean).join(' ') || undefined}
                  onChange={(e) => type(l, e.target.value)} onBlur={() => leave(l)}
                />
                <span className="k-srow__unit">{l.unit}</span>
              </span>
            </Row>
          );
        })}
        <footer className="k-sgroup__foot">
          <button type="button" className="k-btn k-btn--ghost k-sgroup__discard" inert={!dirty} onClick={discard}><span className="k-btn__label">Discard</span></button>
          <button
            type="submit" className="k-btn k-btn--primary" aria-disabled={ready || busy ? undefined : true} aria-busy={busy ? true : undefined}
            data-swapping={swapping ? '' : undefined} {...tip(why)}
          >
            <span className="k-btn__label">{label ? <><Icon name="check" />Saved</> : 'Save changes'}</span><span className="k-spinner" />
          </button>
        </footer>
      </form>
    </Group>
  );
}

/* ---------- applied at once ---------- */

function ConcurrencyGroup({ s }: { s?: Settings }) {
  const write = useUpdateSettings();
  const [value, set] = useAtOnce(s?.concurrency, (n) => write.mutateAsync({ concurrency: n }), {
    done: (n) => `Up to ${n} build${n === 1 ? '' : 's'} at once`,
    failed: (e, still) => saveFailed(e, 'Builds at once', `it’s still ${still}`),
  });
  return (
    <Group id="set-concurrency" title="Concurrency">
      <div className="k-sgroup__card">
        <Row label="Builds at once" name="concurrency" hint="More wait in a queue">
          <Seg label="Builds at once">
            {[1, 2, 3, 4].map((n) => <SegItem key={n} className="k-seg__item k-num" pressed={value === n} disabled={!s} onClick={() => { if (value !== n) set(n); }}>{n}</SegItem>)}
          </Seg>
        </Row>
      </div>
    </Group>
  );
}

function BuilderGroup({ s }: { s?: Settings }) {
  const write = useUpdateSettings();
  const [review, set] = useAtOnce(s?.review, (on) => write.mutateAsync({ review: on }), {
    done: (on) => `Look check turned ${on ? 'on' : 'off'}`,
    failed: (e, still) => saveFailed(e, 'The look check', `it’s still ${still ? 'on' : 'off'}`),
  });
  const ago = s ? builtAgo(s.image.builtAt) : null;
  return (
    <Group id="set-builder" title="Builder">
      <div className="k-sgroup__card">
        <Row label="Check the look after each build" name="review" hint="Slower, but fixes what looks wrong">
          <button
            type="button" className="k-switch" role="switch" aria-checked={!!review} aria-label="Check the look after each build" disabled={!s}
            onClick={() => set(!review)}
          />
        </Row>
        <Row label="Image" name="image.tag" hint={s ? <>{ago && `Built ${ago}`}<span className="k-srow__tech">{ago && ' · '}bun run studio:image</span></> : <Skel w={140} />}>
          <span className="s-settings-value s-settings-value--mono" data-trunc>{s ? s.image.tag : <Skel w={160} />}</span>
        </Row>
      </div>
    </Group>
  );
}

/* ---------- running previews ---------- */

const STATE = {
  running: { tone: 'success', icon: 'check-circle', word: 'Running' },
  idle: { tone: 'neutral', icon: 'moon', word: 'Idle' },
  stopped: { tone: 'neutral', icon: 'prohibit', word: 'Stopped' },
} as const;

/**
 * One preview (Kiln SettingsRow, Running previews): its name, status with the time, and Stop. Stop shows a spinner while it
 * works, then the status crossfades to Stopped and Stop turns off; the row then leaves with a fade, as the list's next
 * refresh would drop it.
 */
function PreviewRow({ c, busy, stopped, onStop, onGone }: { c: Container; busy: boolean; stopped: boolean; onStop: () => void; onGone: (slug: string) => void }) {
  const [detail] = useDetail();
  const row = useRef<HTMLDivElement>(null);
  const [state, swapping] = useSwap<keyof typeof STATE>(stopped ? 'stopped' : c.state);
  const st = STATE[state];
  const slug = c.projectSlug;

  useEffect(() => {
    if (!stopped) return;
    const t = setTimeout(() => {
      const el = row.current;
      if (!el) return onGone(slug);
      el.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished.then(() => onGone(slug), () => {});
    }, 1700);
    return () => clearTimeout(t);
  }, [stopped, slug, onGone]);

  return (
    <div className="k-srow" data-preview ref={row}>
      <div className="k-srow__text">
        <span className="k-srow__label"><span className="s-settings-trunc" data-trunc>{c.projectName}</span><span className="k-srow__key">:{c.webPort} · :{c.apiPort}</span></span>
      </div>
      <div className="k-srow__control">
        <span className="k-srow__state">
          <span className={`k-status k-status--${st.tone} k-status--sm`} data-status={state} data-swapping={swapping ? '' : undefined} {...tip(detail === 'technical' ? state : null)}>
            <span className="k-status__glyph" aria-hidden="true"><Icon name={st.icon} size="sm" /></span>
            <span className="k-status__text">{st.word}{state !== 'stopped' && <span className="k-status__meta"> · <span className="k-num">{uptime(c.startedAt)}</span></span>}</span>
          </span>
        </span>
        <button
          type="button" className="k-btn k-btn--secondary k-btn--sm" aria-label={`Stop ${c.projectName}`} aria-busy={busy ? true : undefined}
          aria-disabled={stopped ? true : undefined} {...tip(stopped ? 'Opening the project starts it again' : null)}
          onClick={() => { if (!busy && !stopped) onStop(); }}
        >
          <span className="k-btn__label">Stop</span><span className="k-spinner" />
        </button>
      </div>
    </div>
  );
}

function PreviewsGroup({ enabled }: { enabled: boolean }) {
  const list = useContainers(enabled);
  const stop = useStopPreview();
  const qc = useQueryClient();
  // previews being stopped here stay in the list (in place) until their row has said Stopped and left
  const [handling, setHandling] = useState<Record<string, { c: Container; at: number; done: boolean }>>({});

  const rows = [...(list.data ?? [])];
  for (const h of Object.values(handling)) if (!rows.some((r) => r.projectSlug === h.c.projectSlug)) rows.splice(Math.min(h.at, rows.length), 0, h.c);

  const gone = useCallback((slug: string) => {
    setHandling((h) => omit(h, slug));
    qc.setQueryData<Container[]>(keys.containers, (l) => l?.filter((c) => c.projectSlug !== slug));
  }, [qc]);
  const stopIt = async (c: Container) => {
    const slug = c.projectSlug;
    if (handling[slug]) return;
    setHandling((h) => ({ ...h, [slug]: { c, at: rows.findIndex((r) => r.projectSlug === slug), done: false } }));
    try {
      await stop.mutateAsync(slug);
      setHandling((h) => ({ ...h, [slug]: { ...h[slug], c, done: true } }));
    } catch (e) {
      setHandling((h) => omit(h, slug));
      toast.error(saveFailed(e, c.projectName, 'it’s still running', 'stopped'));
    }
  };

  return (
    <Group id="set-previews" title="Running previews" desc="Each stops after 30 idle minutes.">
      <div className="k-sgroup__card" aria-busy={!list.data && !list.error ? true : undefined}>
        {rows.map((c) => (
          <PreviewRow key={c.id} c={c} busy={!!handling[c.projectSlug] && !handling[c.projectSlug].done} stopped={!!handling[c.projectSlug]?.done} onStop={() => void stopIt(c)} onGone={gone} />
        ))}
        {!rows.length && !list.data && !list.error && (
          <div className="k-srow"><div className="k-srow__text"><span className="k-srow__label"><Skel w={96} /></span></div><div className="k-srow__control"><Skel w={72} /></div></div>
        )}
        {!rows.length && !list.data && list.error && (
          <div className="k-srow">
            <div className="k-srow__text"><span className="k-srow__label" role="status">{loadFailed(list.error, 'Running previews')}</span></div>
            <div className="k-srow__control"><button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => void list.refetch()}><span className="k-btn__label">Try again</span></button></div>
          </div>
        )}
        {!rows.length && list.data && <div className="s-settings-empty" role="status"><span className="k-cinder" data-cinder="portrait" data-scale="2" data-mood="asleep" ref={mountCinder} />No previews running</div>}
      </div>
    </Group>
  );
}

/* ---------- the page ---------- */

const SECTIONS = [['set-key', 'API key'], ['set-limits', 'Limits'], ['set-concurrency', 'Concurrency'], ['set-builder', 'Builder'], ['set-previews', 'Running previews']] as const;

/** The section in view is the current one; a click jumps there at once (the page scrolls smoothly otherwise). */
function SectionNav() {
  const [current, setCurrent] = useState(0);
  const clickedAt = useRef(0);
  useEffect(() => {
    const spy = () => {
      if (Date.now() - clickedAt.current < 200) return;
      let cur = 0;
      SECTIONS.forEach(([id], i) => { if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 96) cur = i; });
      const root = document.documentElement;
      if (root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2) cur = SECTIONS.length - 1;
      setCurrent(cur);
    };
    spy();
    window.addEventListener('scroll', spy, { passive: true });
    window.addEventListener('resize', spy);
    return () => { window.removeEventListener('scroll', spy); window.removeEventListener('resize', spy); };
  }, []);
  return (
    <nav className="k-snav" aria-label="Settings sections">
      {SECTIONS.map(([id, name], i) => (
        <a
          key={id} className="k-snav__item" href={`#${id}`} aria-current={current === i ? 'true' : undefined}
          onClick={(e) => { e.preventDefault(); clickedAt.current = Date.now(); setCurrent(i); document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' }); }}
        >{name}</a>
      ))}
    </nav>
  );
}

export function SettingsView() {
  const admin = useAuthStore((st) => st.user?.roles?.includes('ADMIN') ?? false);
  const q = useSettings(admin);
  const s = q.data;
  const forbidden = !admin || whyFailed(q.error) === 'forbidden';
  const failed = !!q.error && !s && !q.isFetching;
  return (
    <div className="s-settings">
      <div className="k-set"><div className="k-set__page">
        <h1 className="k-set__title">Settings</h1>
        {forbidden ? (
          <div className="s-settings-state"><div className="s-settings-empty" role="status"><span className="k-cinder" data-cinder="portrait" data-scale="2" data-mood="asleep" ref={mountCinder} />Settings are for admins.</div></div>
        ) : failed ? (
          <div className="s-settings-state"><Notice kind="danger" action={{ label: 'Try again', onClick: () => void q.refetch() }}>{loadFailed(q.error, 'Settings')}</Notice></div>
        ) : (
          <>
            <SectionNav />
            <div className="k-set__body" aria-busy={!s ? true : undefined}>
              <KeyGroup s={s} />
              <LimitsGroup s={s} />
              <ConcurrencyGroup s={s} />
              <BuilderGroup s={s} />
              <PreviewsGroup enabled={admin} />
            </div>
          </>
        )}
      </div></div>
    </div>
  );
}
