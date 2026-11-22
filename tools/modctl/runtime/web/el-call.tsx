'use client';

/**
 * Calls (`backend.chat.calls`): the incoming-call card that rings on any page of the app, and the call window. The chat
 * element starts a call from a conversation's header; whoever is rung answers or declines here.
 *
 * The window has three layouts: a grid of everyone, a spotlight (whoever shares their screen, or the first other person,
 * large, the rest in a strip), and a small picture in a corner while the person keeps working. Mute, camera, share the
 * screen, pick the microphone and camera, and hang up; the time runs from the answer.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { LayoutGrid, Maximize2, Mic, MicOff, Minimize2, MonitorUp, MonitorX, Phone, PhoneOff, Settings2, Video, VideoOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores';
import { api, errorMessage } from './api';
import { initials, tintOf } from './el-kit';
import { liveConnId, useLive, useLiveStatus } from './live';
import { Mesh } from './rtc';
import { SPEC } from './spec';
import { t, tn } from './text';

interface Seat {
  connId: string;
  userId: string;
  name: string;
  media: { mic: boolean; cam: boolean; screen: boolean };
}
interface CallView {
  callId: string;
  conversationId: string;
  video: boolean;
  state: string;
  by: string;
  answeredAt: string | null;
  seats: Seat[];
  from?: string;
  title?: string | null;
}

interface Calls {
  start: (conversationId: string, video: boolean) => void;
  busy: boolean;
}
const Ctx = React.createContext<Calls | null>(null);

/** Start a call from anywhere inside the app (null when the app has no calls). */
export function useCalls(): Calls | null {
  return React.useContext(Ctx);
}

const OVER = ['ended', 'declined', 'missed', 'cancelled'];

