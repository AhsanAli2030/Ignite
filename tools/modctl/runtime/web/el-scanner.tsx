'use client';

/**
 * Kit element `scanner`: reads a QR code or a barcode with the device's camera. It uses the browser's own
 * BarcodeDetector where there is one, else the `scan` engine (a WebAssembly reader); the camera, the viewfinder and
 * the scanning loop live here. Every state is drawn: the camera off (it starts only when asked: no prompt on page
 * load), asking, blocked (with how to allow it), no camera, not a secure page, a browser that can't read codes.
 * Several cameras can be switched; a torch is offered where the camera has one. A read flashes the frame (no beep)
 * and is announced; the last reads are listed to use again. Typing the code is always there (the keyboard path).
 *
 * What a read does: fills the enclosing form's `input`; or opens `to` with the code in the `param` query value
 * (default "code"); or runs `onScan` with the code as its input `inputName` (default "code"); with none of those it
 * shows the code to copy.
 *
 * Variants (structure): `viewfinder` (a large live camera panel, the typed code and recent reads beside it),
 * `sheet` (a button that opens the camera full screen in a sheet: best on phones), `button` (a text box with a camera
 * button in it that opens a compact camera in a popover).
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Camera, CameraOff, Check, Copy, Flashlight, FlashlightOff, Keyboard, Loader2, QrCode, RefreshCw, ScanLine, SwitchCamera, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { api, errorMessage } from './api';
import { Engine } from './engine';
import { part, usePrefersReducedMotion, type ElBase, type ElForm } from './el-kit';
import { t } from './text';
import { useRun, type RunSpec, type ViewRow } from './view-hooks';

const EL = 'scanner';
const RECENT = 'cc.scan.recent';
const FORMATS: Record<string, string> = {
  qr: 'qr_code',
  ean13: 'ean_13',
  ean8: 'ean_8',
  upca: 'upc_a',
  upce: 'upc_e',
  code128: 'code_128',
  code39: 'code_39',
  code93: 'code_93',
  itf: 'itf',
  codabar: 'codabar',
  datamatrix: 'data_matrix',
  pdf417: 'pdf417',
  aztec: 'aztec',
};
const FORMAT_NAME: Record<string, string> = Object.fromEntries(Object.entries(FORMATS).map(([k, v]) => [v, k]));

type Detect = (source: HTMLVideoElement) => Promise<{ rawValue: string; format: string }[]>;
type Cam = 'off' | 'starting' | 'live' | 'denied' | 'nocamera' | 'insecure' | 'unsupported' | 'error';
interface Read {
  code: string;
  format?: string;
  at: number;
}

interface NativeDetector {
  detect(src: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]>;
}
interface NativeDetectorClass {
  new (opts?: { formats?: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

function readRecent(): Read[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.code === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}
function keepRecent(list: Read[]) {
  try {
    localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 6)));
  } catch {
    /* storage blocked: the list lasts the visit */
  }
}

/** The detector: the browser's own when it reads the formats asked for, else the engine's (`engine: true`). */
function useDetector(formats: string[], wanted: boolean): { detect: Detect | null; engine: boolean; failed: boolean; onReady: (d: Detect) => void; onError: () => void } {
  const [detect, setDetect] = React.useState<Detect | null>(null);
  const [engine, setEngine] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const key = formats.join(',');
  React.useEffect(() => {
    if (!wanted || detect || engine) return;
    let live = true;
    (async () => {
      const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
      try {
        if (Native) {
          const have = await Native.getSupportedFormats();
          const want = key ? key.split(',').filter((f) => have.includes(f)) : have;
          if (want.length) {
            const d = new Native({ formats: want });
            if (live) setDetect(() => (src: HTMLVideoElement) => d.detect(src));
            return;
          }
        }
      } catch {
        /* fall through to the engine */
      }
      if (live) setEngine(true);
    })();
    return () => {
      live = false;
    };
  }, [wanted, key]); // eslint-disable-line react-hooks/exhaustive-deps
  // the engine has a while to arrive
  React.useEffect(() => {
    if (!engine || detect || failed) return;
    const timer = setTimeout(() => setFailed(true), 20000);
    return () => clearTimeout(timer);
  }, [engine, detect, failed]);
  return { detect, engine, failed, onReady: (d) => setDetect(() => d as Detect), onError: () => setFailed(true) };
}

