'use client';

/**
 * Settings (settings.html, Kiln SettingsRow): admins only. A switch and the builds-at-once choice apply as they change and
 * say so with a toast (writes go one at a time, the last one wins, a failed one puts the control back); the limits wait for
 * Save, keep what was typed when it fails (and when the page is left), and check each number with zod once typing pauses (the
 * interview's model and effort are selects that apply at once, and say the server's own words when it refuses one);
 * Stop on a running preview needs no confirmation. Not an admin, or a 403: one sentence, no form. A load that fails: one
 * sentence and Try again; a refresh that fails keeps what is shown and says it may be out of date. Every state keeps the page's shape.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EFFORTS, EFFORT_LABEL, modelLabel } from 'studio-shared';
import { FieldError } from '@/components/kiln/field-error';
import { Icon } from '@/components/kiln/icon';
import { Notice } from '@/components/kiln/notice';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSwap } from '@/components/kiln/use-swap';
import { useOnline } from '@/components/studio/states/connection';
import type { Container, Settings } from '@/lib/mock/studio/schemas';
import { keys, useContainers, useSettings, useStopPreview, useUpdateSettings } from '@/lib/studio/api';
import { useDetail } from '@/lib/studio/detail';
import { whyFailed, loadFailed, staleFailed } from '@/lib/studio/failure';
import { LIMITS, builtAgo, limitError, readDraft, refusedOrFailed, sameAs, saveFailed, uptime, writeDraft, type Draft, type Limit, type LimitKey } from '@/lib/studio/settings';
import { useAuthStore } from '@/lib/stores';
import { useDebounced } from '@/lib/use-debounced';
import { useAtOnce } from './use-at-once';
import './settings.css';

const omit = <T,>(o: Record<string, T>, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
const mountCinder = (el: HTMLElement | null) => { if (el) window.Kiln?.cinder.mount(el); };

/** The place of a value that is on its way. */
const Skel = ({ w = 120 }: { w?: number }) => <span className="s-settings-skel" style={{ '--w': `${w}px` } as React.CSSProperties} aria-hidden="true" />;

function Group({ id, title, desc, dirty, children }: { id: string; title: string; desc?: ReactNode; dirty?: boolean; children: ReactNode }) {
  return (
    <section className="k-sgroup s-settings-group" id={id} aria-labelledby={`${id}-t`} data-dirty={dirty ? '' : undefined}>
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
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </div>
      <div className="k-srow__control">{children}</div>
    </div>
  );
}

/* ---------- API key ---------- */

/** How Studio reaches Claude, as the "Billed to" row says it. */
const REACH = { subscription: 'Claude subscription', 'api-key': 'API key', 'interview-key': 'Claude subscription, interview on an API key' } as const;

/**
 * One row with a choice (Kiln SettingsRow, Select): a real select that applies as it changes. Its first choice, with the value '', is "as the server says"
 * (it clears the setting; `server` is what that is), selected while Settings holds nothing. A value that is not among the choices (set here, and no
 * longer priced) is shown, and cannot be picked again.
 */