export function CallProvider({ children }: { children: React.ReactNode }) {
  const me = useAuthStore((s) => s.user?.id);
  const status = useLiveStatus();
  const on = !!SPEC.chat?.calls && !!me;
  const [rings, setRings] = React.useState<CallView[]>([]);
  const [call, setCall] = React.useState<CallView | null>(null);
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  const mesh = React.useRef<Mesh | null>(null);
  const callRef = React.useRef<CallView | null>(null);
  callRef.current = call;

  // a tab opened after the ring started still rings
  React.useEffect(() => {
    if (!on || status !== 'open') return;
    void api.callsMine().then((list) => setRings(list.filter((c: CallView) => c.state === 'ringing' && !c.seats.some((s) => s.userId === me))));
  }, [on, status, me]);

  const signal = (callId: string) => async (to: string, payload: { description?: RTCSessionDescriptionInit | null; candidates?: RTCIceCandidateInit[] }) => {
    await api.callSignal(callId, { from: liveConnId(), to, ...payload });
  };

  const enter = async (view: CallView & { ice: RTCIceServer[] }) => {
    const m = new Mesh({ self: liveConnId()!, ice: view.ice, video: view.video, send: signal(view.callId), onChange: bump });
    mesh.current = m;
    setCall(view);
    try {
      await m.init();
    } catch {
      toast.error(t('el.call.noMic'));
    }
    // whoever joins offers to everyone already in
    for (const s of view.seats) if (s.connId !== liveConnId()) m.connect(s.connId);
    (window as unknown as { __ccCall?: unknown }).__ccCall = { stats: () => m.stats(), state: () => callRef.current, share: () => m.shareScreen() };
  };

  const start = async (conversationId: string, video: boolean) => {
    if (mesh.current) return toast(t('el.call.already'));
    if (!liveConnId()) return toast.error(t('el.call.offline'));
    try {
      const view = await api.callStart(conversationId, { video, connId: liveConnId() });
      await enter(view);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const accept = async (r: CallView) => {
    setRings((x) => x.filter((y) => y.callId !== r.callId));
    if (mesh.current) await hangup();
    try {
      const view = await api.callJoin(r.callId, { connId: liveConnId() });
      await enter(view);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const decline = async (r: CallView) => {
    setRings((x) => x.filter((y) => y.callId !== r.callId));
    await api.callDecline(r.callId).catch(() => undefined);
  };
  const hangup = async () => {
    const c = callRef.current;
    mesh.current?.close();
    mesh.current = null;
    setCall(null);
    if (c) await api.callLeave(c.callId, { connId: liveConnId() }).catch(() => undefined);
  };

  useLive(on ? 'call:*' : null, (m) => {
    const d = m.data as CallView & { callId: string; from?: string; fromUser?: string; description?: RTCSessionDescriptionInit | null; candidates?: RTCIceCandidateInit[] };
    if (m.type === 'call.ring') {
      if (!callRef.current || callRef.current.callId !== d.callId) setRings((x) => [...x.filter((y) => y.callId !== d.callId), d]);
      return;
    }
    if (m.type === 'call.signal') {
      if (callRef.current?.callId === d.callId && mesh.current && d.from) void mesh.current.handle(d.from, d.description ?? null, d.candidates ?? []);
      return;
    }
    if (m.type === 'call.state') {
      if (OVER.includes(d.state)) setRings((x) => x.filter((y) => y.callId !== d.callId));
      else setRings((x) => x.map((y) => (y.callId === d.callId ? { ...y, ...d } : y)).filter((y) => !y.seats.some((s) => s.userId === me) || callRef.current?.callId === y.callId));
      const c = callRef.current;
      if (c && c.callId === d.callId) {
        if (OVER.includes(d.state)) {
          mesh.current?.close();
          mesh.current = null;
          setCall(null);
          if (d.state === 'declined') toast(t('el.call.declined'));
          return;
        }
        // whoever left: close that line
        for (const s of c.seats) if (!d.seats.some((x) => x.connId === s.connId)) mesh.current?.drop(s.connId);
        setCall({ ...c, ...d });
      }
    }
  });

  // leaving the page ends this tab's part in the call
  React.useEffect(() => {
    const bye = () => {
      const c = callRef.current;
      if (c) navigator.sendBeacon?.(`${process.env.NEXT_PUBLIC_API_URL ?? ''}/apis/v1/chat/calls/${c.callId}/leave`, new Blob([JSON.stringify({ connId: liveConnId() })], { type: 'application/json' }));
    };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, []);

  const value = React.useMemo<Calls | null>(() => (on ? { start: (id, video) => void start(id, video), busy: !!call } : null), [on, call]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Ctx.Provider value={value}>
      {children}
      {on && typeof document !== 'undefined' &&
        createPortal(
          <>
            {rings.slice(0, 2).map((r) => (
              <Ringing key={r.callId} r={r} onAccept={() => void accept(r)} onDecline={() => void decline(r)} />
            ))}
            {call && mesh.current && <CallWindow call={call} mesh={mesh.current} me={me!} onHangup={() => void hangup()} onMedia={(m) => void api.callMedia(call.callId, { connId: liveConnId(), ...m }).catch(() => undefined)} />}
          </>,
          document.body,
        )}
    </Ctx.Provider>
  );
}

function Face({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('flex items-center justify-center rounded-full font-semibold text-foreground', tintOf(name || '?'), className)} aria-hidden>
      {initials(name || '?')}
    </span>
  );
}

function Ringing({ r, onAccept, onDecline }: { r: CallView; onAccept: () => void; onDecline: () => void }) {
  const accept = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => accept.current?.focus(), []);
  const who = r.from ?? r.seats[0]?.name ?? '';
  return (
    <div role="alertdialog" aria-label={t(r.video ? 'el.call.incomingVideo' : 'el.call.incomingVoice', { name: who })} data-el="call" data-part="ring" className="fixed bottom-4 left-1/2 z-[70] flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-2xl sm:left-auto sm:right-4 sm:translate-x-0" onKeyDown={(e) => e.key === 'Escape' && onDecline()}>
      <span className="relative">
        <Face name={who} className="size-12 text-sm" />
        <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-success motion-reduce:hidden" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{who}</span>
        <span className="block truncate text-xs text-muted-foreground">{t(r.video ? 'el.call.videoRinging' : 'el.call.voiceRinging')}{r.title && r.title !== who ? ` · ${r.title}` : ''}</span>
      </span>
      <button type="button" onClick={onDecline} className="flex size-11 items-center justify-center rounded-full bg-danger text-white hover:bg-danger/90" aria-label={t('el.call.decline')}>
        <PhoneOff className="size-5" aria-hidden />
      </button>
      <button ref={accept} type="button" onClick={onAccept} className="flex size-11 items-center justify-center rounded-full bg-success text-white hover:bg-success/90" aria-label={t('el.call.accept')}>
        {r.video ? <Video className="size-5" aria-hidden /> : <Phone className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

function Tile({ stream, name, muted, self, cam, mic, screen, big, className }: { stream: MediaStream | null; name: string; muted?: boolean; self?: boolean; cam: boolean; mic: boolean; screen?: boolean; big?: boolean; className?: string }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const audio = React.useRef<HTMLAudioElement>(null);
  const hasVideo = !!stream?.getVideoTracks().some((x) => x.readyState === 'live' && !x.muted && x.enabled) && (cam || screen);
  React.useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
    if (audio.current && audio.current.srcObject !== stream) audio.current.srcObject = stream;
  });
  return (
    <div data-el="call" data-part="tile" data-state={screen ? 'screen' : hasVideo ? 'video' : 'voice'} className={cn('relative flex items-center justify-center overflow-hidden rounded-xl bg-neutral-900', className)}>
      <video ref={ref} autoPlay playsInline muted className={cn('size-full', screen ? 'object-contain' : 'object-cover', self && !screen && '-scale-x-100', !hasVideo && 'hidden')} />
      {!self && <audio ref={audio} autoPlay muted={muted} />}
      {!hasVideo && <Face name={name} className={cn(big ? 'size-24 text-2xl' : 'size-14 text-base')} />}
      <span className="absolute bottom-2 left-2 inline-flex max-w-[80%] items-center gap-1 truncate rounded-md bg-black/55 px-1.5 py-0.5 text-xs text-white">
        {!mic && <MicOff className="size-3" aria-label={t('el.call.muted')} />}
        {self ? t('el.call.you') : name}
        {screen && ` · ${t('el.call.screen')}`}
      </span>
    </div>
  );
}

function CallWindow({ call, mesh, onHangup, onMedia }: { call: CallView; mesh: Mesh; me: string; onHangup: () => void; onMedia: (m: { mic?: boolean; cam?: boolean; screen?: boolean }) => void }) {
  const [layout, setLayout] = React.useState<'grid' | 'spotlight' | 'pip'>('grid');
  const [devices, setDevices] = React.useState<MediaDeviceInfo[] | null>(null);
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  const self = liveConnId();
  const others = call.seats.filter((s) => s.connId !== self);
  const remotes = mesh.remotes();
  const sharing = others.find((s) => s.media.screen) ?? (mesh.screen ? call.seats.find((s) => s.connId === self) : undefined);
  React.useEffect(() => {
    if (sharing && layout === 'grid') setLayout('spotlight');
  }, [sharing?.connId]); // eslint-disable-line react-hooks/exhaustive-deps
  const secs = call.answeredAt ? Math.max(0, Math.round((now - new Date(call.answeredAt).getTime()) / 1000)) : null;
  const time = secs === null ? (call.state === 'ringing' ? t('el.call.ringing') : '') : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const tiles = [
    { id: 'me', stream: mesh.local, name: t('el.call.you'), self: true, cam: mesh.camOn || !!mesh.screen, mic: mesh.micOn, screen: !!mesh.screen },
    ...others.map((s) => ({ id: s.connId, stream: remotes.find((r) => r.connId === s.connId)?.stream ?? null, name: s.name, self: false, cam: s.media.cam, mic: s.media.mic, screen: s.media.screen })),
  ];
  const main = sharing ? tiles.find((x) => (sharing.connId === self ? x.self : x.id === sharing.connId)) : tiles.find((x) => !x.self) ?? tiles[0];
  const rest = tiles.filter((x) => x !== main);

  const toggleMic = () => {
    mesh.setMic(!mesh.micOn);
    onMedia({ mic: mesh.micOn });
  };
  const toggleCam = async () => {
    try {
      await mesh.setCam(!mesh.camOn);
      onMedia({ cam: mesh.camOn });
    } catch {
      toast.error(t('el.call.noCam'));
    }
  };
  const toggleShare = async () => {
    try {
      if (mesh.screen) await mesh.stopShare();
      else await mesh.shareScreen();
      onMedia({ screen: !!mesh.screen });
    } catch {
      /* the picker was closed */
    }
  };

  if (layout === 'pip') {
    return (
      <div data-el="call" data-part="window" data-state="pip" className="fixed bottom-4 right-4 z-[65] w-64 overflow-hidden rounded-2xl border border-border bg-neutral-950 shadow-2xl" role="region" aria-label={t('el.call.window', { title: call.title ?? '' })}>
        {main && <Tile {...main} className="aspect-video" />}
        <div className="flex items-center gap-1 p-2">
          <span className="mr-auto text-xs tabular-nums text-white/80">{time}</span>
          <button type="button" onClick={toggleMic} className="rounded-full p-1.5 text-white hover:bg-white/10" aria-label={mesh.micOn ? t('el.call.mute') : t('el.call.unmute')} aria-pressed={!mesh.micOn}>
            {mesh.micOn ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />}
          </button>
          <button type="button" onClick={() => setLayout('grid')} className="rounded-full p-1.5 text-white hover:bg-white/10" aria-label={t('el.call.expand')}>
            <Maximize2 className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={onHangup} className="rounded-full bg-danger p-1.5 text-white hover:bg-danger/90" aria-label={t('el.call.hangup')}>
            <PhoneOff className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  const btn = 'flex size-11 items-center justify-center rounded-full text-white transition-colors';
  return (
    <div data-el="call" data-part="window" data-state={layout} role="dialog" aria-label={t('el.call.window', { title: call.title ?? '' })} className="fixed inset-2 z-[65] flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 text-white shadow-2xl sm:inset-6 lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(40rem,calc(100vh-3rem))] lg:w-[min(60rem,calc(100vw-3rem))]">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{call.title ?? others.map((o) => o.name).join(', ')}</span>
          <span className="block text-xs tabular-nums text-white/60">
            {time}
            {others.length ? ` · ${tn('el.call.people', call.seats.length)}` : ''}
          </span>
        </span>
        <button type="button" onClick={() => setLayout(layout === 'grid' ? 'spotlight' : 'grid')} className="rounded-lg p-2 text-white/80 hover:bg-white/10" aria-label={layout === 'grid' ? t('el.call.spotlight') : t('el.call.grid')} title={layout === 'grid' ? t('el.call.spotlight') : t('el.call.grid')}>
          <LayoutGrid className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={() => setLayout('pip')} className="rounded-lg p-2 text-white/80 hover:bg-white/10" aria-label={t('el.call.minimise')} title={t('el.call.minimise')}>
          <Minimize2 className="size-4" aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 px-3">
        {layout === 'spotlight' && main ? (
          <div className="flex h-full flex-col gap-2">
            <Tile {...main} big className="min-h-0 flex-1" />
            {rest.length > 0 && (
              <div className="flex h-28 shrink-0 gap-2">
                {rest.map((x) => (
                  <Tile key={x.id} {...x} className="aspect-video h-full" />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className={cn('grid h-full gap-2', tiles.length <= 1 ? 'grid-cols-1' : tiles.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2')}>
            {tiles.map((x) => (
              <Tile key={x.id} {...x} big={tiles.length <= 2} className="min-h-0" />
            ))}
          </div>
        )}
        {!others.length && <p className="pointer-events-none -mt-10 text-center text-sm text-white/70">{t('el.call.waiting')}</p>}
      </div>
      <div className="relative flex items-center justify-center gap-3 px-4 py-4">
        <button type="button" onClick={toggleMic} aria-pressed={!mesh.micOn} className={cn(btn, mesh.micOn ? 'bg-white/10 hover:bg-white/20' : 'bg-white text-neutral-900')} aria-label={mesh.micOn ? t('el.call.mute') : t('el.call.unmute')}>
          {mesh.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
        </button>
        {SPEC.chat?.calls?.video && (
          <button type="button" onClick={() => void toggleCam()} aria-pressed={!mesh.camOn} className={cn(btn, mesh.camOn ? 'bg-white/10 hover:bg-white/20' : 'bg-white text-neutral-900')} aria-label={mesh.camOn ? t('el.call.camOff') : t('el.call.camOn')}>
            {mesh.camOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5" aria-hidden />}
          </button>
        )}
        {SPEC.chat?.calls?.screen && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && (
          <button type="button" onClick={() => void toggleShare()} aria-pressed={!!mesh.screen} className={cn(btn, mesh.screen ? 'bg-primary hover:bg-primary/90' : 'bg-white/10 hover:bg-white/20')} aria-label={mesh.screen ? t('el.call.stopShare') : t('el.call.share')}>
            {mesh.screen ? <MonitorX className="size-5" aria-hidden /> : <MonitorUp className="size-5" aria-hidden />}
          </button>
        )}
        <button type="button" onClick={() => void mesh.devices().then(setDevices)} className={cn(btn, 'bg-white/10 hover:bg-white/20')} aria-label={t('el.call.devices')} aria-expanded={!!devices}>
          <Settings2 className="size-5" aria-hidden />
        </button>
        <button type="button" onClick={onHangup} className={cn(btn, 'w-16 bg-danger hover:bg-danger/90')} aria-label={t('el.call.hangup')}>
          <PhoneOff className="size-5" aria-hidden />
        </button>
        {devices && (
          <div className="absolute bottom-20 left-1/2 w-72 -translate-x-1/2 rounded-xl border border-white/10 bg-neutral-900 p-3 text-sm shadow-xl" role="dialog" aria-label={t('el.call.devices')} onKeyDown={(e) => e.key === 'Escape' && setDevices(null)}>
            {(['audioinput', 'videoinput'] as const).map((kind) => (
              <label key={kind} className="mb-2 block">
                <span className="mb-1 block text-xs text-white/60">{kind === 'audioinput' ? t('el.call.microphone') : t('el.call.camera')}</span>
                <select
                  className="w-full rounded-md bg-neutral-800 px-2 py-1.5"
                  defaultValue={(kind === 'audioinput' ? mesh.mic : mesh.cam)?.getSettings().deviceId}
                  onChange={(e) => void mesh.useDevice(kind, e.target.value).catch(() => toast.error(t('el.call.noDevice')))}
                >
                  {devices.filter((d) => d.kind === kind).map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `${kind === 'audioinput' ? t('el.call.microphone') : t('el.call.camera')} ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button type="button" onClick={() => setDevices(null)} className="mt-1 w-full rounded-md bg-white/10 py-1.5 hover:bg-white/20">
              {t('el.call.done')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