/** The camera, its states and the viewfinder; `onCode` gets each new read. */
function CameraView({ formats, onCode, autoStart, compact, full, parts, onClose }: { formats: string[]; onCode: (code: string, format?: string) => boolean | void; autoStart?: boolean; compact?: boolean; full?: boolean; parts?: Record<string, string>; onClose?: () => void }) {
  const video = React.useRef<HTMLVideoElement>(null);
  const line = React.useRef<HTMLSpanElement>(null);
  const flashEl = React.useRef<HTMLSpanElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const [cam, setCam] = React.useState<Cam>('off');
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = React.useState<string | undefined>(undefined);
  const [torchable, setTorchable] = React.useState(false);
  const [torch, setTorch] = React.useState(false);
  const [hit, setHit] = React.useState<string | null>(null);
  const reduce = usePrefersReducedMotion();
  const det = useDetector(formats, cam !== 'off' || !!autoStart);
  const onCodeRef = React.useRef(onCode);
  onCodeRef.current = onCode;
  const last = React.useRef<{ code: string; at: number } | null>(null);

  const stop = React.useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setTorch(false);
  }, []);
  const start = React.useCallback(
    async (deviceId?: string) => {
      if (typeof window === 'undefined') return;
      if (!window.isSecureContext) return setCam('insecure');
      if (!navigator.mediaDevices?.getUserMedia) return setCam('nocamera');
      stop();
      setCam('starting');
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        stream.current = s;
        const v = video.current;
        if (v) {
          v.srcObject = s;
          await v.play().catch(() => undefined);
        }
        setCam('live');
        const track = s.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorchable(!!caps.torch);
        setDevice(track?.getSettings().deviceId ?? deviceId);
        const all = await navigator.mediaDevices.enumerateDevices();
        setDevices(all.filter((d) => d.kind === 'videoinput'));
      } catch (err) {
        const name = (err as { name?: string })?.name;
        setCam(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'nocamera' : 'error');
      }
    },
    [stop],
  );
  React.useEffect(() => {
    if (autoStart) void start();
    return stop;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a hidden page lets the camera go
  React.useEffect(() => {
    const on = () => {
      if (document.hidden && stream.current) {
        stop();
        setCam('off');
      }
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [stop]);
  // the scanning line moves (still, with reduced motion)
  React.useEffect(() => {
    const el = line.current;
    if (!el || cam !== 'live' || reduce) return;
    const a = el.animate([{ top: '12%' }, { top: '88%' }], { duration: 1800, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    return () => a.cancel();
  }, [cam, reduce]);
  // the loop: a frame every ~180ms while live
  React.useEffect(() => {
    if (cam !== 'live' || !det.detect) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const v = video.current;
      if (!live) return;
      if (v && v.readyState >= 2 && v.videoWidth) {
        try {
          const found = await det.detect!(v);
          const r = found.find((x) => x.rawValue);
          const now = Date.now();
          if (r && !(last.current && last.current.code === r.rawValue && now - last.current.at < 2500)) {
            last.current = { code: r.rawValue, at: now };
            setHit(r.rawValue);
            const f = flashEl.current;
            if (f) {
              if (reduce) {
                f.style.opacity = '1';
                setTimeout(() => (f.style.opacity = '0'), 600);
              } else f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-out' });
            }
            if (onCodeRef.current(r.rawValue, FORMAT_NAME[r.format] ?? r.format) === true) {
              stop();
              setCam('off');
              return;
            }
          } else if (last.current && now - last.current.at > 2500) setHit(null);
        } catch {
          /* a frame that couldn't be read: try the next */
        }
      }
      if (live) timer = setTimeout(tick, 180);
    };
    void tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [cam, det.detect, reduce, stop]);
  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as unknown as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorchable(false);
    }
  };
  const next = () => {
    if (devices.length < 2) return;
    const i = devices.findIndex((d) => d.deviceId === device);
    void start(devices[(i + 1) % devices.length].deviceId);
  };
  // no reader at all: the camera has nothing to do
  React.useEffect(() => {
    if (det.failed) stop();
  }, [det.failed, stop]);
  const state: Cam = det.failed && cam !== 'off' ? 'unsupported' : cam;
  const ctl = 'inline-flex size-10 items-center justify-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const message = (icon: React.ReactNode, title: string, body: string, action?: React.ReactNode) => (
    <div role={state === 'denied' || state === 'error' || state === 'unsupported' ? 'alert' : undefined} {...part(EL, 'message', parts, 'absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center')}>
      <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm">
        {icon}
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="max-w-xs text-xs text-muted-foreground">{body}</p>
      {action}
    </div>
  );
  const startBtn = (words: string) => (
    <button type="button" onClick={() => void start(device)} {...part(EL, 'start', parts, 'ds-shape mt-1 inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2')}>
      <Camera aria-hidden className="size-4" />
      {words}
    </button>
  );
  return (
    <div
      {...part(EL, 'camera', parts, cn('relative w-full overflow-hidden bg-muted', full ? 'h-full min-h-0 flex-1 rounded-none' : compact ? 'aspect-square rounded-lg' : 'aspect-[4/3] rounded-lg max-sm:aspect-square'), state)}
    >
      {det.engine && !det.detect && !det.failed ? (
        <div className="hidden">
          <Engine name="scan" props={{ formats, onReady: det.onReady, onError: det.onError }} fallback={<></>} />
        </div>
      ) : null}
      <video ref={video} playsInline muted aria-label={t('el.scanner.cameraView')} className={cn('absolute inset-0 size-full object-cover', state === 'live' ? 'opacity-100' : 'opacity-0')} />
      {state === 'live' ? (
        <>
          <span aria-hidden {...part(EL, 'frame', parts, cn('pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[62%] max-w-80 -translate-x-1/2 -translate-y-1/2 rounded-xl shadow-[0_0_0_100vmax_color-mix(in_oklab,var(--color-background)_45%,transparent)]', hit && 'ring-4 ring-success'))}>
            {(['start-0 top-0 border-s-4 border-t-4 rounded-ss-xl', 'end-0 top-0 border-e-4 border-t-4 rounded-se-xl', 'start-0 bottom-0 border-s-4 border-b-4 rounded-es-xl', 'end-0 bottom-0 border-e-4 border-b-4 rounded-ee-xl'] as const).map((c) => (
              <span key={c} className={cn('absolute size-8', hit ? 'border-success' : 'border-primary', c)} />
            ))}
            <span ref={line} {...part(EL, 'line', parts, cn('absolute inset-x-[8%] top-1/2 h-0.5 rounded-full bg-primary shadow-[0_0_12px_var(--color-primary)]', hit && 'bg-success'))} />
            <span ref={flashEl} className="absolute inset-0 rounded-xl bg-success/30 opacity-0" />
          </span>
          {!det.detect ? (
            <span className="absolute inset-x-0 bottom-3 mx-auto flex w-fit items-center gap-1.5 rounded-full bg-background/85 px-3 py-1 text-xs text-foreground shadow">
              <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
              {t('el.scanner.preparing')}
            </span>
          ) : hit ? (
            <span {...part(EL, 'hit', parts, 'absolute inset-x-3 bottom-3 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-1.5 truncate rounded-full bg-success px-3 py-1 text-xs font-semibold text-background shadow')}>
              <Check aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{hit}</span>
            </span>
          ) : (
            <span className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-background/85 px-3 py-1 text-xs text-foreground shadow">{t('el.scanner.aim')}</span>
          )}
          <div {...part(EL, 'controls', parts, 'absolute end-2 top-2 flex flex-col gap-2')}>
            {onClose ? (
              <button type="button" onClick={onClose} className={ctl}>
                <X aria-hidden className="size-4" />
                <span className="sr-only">{t('el.scanner.close')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  stop();
                  setCam('off');
                }}
                className={ctl}
              >
                <CameraOff aria-hidden className="size-4" />
                <span className="sr-only">{t('el.scanner.stop')}</span>
              </button>
            )}
            {devices.length > 1 ? (
              <button type="button" onClick={next} className={ctl}>
                <SwitchCamera aria-hidden className="size-4" />
                <span className="sr-only">{t('el.scanner.switch')}</span>
              </button>
            ) : null}
            {torchable ? (
              <button type="button" aria-pressed={torch} onClick={() => void toggleTorch()} className={cn(ctl, torch && 'bg-warning text-background hover:bg-warning')}>
                {torch ? <FlashlightOff aria-hidden className="size-4" /> : <Flashlight aria-hidden className="size-4" />}
                <span className="sr-only">{t('el.scanner.torch')}</span>
              </button>
            ) : null}
          </div>
        </>
      ) : state === 'starting' ? (
        message(<Loader2 className="size-5 animate-spin motion-reduce:animate-none" />, t('el.scanner.starting'), t('el.scanner.startingBody'))
      ) : state === 'denied' ? (
        message(<CameraOff className="size-5" />, t('el.scanner.denied'), t('el.scanner.deniedBody'), startBtn(t('el.scanner.tryAgain')))
      ) : state === 'nocamera' ? (
        message(<CameraOff className="size-5" />, t('el.scanner.noCamera'), t('el.scanner.noCameraBody'), startBtn(t('el.scanner.tryAgain')))
      ) : state === 'insecure' ? (
        message(<CameraOff className="size-5" />, t('el.scanner.insecure'), t('el.scanner.insecureBody'))
      ) : state === 'unsupported' ? (
        message(<Keyboard className="size-5" />, t('el.scanner.unsupported'), t('el.scanner.unsupportedBody'))
      ) : state === 'error' ? (
        message(<CameraOff className="size-5" />, t('el.scanner.error'), t('el.scanner.errorBody'), startBtn(t('el.scanner.tryAgain')))
      ) : (
        message(<QrCode className="size-5" />, t('el.scanner.offTitle'), t('el.scanner.offBody'), startBtn(t('el.scanner.turnOn')))
      )}
    </div>
  );
}

function withParam(href: string, param: string, code: string): string {
  const [path, hash] = href.split('#');
  return `${path}${path.includes('?') ? '&' : '?'}${encodeURIComponent(param)}=${encodeURIComponent(code)}${hash ? `#${hash}` : ''}`;
}

export function ElScanner({
  form,
  input,
  to,
  param,
  onScan,
  inputName,
  lookup,
  lookupEntity,
  formats,
  label,
  hint,
  variant = 'viewfinder',
  studio,
  parts,
  className,
}: ElBase &
  ElForm & {
    input?: string;
    to?: string;
    param?: string;
    onScan?: { spec: RunSpec; record: ViewRow | null };
    inputName?: string;
    /** the field of the input's record a code is found by (a ticket's `reference`): its id fills the input */
    lookup?: string;
    lookupEntity?: string;
    formats?: string[];
    label?: string;
    hint?: string;
  }) {
  const id = React.useId();
  const router = useRouter();
  const runner = useRun(onScan?.spec ?? null);
  const [recent, setRecent] = React.useState<Read[]>([]);
  const [typed, setTyped] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [said, setSaid] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const anchor = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => setRecent(readRecent()), []);
  const wanted = React.useMemo(() => (formats?.length ? formats.map((f) => FORMATS[f.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? f) : []), [formats]);
  const heading = label ?? t('el.scanner.label');
  const intoForm = !!(form && input);
  // a looked-up code fills the input with the record's id: the person sees the code they scanned
  const [shown, setShown] = React.useState<{ id: string; code: string } | null>(null);
  const held = intoForm ? String(form!.values[input!] ?? '') : '';
  const formValue = shown && shown.id === held ? shown.code : held;
  const sheetLike = variant === 'sheet' || variant === 'button';

  /** What a read does; true when the camera can close. */
  const use = async (raw: string, format?: string, how: 'camera' | 'typed' = 'camera') => {
    const code = raw.trim();
    if (!code) return false;
    const entry: Read = { code, format, at: Date.now() };
    const list = [entry, ...recent.filter((r) => r.code !== code)].slice(0, 6);
    setRecent(list);
    keepRecent(list);
    setSaid(how === 'camera' ? t('el.scanner.read', { code }) : t('el.scanner.used', { code }));
    if (intoForm) {
      // a code that names a record (a ticket number): the input takes that record's id
      if (lookup && lookupEntity) {
        setBusy(true);
        try {
          const page = await api.list(lookupEntity, { [lookup]: code, limit: 1 });
          const row = page.data?.[0] as { id?: string } | undefined;
          if (!row?.id) {
            setSaid(t('el.scanner.notFound', { code }));
            toast.error(t('el.scanner.notFound', { code }));
            return false;
          }
          form!.set(input!, row.id);
          setShown({ id: row.id, code });
        } catch (err) {
          toast.error(errorMessage(err));
          return false;
        } finally {
          setBusy(false);
        }
        if (sheetLike) setOpen(false);
        return true;
      }
      form!.set(input!, code);
      if (sheetLike) setOpen(false);
      return true;
    }
    if (to) {
      setOpen(false);
      router.push(withParam(to, param || 'code', code));
      return true;
    }
    if (onScan) {
      setBusy(true);
      try {
        const res = await runner.run(onScan.record, { [inputName || 'code']: code });
        const words = runner.wording(res);
        if (words) toast.success(words);
        setOpen(false);
      } catch (err) {
        toast.error(errorMessage(err, t('el.scanner.runFailed')));
      } finally {
        setBusy(false);
      }
      return true;
    }
    return false;
  };
  const onCamera = (code: string, format?: string) => {
    void use(code, format);
    return sheetLike || intoForm || !!to;
  };
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t('el.scanner.copied'));
    } catch {
      toast.error(t('el.scanner.copyFailed'));
    }
  };

  const manual = (
    <div {...part(EL, 'manual', parts, 'grid gap-1.5')}>
      <label htmlFor={`${id}-code`} className="text-xs font-medium text-muted-foreground">
        {t('el.scanner.typeInstead')}
      </label>
      <div className="flex gap-2">
        <input
          id={`${id}-code`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void use(typed, undefined, 'typed').then(() => setTyped(''));
            }
          }}
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <button type="button" disabled={!typed.trim() || busy} onClick={() => void use(typed, undefined, 'typed').then(() => setTyped(''))} {...part(EL, 'use', parts, 'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50')}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : <Check aria-hidden className="size-4" />}
          {t('el.scanner.useCode')}
        </button>
      </div>
    </div>
  );
  const recentList = recent.length ? (
    <section aria-labelledby={`${id}-recent`} {...part(EL, 'recent', parts, 'grid gap-1.5')}>
      <div className="flex items-center justify-between gap-2">
        <h4 id={`${id}-recent`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('el.scanner.recent')}
        </h4>
        <button
          type="button"
          onClick={() => {
            setRecent([]);
            keepRecent([]);
          }}
          className="rounded text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('el.scanner.clearRecent')}
        </button>
      </div>
      <ul className="grid divide-y divide-border rounded-lg border border-border bg-card">
        {recent.map((r) => (
          <li key={`${r.code}-${r.at}`} {...part(EL, 'read', parts, 'flex items-center gap-2 px-3 py-2')}>
            <ScanLine aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-sm text-foreground">{r.code}</span>
              <span className="block text-[0.6875rem] uppercase text-muted-foreground">
                {r.format ? `${r.format} · ` : ''}
                {new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
            {intoForm || to || onScan ? (
              <button type="button" onClick={() => void use(r.code, r.format, 'typed')} className="inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t('el.scanner.useAgain')}
                <span className="sr-only">{r.code}</span>
              </button>
            ) : (
              <button type="button" onClick={() => void copy(r.code)} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Copy aria-hidden className="size-4" />
                <span className="sr-only">{t('el.scanner.copy', { code: r.code })}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  ) : null;
  const live = (
    <span role="status" aria-live="polite" className="sr-only">
      {said}
    </span>
  );
  const title = (
    <div className="grid gap-0.5">
      <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
        {heading}
      </span>
      {hint ? <span {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>{hint}</span> : null}
    </div>
  );

  if (variant === 'button') {
    // the text box is the form's input when there is one
    const value = intoForm ? formValue : typed;
    const setValue = (s: string) => (intoForm ? form!.set(input!, s) : setTyped(s));
    return (
      <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className))} data-studio={studio}>
        <label id={`${id}-label`} htmlFor={intoForm ? form!.id(input!) : `${id}-box`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
          {heading}
        </label>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverAnchor asChild>
            <div ref={anchor} {...part(EL, 'field', parts, 'flex h-11 items-center gap-1 rounded-lg border border-input bg-background ps-3 pe-1 shadow-xs transition focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40')}>
              <input
                id={intoForm ? form!.id(input!) : `${id}-box`}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !intoForm) {
                    e.preventDefault();
                    void use(value, undefined, 'typed').then(() => setTyped(''));
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={hint ? `${id}-hint` : undefined}
                className="h-full min-w-0 flex-1 bg-transparent font-mono text-sm text-foreground outline-none placeholder:text-muted-foreground"
                placeholder={t('el.scanner.placeholder')}
              />
              <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} {...part(EL, 'trigger', parts, 'inline-flex size-9 shrink-0 items-center justify-center rounded-md text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
                <ScanLine aria-hidden className="size-4" />
                <span className="sr-only">{t('el.scanner.scanWithCamera')}</span>
              </button>
            </div>
          </PopoverAnchor>
          <PopoverContent
            align="end"
            className="grid w-[min(20rem,calc(100vw-2rem))] gap-3 p-3"
            aria-label={t('el.scanner.scanWithCamera')}
            onInteractOutside={(e) => {
              // the camera button toggles it: a press there is not "outside"
              if (anchor.current?.contains(e.target as Node)) e.preventDefault();
            }}
          >
            {open ? <CameraView formats={wanted} onCode={onCamera} autoStart compact parts={parts} onClose={() => setOpen(false)} /> : null}
            {recentList}
          </PopoverContent>
        </Popover>
        {hint ? (
          <p id={`${id}-hint`} {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>
            {hint}
          </p>
        ) : null}
        {live}
      </div>
    );
  }

  if (variant === 'sheet')
    return (
      <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} {...part(EL, 'trigger', parts, 'group flex w-full items-center gap-4 rounded-lg border border-border bg-card p-4 text-start transition hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
          <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ScanLine className="size-6" />
          </span>
          <span className="grid gap-0.5">
            <span id={`${id}-label`} className="ds-label text-base font-semibold text-foreground">
              {heading}
            </span>
            <span className="text-sm text-muted-foreground">{hint ?? t('el.scanner.sheetHint')}</span>
          </span>
        </button>
        {intoForm && formValue ? (
          <p className="inline-flex items-center gap-1.5 text-sm text-foreground">
            <Check aria-hidden className="size-4 text-success" />
            <span className="font-mono">{formValue}</span>
          </p>
        ) : null}
        {manual}
        {recentList}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom" className="flex h-[100svh] flex-col gap-0 p-0">
            <div className="grid gap-0.5 px-4 pb-3 pt-4 pe-12">
              <SheetTitle className="text-base font-semibold text-foreground">{heading}</SheetTitle>
              <SheetDescription className="text-sm text-muted-foreground">{t('el.scanner.aim')}</SheetDescription>
            </div>
            {open ? <CameraView formats={wanted} onCode={onCamera} autoStart full parts={parts} /> : null}
            <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{manual}</div>
          </SheetContent>
        </Sheet>
        {live}
      </div>
    );

  return (
    <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
      {title}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,1fr)]">
        <CameraView formats={wanted} onCode={onCamera} parts={parts} />
        <div className="grid content-start gap-4">
          {manual}
          {intoForm && formValue ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-foreground">
              <Check aria-hidden className="size-4 text-success" />
              <span className="font-mono">{formValue}</span>
            </p>
          ) : null}
          {recentList ?? (
            <p {...part(EL, 'empty', parts, 'flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground')}>
              <RefreshCw aria-hidden className="size-4" />
              {t('el.scanner.noneYet')}
            </p>
          )}
        </div>
      </div>
      {live}
    </div>
  );
}
