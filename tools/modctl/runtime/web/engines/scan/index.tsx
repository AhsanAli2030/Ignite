'use client';

/**
 * The scan engine (barcode-detector, MIT, with zxing-wasm inside): a stand-in for the browser's own BarcodeDetector
 * where it has none (Firefox, Safari on the desktop). It draws nothing; once ready it hands the `scanner` element a
 * `detect(video)` function, and the element keeps the camera and the scanning loop. The WebAssembly reader is
 * fetched the first time it is used.
 */
import * as React from 'react';
// the package's main entry: the reader, and a polyfill of window.BarcodeDetector (only where the browser has none)
import { BarcodeDetector, setZXingModuleOverrides, type BarcodeFormat } from 'barcode-detector';

// the reader's WebAssembly comes from the app itself (served by /engine-assets), never from a CDN
setZXingModuleOverrides({ locateFile: (file: string, prefix: string) => (file.endsWith('.wasm') ? `/engine-assets/zxing-wasm/${file}` : prefix + file) });

export type Detect = (source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap) => Promise<{ rawValue: string; format: string }[]>;

export interface ScanEngineProps {
  /** BarcodeDetector format names ("qr_code", "ean_13" …); empty: every format it reads */
  formats?: string[];
  onReady: (detect: Detect) => void;
  onError?: (err: unknown) => void;
}

export default function ScanEngine({ formats, onReady, onError }: ScanEngineProps) {
  const ready = React.useRef(onReady);
  ready.current = onReady;
  const failed = React.useRef(onError);
  failed.current = onError;
  const key = (formats ?? []).join(',');
  React.useEffect(() => {
    let live = true;
    (async () => {
      try {
        const supported = await BarcodeDetector.getSupportedFormats();
        const want = (key ? key.split(',') : []).filter((f) => supported.includes(f as BarcodeFormat)) as BarcodeFormat[];
        const d = new BarcodeDetector(want.length ? { formats: want } : undefined);
        if (live) ready.current((src) => d.detect(src) as Promise<{ rawValue: string; format: string }[]>);
      } catch (err) {
        if (live) failed.current?.(err);
      }
    })();
    return () => {
      live = false;
    };
  }, [key]);
  return null;
}
