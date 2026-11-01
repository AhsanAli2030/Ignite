'use client';

/**
 * Speech to text with the browser's own recognition (Chrome, Edge, Safari: no keys, no server of ours;
 * the browser's speech service does the listening). While the person speaks, `onText` receives the words
 * so far — finished and still forming — and a level meter follows the microphone. stop() keeps the words,
 * cancel() takes them back.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognition(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const never = () => () => {};
/** Whether this browser can take dictation (false while the page renders on the server). */
export function useCanDictate() {
  return useSyncExternalStore(never, () => !!recognition(), () => false);
}

const WHY: Record<string, string> = {
  'not-allowed': 'Microphone access is off for this site — allow it in the browser’s site settings, then try again.',
  'service-not-allowed': 'Microphone access is off for this site — allow it in the browser’s site settings, then try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice input needs an internet connection.',
  'no-speech': 'Didn’t catch anything — try again a little closer to the microphone.',
};

export type Dictation = {
  listening: boolean;
  /** Microphone level, 0–1. */
  level: number;
  seconds: number;
  error: string | null;
  start: () => void;
  stop: () => void;
  cancel: () => void;
};

export function useDictation(onText: (spoken: string) => void, onCancel: () => void): Dictation {
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const meter = useRef<{ ctx: AudioContext; stream: MediaStream; raf: number; clock: ReturnType<typeof setInterval> } | null>(null);
  const said = useRef(onText);
  const undo = useRef(onCancel);
  useEffect(() => {
    said.current = onText;
    undo.current = onCancel;
  });

  const quiet = () => {
    const m = meter.current;
    meter.current = null;
    if (!m) return;
    cancelAnimationFrame(m.raf);
    clearInterval(m.clock);
    m.stream.getTracks().forEach((t) => t.stop());
    void m.ctx.close();
    setLevel(0);
  };

  // the level meter: its own look at the microphone, a few times a second
  const listen = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!rec.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      let last = 0;
      const started = Date.now();
      const tick = (t: number) => {
        if (t - last > 70) {
          last = t;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 5));
        }
        if (meter.current) meter.current.raf = requestAnimationFrame(tick);
      };
      meter.current = { ctx, stream, raf: requestAnimationFrame(tick), clock: setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250) };
    } catch {
      /* no meter: recognition reports the reason */
    }
  };

  const start = () => {
    const Ctor = recognition();
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = navigator.language || 'en-US';
    r.onresult = (e) => said.current(Array.from(e.results, (x) => x[0].transcript).join('').trim());
    r.onerror = (e) => { if (e.error !== 'aborted') setError(WHY[e.error] ?? 'Voice input stopped. Try again.'); };
    r.onend = () => { rec.current = null; setListening(false); quiet(); };
    rec.current = r;
    setError(null);
    setSeconds(0);
    setListening(true);
    r.start();
    void listen();
  };

  const stop = () => rec.current?.stop();
  const cancel = () => {
    rec.current?.abort();
    undo.current();
  };

  // leaving the page ends the listening
  useEffect(() => () => {
    rec.current?.abort();
    const m = meter.current;
    if (!m) return;
    cancelAnimationFrame(m.raf);
    clearInterval(m.clock);
    m.stream.getTracks().forEach((t) => t.stop());
    void m.ctx.close();
  }, []);

  return { listening, level, seconds, error, start, stop, cancel };
}
