'use client';

/**
 * The PDF engine (PDF.js, Apache-2.0): opens a PDF in the browser and draws its pages onto canvases, with a text layer
 * over each so the words can be selected, searched and read aloud. It draws no controls of its own: the `pdfViewer`
 * element passes `render`, and gets back what it needs as the document opens (loading, a password to ask for, a file
 * that can't be opened, or the open document: its pages, their sizes, a way to draw one and the words on one).
 * The worker runs off the main thread, loaded from the package as the bundler recommends.
 */
import * as React from 'react';
import type { PdfDoc, PdfSize, PdfState } from '../../el-pdf';
import { getDocument, GlobalWorkerOptions, PasswordResponses, TextLayer, type PDFPageProxy } from 'pdfjs-dist';

if (typeof window !== 'undefined' && !GlobalWorkerOptions.workerSrc) {
  GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
}

export interface PdfEngineProps {
  url: string;
  render: (state: PdfState) => React.ReactNode;
}

// the text layer's own rules (from PDF.js's viewer), its selection in the app's colours
const CSS = `
[data-pdf-text]{position:absolute;inset:0;overflow:clip;opacity:1;line-height:1;text-align:initial;letter-spacing:normal;word-spacing:normal;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;z-index:0;--min-font-size:1;--text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size))}
[data-pdf-text] :is(span,br){color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%;user-select:text}
[data-pdf-text] > :not(.markedContent),[data-pdf-text] .markedContent span:not(.markedContent){z-index:1;--font-height:0;font-size:calc(var(--text-scale-factor) * var(--font-height));--scale-x:1;--rotate:0deg;transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))}
[data-pdf-text] .markedContent{display:contents}
[data-pdf-text] ::selection{background:color-mix(in srgb,var(--primary) 30%,transparent);color:transparent}
[data-pdf-text] span[data-hit="1"]{background:color-mix(in srgb,var(--primary) 32%,transparent);border-radius:2px}
[data-pdf-text] .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;user-select:none}
`;

export default function PdfEngine({ url, render }: PdfEngineProps) {
  const [state, setState] = React.useState<PdfState>({ status: 'loading', progress: 0 });
  React.useEffect(() => {
    let live = true;
    setState({ status: 'loading', progress: 0 });
    const task = getDocument({ url, withCredentials: true });
    task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => live && total > 0 && setState({ status: 'loading', progress: Math.min(1, loaded / total) });
    task.onPassword = (answer: (pw: string) => void, reason: number) => {
      if (!live) return;
      setState({ status: 'password', wrong: reason === PasswordResponses.INCORRECT_PASSWORD, submit: (pw) => (setState({ status: 'loading', progress: 0 }), answer(pw)) });
    };
    task.promise
      .then(async (d) => {
        const pages = new Map<number, Promise<PDFPageProxy>>();
        const page = (n: number) => {
          let p = pages.get(n);
          if (!p) pages.set(n, (p = d.getPage(n)));
          return p;
        };
        const sizeOf = (p: PDFPageProxy): PdfSize => {
          const vp = p.getViewport({ scale: 1 });
          return { w: vp.width, h: vp.height };
        };
        const first = sizeOf(await page(1));
        const sizes = new Map<number, PdfSize>([[1, first]]);
        // the other pages' sizes (a mixed document: a landscape page among portrait ones), read up front for a short one
        if (d.numPages <= 200) {
          await Promise.all(Array.from({ length: d.numPages - 1 }, (_, i) => page(i + 2).then((p) => void sizes.set(i + 2, sizeOf(p))))).catch(() => undefined);
        }
        const words = new Map<number, Promise<string>>();
        const busy = new WeakMap<HTMLCanvasElement, Promise<void>>();
        const api: PdfDoc = {
          pages: d.numPages,
          size: (n) => sizes.get(n) ?? first,
          draw: (n, canvas, text, scale) => {
            let cancelled = false;
            let task: { cancel: () => void } | null = null;
            let layer: TextLayer | null = null;
            // one drawing per canvas at a time: a new one (a zoom, a resize) waits until the one it replaces has let go
            const before = busy.get(canvas);
            const promise = (async () => {
              if (before) await before.catch(() => undefined);
              const p = await page(n);
              if (cancelled) return;
              sizes.set(n, sizeOf(p));
              const vp = p.getViewport({ scale });
              const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
              canvas.width = Math.floor(vp.width * dpr);
              canvas.height = Math.floor(vp.height * dpr);
              canvas.style.width = `${Math.floor(vp.width)}px`;
              canvas.style.height = `${Math.floor(vp.height)}px`;
              const ctx = canvas.getContext('2d');
              if (!ctx) return;
              const r = p.render({ canvas, canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
              task = r;
              await r.promise;
              if (cancelled || !text) return;
              text.replaceChildren();
              text.style.setProperty('--total-scale-factor', String(scale));
              text.style.setProperty('--scale-factor', String(scale));
              text.style.setProperty('--scale-round-x', '1px');
              text.style.setProperty('--scale-round-y', '1px');
              layer = new TextLayer({ textContentSource: p.streamTextContent(), container: text, viewport: vp });
              // the picture is drawn: words that can't be laid over it only cost search and selection, never the page
              await layer.render().catch((e: unknown) => console.warn('[pdf] text layer', e));
            })();
            busy.set(canvas, promise);
            return {
              promise: promise.catch((e: unknown) => {
                if ((e as { name?: string })?.name !== 'RenderingCancelledException') throw e;
              }),
              cancel: () => {
                cancelled = true;
                task?.cancel();
                layer?.cancel();
              },
            };
          },
          text: (n) => {
            let w = words.get(n);
            if (!w) {
              w = page(n)
                .then((p) => p.getTextContent())
                .then((c) => c.items.map((it) => ('str' in it ? it.str : '')).join(' '));
              words.set(n, w);
            }
            return w;
          },
        };
        if (live) setState({ status: 'ready', doc: api });
      })
      .catch(() => live && setState({ status: 'error' }));
    return () => {
      live = false;
      void task.destroy();
    };
  }, [url]);
  return (
    <>
      <style>{CSS}</style>
      {render(state)}
    </>
  );
}
