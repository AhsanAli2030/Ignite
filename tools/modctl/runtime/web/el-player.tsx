'use client';

/**
 * Kit element `mediaPlayer`: a video or a sound, played in the page with the browser's own <video>/<audio> and a control
 * bar of the kit's: play, a seek bar with what has loaded and the time under the pointer, the time, volume and mute, speed
 * (0.5–2×), captions when there are some, picture in picture and full screen for video. It plays a record's video or audio
 * field (a list of them is a playlist), a `value`, or the rows of a `source` (`media` names their field). Each person's
 * place is remembered (remember.ts: one key per record and field, a position per track), so coming back offers "Resume
 * from 3:12"; at 95% a track counts as finished, is ticked, and `onComplete` runs (a "lesson watched" action).
 *
 * Variants: `theatre` (wide, controls laid over the picture, a title bar while the pointer moves), `inline` (a card: the
 * picture, the controls under it, then the title and description), `playlist` (the player beside a list of tracks with the
 * one playing marked, previous / next, the next one starting by itself) and `mini` (a compact bar for a podcast or a voice
 * note: a round play button, a waveform that fills as it plays, the time).
 */
import * as React from 'react';
import { AudioLines, Captions, CaptionsOff, CircleCheck, Download, Film, LoaderCircle, Maximize, Minimize, Music, Pause, PictureInPicture2, Play, RotateCcw, SkipBack, SkipForward, TriangleAlert, Volume1, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { recordLabel } from './format';
import { imageUrl } from './image';
import { asFile, fileHref, type FileValue } from './kinds';
import { useRemembered } from './remember';
import { t } from './text';
import { locale, useRun, useViewList, type RunSpec, type ViewQuery, type ViewRow } from './view-hooks';

const EL = 'mediaPlayer';
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)(\?|#|$)/i;
const DONE_AT = 0.95;
const PREFS = 'cc-media-prefs';

type Kind = 'video' | 'audio';
interface Track {
  key: string;
  url: string;
  kind: Kind;
  title: string;
  text?: string;
  cover?: string;
  name?: string;
  row?: ViewRow;
}
/** Where a person stopped in one track: seconds in, its length, and whether they finished it. */
interface Spot {
  t: number;
  d: number;
  done?: boolean;
}

export interface MediaPlayerProps extends ElBase {
  record?: ViewRow | null;
  field?: string;
  value?: unknown;
  kind?: Kind;
  label?: string;
  description?: string;
  poster?: unknown;
  captions?: unknown;
  source?: ViewQuery;
  media?: string;
  title?: (r: ViewRow) => string;
  text?: (r: ViewRow) => string;
  cover?: (r: ViewRow) => unknown;
  onComplete?: { spec: RunSpec; record: ViewRow | null };
  autoplayNext?: boolean;
  resume?: boolean;
}

/** "3:12", "1:02:09". */
export function clock(sec: number): string {
  const v = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
  const s = v % 60;
  const m = Math.floor(v / 60) % 60;
  const h = Math.floor(v / 3600);
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Bars that look like speech when the sound itself can't be read: the same for the same file. */
function seededBars(seed: string, n: number): number[] {
  let x = hash(seed) || 1;
  const out: number[] = [];
  let prev = 0.5;
  for (let i = 0; i < n; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const r = ((x >>> 0) % 1000) / 1000;
    prev = prev * 0.45 + r * 0.55;
    out.push(0.18 + prev * 0.82);
  }
  return out;
}

/** The loudness of a sound in `n` slices (its waveform), read from the file in the browser; null until known or when it can't be. */
function usePeaks(url: string | undefined, on: boolean, n: number): number[] | null {
  const [peaks, setPeaks] = React.useState<number[] | null>(null);
  React.useEffect(() => {
    setPeaks(null);
    if (!on || !url || typeof window === 'undefined' || typeof OfflineAudioContext === 'undefined') return;
    let live = true;
    (async () => {
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) return;
      if (Number(res.headers.get('content-length') ?? 0) > 12_000_000) return;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 12_000_000) return;
      const audio = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(buf);
      const data = audio.getChannelData(0);
      const step = Math.max(1, Math.floor(data.length / n));
      const out: number[] = [];
      for (let i = 0; i < n; i++) {
        let max = 0;
        for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 16) max = Math.max(max, Math.abs(data[j]));
        out.push(max);
      }
      const top = Math.max(...out, 0.0001);
      if (live) setPeaks(out.map((p) => 0.12 + (p / top) * 0.88));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url, on, n]);
  return peaks;
}

function kindOf(f: FileValue, given?: Kind): Kind {
  if (f.kind === 'audio' || /^audio\//.test(f.mime ?? '') || AUDIO_EXT.test(f.url) || /^\/demo\/audio\//.test(f.url)) return 'audio';
  if (f.kind === 'video' || /^video\//.test(f.mime ?? '')) return 'video';
  return given ?? 'video';
}

const prettyName = (n?: string) => (n ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim();

function readPrefs(): { volume?: number; muted?: boolean; rate?: number } {
  try {
    return JSON.parse(localStorage.getItem(PREFS) ?? '{}') as { volume?: number; muted?: boolean; rate?: number };
  } catch {
    return {};
  }
}
function writePrefs(p: { volume?: number; muted?: boolean; rate?: number }) {
  try {
    localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...p }));
  } catch {
    /* private mode: the choice lasts this visit */
  }
}

const BTN = 'inline-flex size-9 shrink-0 items-center justify-center rounded-full outline-none transition hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 motion-reduce:transition-none';
const BTN_CARD = 'inline-flex size-9 shrink-0 items-center justify-center rounded-full text-foreground outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 motion-reduce:transition-none';

/** The seek bar: a slider over the time, with what has loaded, the time under the pointer, and a waveform for `mini`. */
function Seek({
  time,
  duration,
  buffered,
  onSeek,
  label,
  dark,
  bars,
  parts,
}: {
  time: number;
  duration: number;
  buffered: number;
  onSeek: (t: number, done: boolean) => void;
  label: string;
  dark: boolean;
  bars?: number[];
  parts?: Record<string, string>;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  const [drag, setDrag] = React.useState<number | null>(null);
  const known = duration > 0 && Number.isFinite(duration);
  const at = drag ?? time;
  const ratio = known ? Math.min(1, Math.max(0, at / duration)) : 0;
  const rtl = () => !!ref.current && getComputedStyle(ref.current).direction === 'rtl';
  const ratioAt = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width)));
    return rtl() ? 1 - p : p;
  };
  const key = (e: React.KeyboardEvent) => {
    if (!known) return;
    const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 10, PageDown: -10 }[e.key as 'ArrowRight'];
    const flip = (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && rtl() ? -1 : 1;
    if (step !== undefined) onSeek(Math.min(duration, Math.max(0, time + step * flip)), true);
    else if (e.key === 'Home') onSeek(0, true);
    else if (e.key === 'End') onSeek(Math.max(0, duration - 0.5), true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const bufferedRatio = known ? Math.min(1, buffered / duration) : 0;
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={known ? 0 : -1}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={known ? Math.round(duration) : 0}
      aria-valuenow={Math.round(at)}
      aria-valuetext={t('el.mediaPlayer.timeOf', { at: clock(at), total: known ? clock(duration) : '—' })}
      aria-disabled={!known || undefined}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (!known || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = ratioAt(e.clientX) * duration;
        setDrag(v);
        onSeek(v, false);
      }}
      onPointerMove={(e) => {
        if (!known) return;
        const v = ratioAt(e.clientX) * duration;
        setHover(v);
        if (drag !== null) {
          setDrag(v);
          onSeek(v, false);
        }
      }}
      onPointerUp={(e) => {
        if (drag === null) return;
        onSeek(ratioAt(e.clientX) * duration, true);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
      {...part(EL, 'seek', parts, cn('group/seek relative flex min-w-0 flex-1 cursor-pointer touch-none select-none items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring', bars ? 'h-9' : 'h-5'), drag !== null ? 'dragging' : undefined)}
    >
      {bars ? (
        <span aria-hidden className="flex h-full w-full items-center gap-[2px]">
          {bars.map((b, i) => {
            const played = (i + 0.5) / bars.length <= ratio;
            return <span key={i} style={{ height: `${Math.round(b * 100)}%` }} className={cn('min-w-[2px] flex-1 rounded-full transition-colors motion-reduce:transition-none', played ? 'bg-primary' : 'bg-muted-foreground/30')} />;
          })}
        </span>
      ) : (
        <span aria-hidden className={cn('relative h-1 w-full overflow-hidden rounded-full transition-[height] group-hover/seek:h-1.5 motion-reduce:transition-none', dark ? 'bg-white/25' : 'bg-muted')}>
          <span className={cn('absolute inset-y-0 start-0 rounded-full', dark ? 'bg-white/40' : 'bg-muted-foreground/30')} style={{ width: `${bufferedRatio * 100}%` }} />
          <span {...part(EL, 'progress', parts, 'absolute inset-y-0 start-0 rounded-full bg-primary')} style={{ width: `${ratio * 100}%` }} />
        </span>
      )}
      {!bars ? <span aria-hidden className="pointer-events-none absolute top-1/2 size-3 -translate-y-1/2 rounded-full bg-primary opacity-0 shadow ring-2 ring-background transition-opacity group-hover/seek:opacity-100 group-focus-visible/seek:opacity-100 motion-reduce:transition-none" style={{ insetInlineStart: `calc(${ratio * 100}% - 0.375rem)` }} /> : null}
      {hover !== null && known ? (
        <span aria-hidden {...part(EL, 'hoverTime', parts, 'pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-md bg-popover px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-popover-foreground shadow-md rtl:translate-x-1/2')} style={{ insetInlineStart: `${(hover / duration) * 100}%` }}>
          {clock(hover)}
        </span>
      ) : null}
    </div>
  );
}

/** The speed menu: a button that opens a menu of speeds inside the player (so it shows in full screen too). */
function RateMenu({ rate, setRate, dark, parts, compact }: { rate: number; setRate: (r: number) => void; dark: boolean; parts?: Record<string, string>; compact?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  React.useEffect(() => {
    if (!open) return;
    const i = Math.max(0, RATES.indexOf(rate));
    requestAnimationFrame(() => menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]')[i]?.focus());
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus();
    else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus();
    else if (e.key === 'Home') items[0]?.focus();
    else if (e.key === 'End') items[items.length - 1]?.focus();
    else if (e.key === 'Escape' || e.key === 'Tab') return close();
    else return;
    e.preventDefault();
  };
  return (
    <span className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t('el.mediaPlayer.speedIs', { rate: rate.toLocaleString(locale()) })}
        onClick={() => setOpen((o) => !o)}
        {...part(EL, 'speed', parts, cn(dark ? BTN : BTN_CARD, 'w-auto min-w-9 px-2 text-xs font-semibold tabular-nums', compact && 'h-7 min-w-7 px-1.5'))}
      >
        {/* text-lint-ignore */}
        {`${rate.toLocaleString(locale())}×`}
      </button>
      {open ? (
        <div ref={menu} id={id} role="menu" aria-label={t('el.mediaPlayer.speed')} onKeyDown={onKey} {...part(EL, 'menu', parts, 'absolute bottom-full end-0 z-30 mb-2 grid min-w-28 gap-0.5 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg')}>
          {RATES.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={r === rate}
              tabIndex={-1}
              onClick={() => {
                setRate(r);
                close();
              }}
              className="flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-start text-sm tabular-nums outline-none hover:bg-muted focus-visible:bg-muted aria-checked:font-semibold"
            >
              {r === 1 ? t('el.mediaPlayer.normal') : `${r.toLocaleString(locale())}×`}
              {r === rate ? <span aria-hidden className="size-1.5 rounded-full bg-primary" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

export function ElMediaPlayer(props: MediaPlayerProps) {
  const { v, variant = 'theatre', studio, parts, className, record, field, value, kind: givenKind, label, description, poster, captions, source, media, title, text, cover, onComplete, autoplayNext = true, resume = true } = props;
  const list = useViewList(source ?? null);
  const run = useRun(onComplete?.spec ?? null);

  // ── what it plays ─────────────────────────────────────────────────────────────────────────────
  const rows = source ? list.rows : null;
  const raw = record && field ? record[field] : value;
  const tracks: Track[] = React.useMemo(() => {
    if (rows) {
      return rows
        .map((row): Track | null => {
          const one = row[media ?? ''];
          const f = asFile(Array.isArray(one) ? one[0] : one);
          const url = f ? fileHref(f) : null;
          if (!f || !url) return null;
          const art = cover?.(row);
          const artFile = asFile(art);
          return { key: String(row.id ?? url), url, kind: kindOf(f, givenKind), title: title?.(row) || recordLabel(row) || prettyName(f.name), text: text?.(row) || undefined, cover: artFile ? fileHref(artFile, 480) ?? undefined : undefined, name: f.name, row };
        })
        .filter((x): x is Track => !!x);
    }
    const files = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(asFile).filter((x): x is FileValue => !!x);
    return files
      .map((f, i): Track | null => {
        const url = fileHref(f);
        if (!url) return null;
        return { key: String(f.id ?? `${i}:${url}`), url, kind: kindOf(f, givenKind), title: files.length > 1 ? prettyName(f.name) || t('el.mediaPlayer.track', { n: String(i + 1) }) : label || prettyName(f.name), name: f.name, row: record ?? undefined };
      })
      .filter((x): x is Track => !!x);
  }, [rows, raw, media, title, text, cover, givenKind, label, record]);

  // one remembered key per record and field (or per entity and field for a source's rows): a spot per track
  const rememberKey = source ? `media:${source.entity}:${media ?? ''}` : `media:${record?.id ?? (typeof raw === 'string' ? `u${hash(raw)}` : 'value')}:${field ?? 'value'}`;
  const [savedRaw, remember, known] = useRemembered(rememberKey, !!v.user);
  const [spots, setSpots] = React.useState<Record<string, Spot>>({});
  React.useEffect(() => {
    if (savedRaw && typeof savedRaw === 'object') setSpots((s) => ({ ...(savedRaw as Record<string, Spot>), ...s }));
  }, [savedRaw]);
  const spotsRef = React.useRef(spots);
  spotsRef.current = spots;
  const lastWrite = React.useRef(0);
  const rememberRef = React.useRef(remember);
  rememberRef.current = remember;
  const keep = React.useCallback(
    (key: string, s: Spot, now = false) => {
      const next = { ...spotsRef.current, [key]: s };
      spotsRef.current = next;
      setSpots(next);
      if (!resume) return;
      if (now || Date.now() - lastWrite.current > 30_000) {
        lastWrite.current = Date.now();
        void rememberRef.current(next);
      }
    },
    [resume],
  );

  const [index, setIndex] = React.useState(0);
  const track = tracks[Math.min(index, Math.max(0, tracks.length - 1))] as Track | undefined;
  const isVideo = track?.kind === 'video';
  const posterUrl = (() => {
    const f = asFile(poster);
    return f ? (fileHref(f, 1600) ?? undefined) : track?.cover;
  })();
  const captionsUrl = (() => {
    const f = asFile(captions);
    return f ? (fileHref(f) ?? undefined) : undefined;
  })();

  // ── the element and its state ─────────────────────────────────────────────────────────────────
  const mediaRef = React.useRef<HTMLMediaElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [buffered, setBuffered] = React.useState(0);
  const [volume, setVolume] = React.useState(1);
  const [muted, setMuted] = React.useState(false);
  const [rate, setRateState] = React.useState(1);
  const [waiting, setWaiting] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [cc, setCc] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const [pip, setPip] = React.useState(false);
  const [idle, setIdle] = React.useState(false);
  const [offer, setOffer] = React.useState<number | null>(null);
  const [said, setSaid] = React.useState('');
  const wantPlay = React.useRef(false);
  const finished = React.useRef(new Set<string>());
  const idleTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintId = React.useId();
  // known only in the browser (the server's first drawing has no picture-in-picture button, so both agree)
  const [canPip, setCanPip] = React.useState(false);
  React.useEffect(() => setCanPip(!!(document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled), []);

  // the person's volume and speed, kept in this browser
  React.useEffect(() => {
    const p = readPrefs();
    if (typeof p.volume === 'number') setVolume(p.volume);
    if (typeof p.muted === 'boolean') setMuted(p.muted);
    if (typeof p.rate === 'number' && RATES.includes(p.rate)) setRateState(p.rate);
  }, []);
  React.useEffect(() => {
    const m = mediaRef.current;
    if (!m) return;
    m.volume = volume;
    m.muted = muted;
    m.playbackRate = rate;
  });

  // a new track: start again from nothing
  React.useEffect(() => {
    setTime(0);
    setDuration(0);
    setBuffered(0);
    setFailed(false);
    setReady(false);
    setOffer(null);
  }, [track?.url]);

  // where this person stopped, offered once the length is known
  React.useEffect(() => {
    if (!resume || !track || !ready || !known) return;
    const s = spotsRef.current[track.key];
    // a few seconds in and not at the very end: 5 s for a long film, a tenth of a short clip (a 10 s sample resumes after 1 s)
    const edge = Math.min(5, Math.max(1, (duration || s?.d || 50) / 10));
    if (s && !s.done && s.t > edge && (!duration || s.t < duration - edge) && time < 2) setOffer(s.t);
  }, [track?.key, ready, known, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = React.useCallback(
    (now = false) => {
      const m = mediaRef.current;
      if (!m || !track || !Number.isFinite(m.duration) || !m.duration) return;
      const prev = spotsRef.current[track.key];
      const at = Math.round(m.currentTime);
      // nothing to remember: never really started, or the same place as last time
      if ((!prev && at < Math.min(3, Math.max(1, m.duration / 10))) || (prev && prev.t === at && prev.d === Math.round(m.duration) && !now)) return;
      if (prev && now && prev.t === at && lastWrite.current > 0 && !finished.current.has(track.key)) return;
      keep(track.key, { t: Math.round(m.currentTime), d: Math.round(m.duration), ...(prev?.done || finished.current.has(track.key) ? { done: true } : {}) }, now);
    },
    [keep, track],
  );
  // leaving the page or the tab keeps the place (and so does the player going away)
  const saveRef = React.useRef(save);
  saveRef.current = save;
  React.useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && saveRef.current(true);
    const leave = () => saveRef.current(true);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      saveRef.current(true);
    };
  }, []);

  React.useEffect(() => {
    const on = () => setFull(!!frameRef.current && document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  React.useEffect(() => {
    const m = mediaRef.current;
    if (!m) return;
    const enter = () => setPip(true);
    const leave = () => setPip(false);
    m.addEventListener('enterpictureinpicture', enter);
    m.addEventListener('leavepictureinpicture', leave);
    return () => {
      m.removeEventListener('enterpictureinpicture', enter);
      m.removeEventListener('leavepictureinpicture', leave);
    };
  }, [track?.url]);
  React.useEffect(() => {
    const m = mediaRef.current;
    const tt = m?.textTracks?.[0];
    if (tt) tt.mode = cc ? 'showing' : 'hidden';
  }, [cc, captionsUrl, track?.url]);

  // ── actions ───────────────────────────────────────────────────────────────────────────────────
  const say = (s: string) => setSaid((p) => (p === s ? `${s} ` : s));
  const play = () => {
    const m = mediaRef.current;
    if (!m) return;
    setOffer(null);
    void m.play().catch(() => undefined);
  };
  const toggle = () => {
    const m = mediaRef.current;
    if (!m) return;
    if (m.paused || m.ended) play();
    else m.pause();
  };
  const seekTo = (s: number, announce = true) => {
    const m = mediaRef.current;
    if (!m || !Number.isFinite(m.duration)) return;
    m.currentTime = Math.min(m.duration, Math.max(0, s));
    setTime(m.currentTime);
    setOffer(null);
    if (announce) say(t('el.mediaPlayer.timeOf', { at: clock(m.currentTime), total: clock(m.duration) }));
  };
  const nudge = (d: number) => seekTo((mediaRef.current?.currentTime ?? 0) + d);
  const changeVolume = (x: number) => {
    const next = Math.min(1, Math.max(0, Math.round(x * 100) / 100));
    setVolume(next);
    setMuted(next === 0);
    writePrefs({ volume: next, muted: next === 0 });
    say(t('el.mediaPlayer.volumeIs', { n: String(Math.round(next * 100)) }));
  };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    writePrefs({ muted: next });
    say(next ? t('el.mediaPlayer.mutedNow') : t('el.mediaPlayer.volumeIs', { n: String(Math.round(volume * 100)) }));
  };
  const setRate = (r: number) => {
    setRateState(r);
    writePrefs({ rate: r });
    say(t('el.mediaPlayer.speedIs', { rate: r.toLocaleString(locale()) }));
  };
  const goFull = async () => {
    const f = frameRef.current;
    const m = mediaRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (f?.requestFullscreen) await f.requestFullscreen();
      else m?.webkitEnterFullscreen?.();
    } catch {
      m?.webkitEnterFullscreen?.();
    }
  };
  const togglePip = async () => {
    const m = mediaRef.current as HTMLVideoElement | null;
    try {
      if ((document as Document & { pictureInPictureElement?: Element | null }).pictureInPictureElement) await (document as Document & { exitPictureInPicture: () => Promise<void> }).exitPictureInPicture();
      else await (m as HTMLVideoElement & { requestPictureInPicture: () => Promise<unknown> })?.requestPictureInPicture();
    } catch {
      /* the browser said no (a sound, or a page not allowed): nothing changes */
    }
  };
  const goTrack = (i: number, autoplay = true) => {
    if (i < 0 || i >= tracks.length) return;
    save(true);
    wantPlay.current = autoplay;
    setIndex(i);
    say(t('el.mediaPlayer.nowPlaying', { title: tracks[i].title }));
  };
  const retry = () => {
    setFailed(false);
    mediaRef.current?.load();
  };

  const wake = () => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      if (!frameRef.current?.matches(':focus-within')) setIdle(true);
    }, 2600);
  };
  React.useEffect(() => () => void (idleTimer.current && clearTimeout(idleTimer.current)), []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest('[role="menu"]') || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return;
    const onButton = el.tagName === 'BUTTON' || el.tagName === 'A';
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((k === ' ' && !onButton) || k === 'k') toggle();
    else if (k === 'ArrowLeft') nudge(-5);
    else if (k === 'ArrowRight') nudge(5);
    else if (k === 'j') nudge(-10);
    else if (k === 'l') nudge(10);
    else if (k === 'ArrowUp') changeVolume((muted ? 0 : volume) + 0.05);
    else if (k === 'ArrowDown') changeVolume((muted ? 0 : volume) - 0.05);
    else if (k === 'm') toggleMute();
    else if (k === 'f' && isVideo) void goFull();
    else if (k === 'c' && captionsUrl) setCc((c) => !c);
    else if (k === 'Home') seekTo(0);
    else if (k === 'End') seekTo(duration - 0.5);
    else if (/^[0-9]$/.test(k) && duration) seekTo((Number(k) / 10) * duration);
    else if (e.key === '>' || e.key === '<') {
      const i = RATES.indexOf(rate) + (e.key === '>' ? 1 : -1);
      if (i >= 0 && i < RATES.length) setRate(RATES[i]);
    } else if (e.key === 'N' && e.shiftKey) goTrack(index + 1);
    else if (e.key === 'P' && e.shiftKey) goTrack(index - 1);
    else return;
    e.preventDefault();
    wake();
  };

  // ── nothing to play ───────────────────────────────────────────────────────────────────────────
  if (source && list.loading) {
    return <div aria-busy role="status" aria-label={t('el.mediaPlayer.loading')} data-variant={variant} {...part(EL, 'root', parts, cn('animate-pulse rounded-xl bg-muted motion-reduce:animate-none', variant === 'mini' ? 'h-14 ds-pill' : 'aspect-video', className), 'loading')} data-studio={studio} />;
  }
  if (!track) {
    const Icon = givenKind === 'audio' || variant === 'mini' ? Music : Film;
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('flex items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/40 text-sm text-muted-foreground', variant === 'mini' ? 'h-14 px-4 ds-pill' : 'aspect-video flex-col', className), 'empty')} data-studio={studio}>
        <Icon aria-hidden className={variant === 'mini' ? 'size-4' : 'size-8'} />
        <span>{source && list.error ? t('el.mediaPlayer.listFailed') : givenKind === 'audio' || variant === 'mini' ? t('el.mediaPlayer.noAudio') : t('el.mediaPlayer.noVideo')}</span>
      </div>
    );
  }

  const spot = spots[track.key];
  const done = !!spot?.done || finished.current.has(track.key);
  const multi = tracks.length > 1;
  const overlay = variant === 'theatre' || variant === 'playlist';
  const dark = overlay && isVideo;
  const heading = label ?? track.title;

  // ── the media element ─────────────────────────────────────────────────────────────────────────
  const events = {
    onLoadStart: () => setWaiting(true),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setDuration(e.currentTarget.duration);
      setReady(true);
      setWaiting(false);
      if (wantPlay.current) {
        wantPlay.current = false;
        play();
      }
    },
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(e.currentTarget.duration),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const m = e.currentTarget;
      setTime(m.currentTime);
      if (offer !== null && m.currentTime > 12) setOffer(null);
      if (m.duration && m.currentTime / m.duration >= DONE_AT && !finished.current.has(track.key) && !spotsRef.current[track.key]?.done) {
        finished.current.add(track.key);
        keep(track.key, { t: 0, d: Math.round(m.duration), done: true }, true);
        say(t('el.mediaPlayer.finished', { title: track.title }));
        const row = onComplete?.record ?? track.row ?? record ?? null;
        if (onComplete && run.allowed(row)) void run.run(row).catch(() => undefined);
      } else if (!m.paused) save();
    },
    onProgress: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const m = e.currentTarget;
      const b = m.buffered;
      let end = 0;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= m.currentTime + 1) end = Math.max(end, b.end(i));
      setBuffered(end);
    },
    onWaiting: () => setWaiting(true),
    onCanPlay: () => setWaiting(false),
    onPlaying: () => {
      setWaiting(false);
      setPlaying(true);
    },
    onPlay: () => {
      setPlaying(true);
      wake();
    },
    onPause: () => {
      setPlaying(false);
      setIdle(false);
      save(true);
    },
    onEnded: () => {
      setPlaying(false);
      setIdle(false);
      save(true);
      if (autoplayNext && index < tracks.length - 1) goTrack(index + 1);
    },
    onError: () => {
      setFailed(true);
      setWaiting(false);
      setPlaying(false);
    },
  };
  const mediaEl = isVideo ? (
    <video
      key={track.url}
      ref={(n) => void (mediaRef.current = n)}
      src={track.url}
      poster={posterUrl ? imageUrl(posterUrl, 1600) : undefined}
      preload="metadata"
      playsInline
      onClick={toggle}
      aria-label={heading}
      aria-describedby={hintId}
      {...events}
      {...part(EL, 'media', parts, cn('size-full bg-[var(--scrim,#000)] object-contain', variant === 'mini' && 'hidden'))}
    >
      {captionsUrl ? <track kind="captions" src={captionsUrl} srcLang={locale().slice(0, 2)} label={t('el.mediaPlayer.captions')} /> : null}
    </video>
  ) : (
    <audio key={track.url} ref={(n) => void (mediaRef.current = n)} src={track.url} preload="metadata" aria-label={heading} {...events} {...part(EL, 'media', parts, 'hidden')}>
      {captionsUrl ? <track kind="captions" src={captionsUrl} srcLang={locale().slice(0, 2)} label={t('el.mediaPlayer.captions')} /> : null}
    </audio>
  );

  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const b = dark ? BTN : BTN_CARD;
  const timeText = (
    <span {...part(EL, 'time', parts, cn('shrink-0 text-xs font-medium tabular-nums', dark ? 'text-white/90' : 'text-muted-foreground'))}>
      {/* text-lint-ignore */}
      {`${clock(time)} / ${duration ? clock(duration) : '–:––'}`}
    </span>
  );
  const playBtn = (big = false) => (
    <button
      type="button"
      onClick={toggle}
      disabled={failed}
      aria-label={playing ? t('el.mediaPlayer.pause') : t('el.mediaPlayer.play')}
      {...part(EL, big ? 'bigPlay' : 'play', parts, big ? 'inline-flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transition-none' : b)}
    >
      {playing ? <Pause aria-hidden className={big ? 'size-7' : 'size-4.5'} fill="currentColor" /> : <Play aria-hidden className={cn(big ? 'size-7' : 'size-4.5', 'translate-x-px')} fill="currentColor" />}
    </button>
  );
  const volume_ = (
    <span className="group/vol flex items-center">
      <button type="button" onClick={toggleMute} aria-label={muted ? t('el.mediaPlayer.unmute') : t('el.mediaPlayer.mute')} aria-pressed={muted} {...part(EL, 'mute', parts, b)}>
        <VolIcon aria-hidden className="size-4.5" />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(e) => changeVolume(Number(e.target.value))}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={t('el.mediaPlayer.volume')}
        aria-valuetext={t('el.mediaPlayer.volumeIs', { n: String(Math.round((muted ? 0 : volume) * 100)) })}
        {...part(EL, 'volume', parts, cn('hidden h-1 cursor-pointer accent-[var(--primary)] transition-[width] sm:block motion-reduce:transition-none', overlay ? 'w-0 opacity-0 group-hover/vol:w-20 group-hover/vol:opacity-100 focus-visible:w-20 focus-visible:opacity-100 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100' : 'w-20'))}
      />
    </span>
  );
  const extras = (
    <>
      {captionsUrl ? (
        <button type="button" onClick={() => setCc((c) => !c)} aria-pressed={cc} aria-label={t('el.mediaPlayer.captions')} {...part(EL, 'captions', parts, b)}>
          {cc ? <Captions aria-hidden className="size-4.5" /> : <CaptionsOff aria-hidden className="size-4.5" />}
        </button>
      ) : null}
      <RateMenu rate={rate} setRate={setRate} dark={dark} parts={parts} />
      {isVideo && canPip ? (
        <button type="button" onClick={() => void togglePip()} aria-pressed={pip} aria-label={t('el.mediaPlayer.pip')} {...part(EL, 'pip', parts, cn(b, 'hidden sm:inline-flex'))}>
          <PictureInPicture2 aria-hidden className="size-4.5" />
        </button>
      ) : null}
      {isVideo ? (
        <button type="button" onClick={() => void goFull()} aria-label={full ? t('el.mediaPlayer.exitFullscreen') : t('el.mediaPlayer.fullscreen')} {...part(EL, 'fullscreen', parts, b)}>
          {full ? <Minimize aria-hidden className="size-4.5" /> : <Maximize aria-hidden className="size-4.5" />}
        </button>
      ) : null}
    </>
  );
  const steps = multi ? (
    <>
      <button type="button" onClick={() => goTrack(index - 1)} disabled={index === 0} aria-label={t('el.mediaPlayer.previous')} {...part(EL, 'prev', parts, b)}>
        <SkipBack aria-hidden className="size-4" fill="currentColor" />
      </button>
      <button type="button" onClick={() => goTrack(index + 1)} disabled={index >= tracks.length - 1} aria-label={t('el.mediaPlayer.next')} {...part(EL, 'next', parts, b)}>
        <SkipForward aria-hidden className="size-4" fill="currentColor" />
      </button>
    </>
  ) : null;
  const seek = <Seek time={time} duration={duration} buffered={buffered} onSeek={(s, commit) => (commit ? seekTo(s, false) : setTime(s), mediaRef.current && !commit && (mediaRef.current.currentTime = s))} label={t('el.mediaPlayer.seek')} dark={dark} parts={parts} />;
  const controls = (
    <div
      role="group"
      aria-label={t('el.mediaPlayer.controls')}
      {...part(
        EL,
        'controls',
        parts,
        overlay
          ? cn('absolute inset-x-0 bottom-0 z-10 grid gap-1 bg-gradient-to-t px-3 pb-2 pt-10 transition-opacity duration-300 motion-reduce:transition-none', isVideo ? 'from-black/75 via-black/35 to-transparent text-white' : 'from-card via-card/90 to-transparent text-foreground', idle && playing && 'pointer-events-none opacity-0')
          : 'grid gap-1 border-t border-border bg-card px-3 pb-2 pt-1.5 text-foreground',
      )}
    >
      {seek}
      <div className="flex items-center gap-0.5">
        {playBtn()}
        {steps}
        {volume_}
        <span className="ms-1.5">{timeText}</span>
        <span className="flex-1" />
        {done ? (
          <span {...part(EL, 'done', parts, cn('me-1 hidden items-center gap-1 text-xs font-medium sm:inline-flex', dark ? 'text-white/90' : 'text-success'))}>
            <CircleCheck aria-hidden className="size-3.5" />
            {t('el.mediaPlayer.watched')}
          </span>
        ) : null}
        {extras}
      </div>
    </div>
  );
  const states = (
    <>
      {waiting && !failed ? (
        <span role="status" aria-label={t('el.mediaPlayer.loading')} {...part(EL, 'loading', parts, 'pointer-events-none absolute inset-0 z-[5] flex items-center justify-center')}>
          <LoaderCircle aria-hidden className={cn('size-10 animate-spin motion-reduce:animate-none', isVideo ? 'text-white' : 'text-muted-foreground')} />
        </span>
      ) : null}
      {failed ? (
        <div role="alert" {...part(EL, 'error', parts, 'absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/95 p-4 text-center text-sm text-foreground')}>
          <TriangleAlert aria-hidden className="size-7 text-warning" />
          <p className="font-medium">{t('el.mediaPlayer.failed')}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{t('el.mediaPlayer.failedHint')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={retry} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
              <RotateCcw aria-hidden className="size-4" />
              {t('el.mediaPlayer.retry')}
            </button>
            <a href={track.url} download={track.name} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
              <Download aria-hidden className="size-4" />
              {t('el.mediaPlayer.download')}
            </a>
          </div>
        </div>
      ) : null}
      {offer !== null && !failed ? (
        <div {...part(EL, 'resume', parts, 'absolute start-3 top-3 z-20 flex flex-wrap items-center gap-1.5 rounded-full border border-border bg-popover/95 p-1 text-popover-foreground shadow-lg backdrop-blur ds-pill')}>
          <button type="button" onClick={() => (seekTo(offer, false), play())} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring">
            <Play aria-hidden className="size-3.5" fill="currentColor" />
            {t('el.mediaPlayer.resumeFrom', { at: clock(offer) })}
          </button>
          <button type="button" onClick={() => (seekTo(0, false), play())} className="inline-flex h-8 items-center rounded-full px-3 text-xs font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.mediaPlayer.startOver')}
          </button>
        </div>
      ) : null}
    </>
  );
  const hint = (
    <>
      <span id={hintId} className="sr-only">
        {t('el.mediaPlayer.keys')}
      </span>
      <span role="status" aria-live="polite" className="sr-only">
        {said}
      </span>
    </>
  );
  /** What stands in for the picture of a sound: its cover, or a quiet wash with a note. */
  const art = (cls: string) =>
    posterUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl(posterUrl, 900)} alt="" {...part(EL, 'cover', parts, cn('object-cover', cls))} />
    ) : (
      <span aria-hidden {...part(EL, 'cover', parts, cn('flex items-center justify-center bg-gradient-to-br from-primary/25 via-muted to-chart-2/25 text-primary', cls))}>
        <AudioLines className="size-1/3 max-h-16 max-w-16" />
      </span>
    );

  // ── mini: a compact bar ───────────────────────────────────────────────────────────────────────
  if (variant === 'mini') {
    return (
      <MiniBar
        {...{ track, heading, variant, parts, className, playing, failed, time, duration, rate, setRate, toggle, onKey, done, offer, retry }}
        seekTo={(s: number) => seekTo(s, false)}
        play={play}
        media={mediaEl}
        hint={hint}
      />
    );
  }

  const stage = (cls: string) => (
    <div
      ref={frameRef}
      role="region"
      aria-roledescription={t('el.mediaPlayer.player')}
      aria-label={heading}
      tabIndex={-1}
      onKeyDown={onKey}
      onPointerMove={overlay ? wake : undefined}
      onFocus={overlay ? () => setIdle(false) : undefined}
      {...part(EL, 'frame', parts, cn('group/frame relative isolate overflow-hidden outline-none', full ? 'flex flex-col bg-[var(--scrim,#000)]' : '', idle && playing && overlay && 'cursor-none', cls), playing ? 'playing' : 'paused')}
    >
      <div className={cn('relative', full ? 'min-h-0 flex-1' : isVideo ? 'aspect-video' : overlay ? 'aspect-[21/9] min-h-48' : '')}>
        {isVideo ? mediaEl : (
          <>
            {mediaEl}
            {overlay ? <span className="absolute inset-0">{art('size-full')}</span> : null}
          </>
        )}
        {overlay && isVideo ? (
          <div {...part(EL, 'titleBar', parts, cn('pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-3 text-white transition-opacity duration-300 motion-reduce:transition-none', playing && idle ? 'opacity-0' : playing ? 'opacity-0 group-hover/frame:opacity-100 group-focus-within/frame:opacity-100' : 'opacity-100'))}>
            <p className="truncate text-sm font-semibold">{heading}</p>
            {multi ? <p className="text-xs text-white/75">{t('el.mediaPlayer.trackOf', { at: String(index + 1), count: String(tracks.length) })}</p> : null}
          </div>
        ) : null}
        {overlay && !playing && !failed && offer === null ? (
          <span className="absolute inset-0 z-[6] flex items-center justify-center">{playBtn(true)}</span>
        ) : null}
        {!overlay && isVideo && !playing && !failed && offer === null ? (
          <span className="pointer-events-none absolute inset-0 z-[6] flex items-center justify-center">
            <span className="pointer-events-auto">{playBtn(true)}</span>
          </span>
        ) : null}
        {states}
        {overlay ? controls : null}
      </div>
      {!overlay ? controls : null}
      {hint}
    </div>
  );

  if (variant === 'inline') {
    return (
      <article data-variant={variant} {...part(EL, 'root', parts, cn('overflow-hidden rounded-xl border border-border bg-card text-card-foreground', className))} data-studio={studio}>
        {isVideo ? (
          stage('')
        ) : (
          <>
            <div className="flex items-center gap-4 p-[var(--ds-pad,1rem)] pb-3">
              {art('size-20 shrink-0 rounded-lg sm:size-24')}
              <div className="min-w-0">
                <p className="ds-label text-xs text-muted-foreground">{t('el.mediaPlayer.listen')}</p>
                <h3 {...part(EL, 'title', parts, 'mt-0.5 line-clamp-2 text-base font-semibold text-foreground')}>{heading}</h3>
              </div>
            </div>
            {stage('')}
          </>
        )}
        {isVideo || description ? (
          <div {...part(EL, 'body', parts, 'grid gap-1 p-[var(--ds-pad,1rem)]')}>
            {isVideo ? (
              <div className="flex items-start justify-between gap-3">
                <h3 {...part(EL, 'title', parts, 'text-base font-semibold text-foreground')}>{heading}</h3>
                {done ? (
                  <span {...part(EL, 'badge', parts, 'inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success')}>
                    <CircleCheck aria-hidden className="size-3.5" />
                    {t('el.mediaPlayer.watched')}
                  </span>
                ) : null}
              </div>
            ) : null}
            {description ? <p {...part(EL, 'description', parts, 'text-sm text-muted-foreground')}>{description}</p> : null}
          </div>
        ) : null}
      </article>
    );
  }

  if (variant === 'playlist') {
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start', className))} data-studio={studio}>
        <div className="grid min-w-0 gap-3">
          {stage('rounded-xl bg-[var(--scrim,#000)]')}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 {...part(EL, 'title', parts, 'text-lg font-semibold text-foreground')}>{track.title}</h3>
              {track.text ? <p {...part(EL, 'description', parts, 'text-sm text-muted-foreground')}>{track.text}</p> : description ? <p {...part(EL, 'description', parts, 'text-sm text-muted-foreground')}>{description}</p> : null}
            </div>
            {done ? (
              <span {...part(EL, 'badge', parts, 'inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success')}>
                <CircleCheck aria-hidden className="size-3.5" />
                {t('el.mediaPlayer.watched')}
              </span>
            ) : null}
          </div>
        </div>
        <section aria-label={t('el.mediaPlayer.playlist')} {...part(EL, 'list', parts, 'overflow-hidden rounded-xl border border-border bg-card text-card-foreground')}>
          <header className="flex items-baseline justify-between gap-2 border-b border-border px-4 py-3">
            <h3 className="ds-label text-sm font-semibold">{t('el.mediaPlayer.playlist')}</h3>
            <span className="text-xs tabular-nums text-muted-foreground">{t('el.mediaPlayer.trackOf', { at: String(index + 1), count: String(tracks.length) })}</span>
          </header>
          <ol className="max-h-[28rem] overflow-y-auto p-1.5">
            {tracks.map((tr, i) => {
              const s = spots[tr.key];
              const fin = !!s?.done || finished.current.has(tr.key);
              const now = i === index;
              return (
                <li key={tr.key}>
                  <button
                    type="button"
                    onClick={() => (now ? toggle() : goTrack(i))}
                    aria-current={now ? 'true' : undefined}
                    aria-label={`${tr.title}${fin ? `, ${t('el.mediaPlayer.watched')}` : ''}${now ? `, ${playing ? t('el.mediaPlayer.playing') : t('el.mediaPlayer.paused')}` : ''}`}
                    {...part(EL, 'item', parts, cn('group/item flex w-full items-center gap-3 rounded-lg p-2 text-start outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', now && 'bg-muted'), now ? 'current' : fin ? 'done' : undefined)}
                  >
                    <span aria-hidden className="relative flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                      {tr.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imageUrl(tr.cover, 240)} alt="" className="absolute inset-0 size-full object-cover" />
                      ) : (
                        String(i + 1)
                      )}
                      {now ? (
                        <span {...part(EL, 'nowPlaying', parts, 'absolute inset-0 flex items-end justify-center gap-0.5 bg-black/45 pb-3')}>
                          {[0, 1, 2].map((k) => (
                            <span key={k} className={cn('w-1 rounded-full bg-white', playing ? 'animate-pulse motion-reduce:animate-none' : '')} style={{ height: `${[10, 16, 8][k]}px`, animationDelay: `${k * 150}ms` }} />
                          ))}
                        </span>
                      ) : null}
                    </span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className={cn('truncate text-sm', now ? 'font-semibold text-foreground' : 'font-medium text-foreground')}>{tr.title}</span>
                      {tr.text ? <span className="truncate text-xs text-muted-foreground">{tr.text}</span> : null}
                      {s && !fin && s.d ? (
                        <span aria-hidden className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-muted-foreground/20">
                          <span className="block h-full bg-primary" style={{ width: `${Math.min(100, (s.t / s.d) * 100)}%` }} />
                        </span>
                      ) : null}
                    </span>
                    {fin ? <CircleCheck aria-hidden className="size-4 shrink-0 text-success" /> : s?.d ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{clock(s.d)}</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    );
  }

  // theatre
  return (
    <div data-variant={variant} {...part(EL, 'root', parts, cn('overflow-hidden rounded-xl bg-[var(--scrim,#000)] shadow-sm', !isVideo && 'border border-border bg-card', className))} data-studio={studio}>
      {stage('')}
    </div>
  );
}

/** `mini`: a round play button, a waveform that fills as it plays, the time left and the speed. */
function MiniBar({
  track,
  heading,
  variant,
  parts,
  className,
  playing,
  failed,
  time,
  duration,
  rate,
  setRate,
  toggle,
  onKey,
  done,
  offer,
  retry,
  seekTo,
  play,
  media,
  hint,
}: {
  track: Track;
  heading: string;
  variant: string;
  parts?: Record<string, string>;
  className?: string;
  playing: boolean;
  failed: boolean;
  time: number;
  duration: number;
  rate: number;
  setRate: (r: number) => void;
  toggle: () => void;
  onKey: (e: React.KeyboardEvent) => void;
  done: boolean;
  offer: number | null;
  retry: () => void;
  seekTo: (s: number) => void;
  play: () => void;
  media: React.ReactNode;
  hint: React.ReactNode;
}) {
  const BARS = 48;
  const peaks = usePeaks(track.kind === 'audio' ? track.url : undefined, true, BARS);
  const bars = React.useMemo(() => peaks ?? seededBars(track.url, BARS), [peaks, track.url]);
  return (
    <div
      role="region"
      aria-roledescription={t('el.mediaPlayer.player')}
      aria-label={heading}
      onKeyDown={onKey}
      data-variant={variant}
      {...part(EL, 'root', parts, cn('grid gap-1', className), playing ? 'playing' : 'paused')}
    >
      <div {...part(EL, 'frame', parts, 'flex min-h-14 items-center gap-3 rounded-full border border-border bg-card p-1.5 pe-3 text-card-foreground shadow-xs ds-pill sm:pe-4')}>
        {media}
        <button
          type="button"
          onClick={failed ? retry : toggle}
          aria-label={failed ? t('el.mediaPlayer.retry') : playing ? t('el.mediaPlayer.pause') : t('el.mediaPlayer.play')}
          {...part(EL, 'play', parts, 'inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none')}
        >
          {failed ? <RotateCcw aria-hidden className="size-4.5" /> : playing ? <Pause aria-hidden className="size-4.5" fill="currentColor" /> : <Play aria-hidden className="size-4.5 translate-x-px" fill="currentColor" />}
        </button>
        <div className="grid min-w-0 flex-1 gap-0.5">
          {failed ? (
            <p role="alert" {...part(EL, 'error', parts, 'truncate text-sm text-danger')}>
              {t('el.mediaPlayer.failed')}
            </p>
          ) : (
            <Seek time={time} duration={duration} buffered={duration} onSeek={(s, commit) => commit && seekTo(s)} label={t('el.mediaPlayer.seek')} dark={false} bars={bars} parts={parts} />
          )}
        </div>
        <span {...part(EL, 'time', parts, 'shrink-0 text-xs font-medium tabular-nums text-muted-foreground')}>
          {/* text-lint-ignore */}
          {playing || time > 0 ? `-${clock(Math.max(0, duration - time))}` : duration ? clock(duration) : '–:––'}
        </span>
        {done ? <CircleCheck aria-label={t('el.mediaPlayer.watched')} className="size-4 shrink-0 text-success" /> : null}
        <RateMenu rate={rate} setRate={setRate} dark={false} parts={parts} compact />
      </div>
      {offer !== null && !failed ? (
        <div {...part(EL, 'resume', parts, 'flex items-center gap-2 ps-3 text-xs text-muted-foreground')}>
          <button type="button" onClick={() => (seekTo(offer), play())} className="rounded font-semibold text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.mediaPlayer.resumeFrom', { at: clock(offer) })}
          </button>
        </div>
      ) : null}
      {hint}
    </div>
  );
}