function ChoiceRow({ label, name, id, value, server, choices, disabled, onPick }: {
  label: string; name: string; id: string; value: string | undefined; server: string; choices: { value: string; label: string }[]; disabled: boolean; onPick: (v: string) => void;
}) {
  const unlisted = !!value && !choices.some((c) => c.value === value);
  return (
    <Row label={label} htmlFor={id} name={name}>
      <span className="k-srow__select">
        <select className="k-input s-settings-choice" id={id} value={value ?? ''} disabled={disabled} onChange={(e) => onPick(e.target.value)}>
          <option value="">{value === undefined ? '' : `As the server says (${server})`}</option>
          {unlisted && <option value={value} disabled>{modelLabel(value)}</option>}
          {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <Icon name="caret-up-down" size="sm" />
      </span>
    </Row>
  );
}

/** The interview's model and effort: the only part of this section that is set here. Each applies at once; a refusal says why and puts the select back. */
function InterviewRows({ s }: { s?: Settings }) {
  const write = useUpdateSettings();
  const iv = s?.interview;
  const effortLabel = (e: string) => EFFORT_LABEL[e as keyof typeof EFFORT_LABEL] ?? e;
  // '' is "as the server says": nothing is held in Settings
  const [model, setModel] = useAtOnce(iv && (iv.set.model ? iv.model : ''), (v) => write.mutateAsync({ interview: { model: v || null } }), {
    done: (v) => (v ? `Interview model set to ${modelLabel(v)}` : 'Interview model is as the server says'),
    failed: (e, still) => refusedOrFailed(e, 'The interview model', `it’s still ${still ? modelLabel(still) : 'as the server says'}`),
  });
  const [level, setLevel] = useAtOnce(iv && (iv.set.effort ? iv.effort : ''), (v) => write.mutateAsync({ interview: { effort: v || null } }), {
    done: (v) => (v ? `Interview effort set to ${effortLabel(v)}` : 'Interview effort is as the server says'),
    failed: (e, still) => refusedOrFailed(e, 'The interview effort', `it’s still ${still ? effortLabel(still) : 'as the server says'}`),
  });
  return (
    <>
      <div className="k-sgroup__card">
        <ChoiceRow
          label="Interview model" name="interview.model" id="set-iv-model" value={model} disabled={!s} server={iv?.env.model ? modelLabel(iv.env.model) : 'not set'}
          choices={(iv?.models ?? []).map((m) => ({ value: m, label: modelLabel(m) }))} onPick={(v) => { if (v !== model) setModel(v); }}
        />
        <ChoiceRow
          label="Interview effort" name="interview.effort" id="set-iv-effort" value={level} disabled={!s} server={iv?.env.effort ? effortLabel(iv.env.effort) : 'not set'}
          choices={EFFORTS.map((e) => ({ value: e, label: EFFORT_LABEL[e] }))} onPick={(v) => { if (v !== level) setLevel(v); }}
        />
      </div>
      <p className="k-sgroup__desc s-settings-note">Used for the questions Studio asks. Planning and building use the models set on the server.</p>
    </>
  );
}

function KeyGroup({ s }: { s?: Settings }) {
  const sub = s?.auth === 'subscription';
  const missing = !!s && !s.apiKeyPresent;
  // always a hint, so the row is the same height before the data comes and in any mode
  const hint = !s ? <Skel w={140} /> : sub ? 'Not used with a subscription' : s.auth === 'interview-key' ? (missing ? 'The interview waits until a key is added' : 'Used for the interview and Home’s first read') : missing ? 'Builds wait until a key is added' : 'Used for every build';
  return (
    <Group id="set-key" title="API key" desc={<>Billing and the key are set on the server, not here.<span className="k-srow__tech"> studio/api/.env</span></>}>
      <div className="k-sgroup__card">
        <Row label="Billed to" name="STUDIO_CLAUDE_AUTH">
          <span className="s-settings-value" data-trunc>{s ? REACH[s.auth] : <Skel />}</span>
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
      <InterviewRows s={s} />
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
                  className="k-input" id={l.id} type="number" inputMode="decimal" min={l.min} max={l.max} step={l.step} value={text(l)} disabled={!s}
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
  const [savedOnly, setSavedOnly] = useAtOnce(s?.savedLooksOnly, (on) => write.mutateAsync({ savedLooksOnly: on }), {
    done: (on) => `Saved looks only turned ${on ? 'on' : 'off'}`,
    failed: (e, still) => saveFailed(e, 'Saved looks only', `it’s still ${still ? 'on' : 'off'}`),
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
        <Row
          label="Use saved looks only" name="savedLooksOnly"
          hint="On: every app and website wears the saved look that matches it best (a new one only when none can be used). Off: a saved look is used when it matches 7/10 or more, else Studio designs a new one."
        >
          <button
            type="button" className="k-switch" role="switch" aria-checked={!!savedOnly} aria-label="Use saved looks only" disabled={!s}
            onClick={() => setSavedOnly(!savedOnly)}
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
  const online = useOnline();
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
            <div className="k-srow__control"><button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-busy={list.isFetching || undefined} onClick={() => void list.refetch()}><span className="k-btn__label">Try again</span><span className="k-spinner" /></button></div>
          </div>
        )}
        {!rows.length && list.data && <div className="s-settings-empty" role="status"><span className="k-cinder" data-cinder="portrait" data-scale="2" data-mood="asleep" ref={mountCinder} />No previews running</div>}
      </div>
      {list.error && list.data && online && (
        <Notice kind="warning" action={whyFailed(list.error) === 'forbidden' ? undefined : { label: 'Try again', onClick: () => void list.refetch(), busy: list.isFetching }}>{staleFailed(list.error, 'Running previews')}</Notice>
      )}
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
    <nav className="k-snav s-settings-nav" aria-label="Settings sections">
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
  const online = useOnline();
  const admin = useAuthStore((st) => st.user?.roles?.includes('ADMIN') ?? false);
  const q = useSettings(admin);
  const s = q.data;
  const forbidden = !admin || whyFailed(q.error) === 'forbidden';
  const failed = !!q.error && !s;   // it stays while Try again asks again (busy), so the sentence and its button never come and go
  const stale = !!q.error && !!s && !forbidden;   // a refresh failed: what is shown stays, and says it may be old
  return (
    <div className="s-settings" data-k-fade>
      <div className="k-set"><div className="k-set__page">
        <h1 className="k-set__title">Settings</h1>
        {forbidden ? (
          <div className="s-settings-state"><div className="s-settings-empty" role="status"><span className="k-cinder" data-cinder="portrait" data-scale="2" data-mood="asleep" ref={mountCinder} />Settings are for admins.</div></div>
        ) : failed ? (
          <div className="s-settings-state"><Notice kind="danger" action={{ label: 'Try again', onClick: () => void q.refetch(), busy: q.isFetching }}>{loadFailed(q.error, 'Settings')}</Notice></div>
        ) : (
          <>
            {stale && online && (
              <div className="s-settings-state">
                <Notice kind="warning" action={{ label: 'Try again', onClick: () => void q.refetch(), busy: q.isFetching }}>{staleFailed(q.error, 'Settings')}</Notice>
              </div>
            )}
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
