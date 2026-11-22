'use client';

/**
 * Kit element `pdfViewer`: a PDF read in the page (a record's pdf or file field, or a `value` URL), drawn by the PDF.js
 * engine page by page — only the pages near the view are drawn, and a page far away lets its picture go again. Go to a
 * page, zoom (fit the width, fit the page, or a percentage), search the words (they are highlighted on the page), download
 * it or open it in a new tab. Skeleton pages while it opens; a password asked for when it has one; a clear message, with
 * the download, when it can't be opened.
 *
 * Variants: `frame` (one scrolling column of pages in a bordered frame with a toolbar on top), `pages` (one page at a time
 * like a reader: large previous / next buttons beside it and a page counter under it) and `thumbnails` (a rail of small
 * pages beside the pages; on a phone a strip under them).
 */
import * as React from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, ExternalLink, FileText, Lock, Search, TriangleAlert, X, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { KindInfo } from './controls';
import { Engine } from './engine';
import { heightOf, part, type ElBase } from './el-kit';
import { asFile, fileHref } from './kinds';
import { t, tn } from './text';
import { locale, type ViewRow } from './view-hooks';

/* the engine's answers (engines/pdfjs): kept here, so an app without the engine still type-checks */
export interface PdfSize {
  w: number;
  h: number;
}
export interface PdfJob {
  promise: Promise<void>;
  cancel: () => void;
}
export interface PdfDoc {
  pages: number;
  /** each page's size at 100% (CSS pixels), the first page's until a page is read */
  size: (n: number) => PdfSize;
  /** draws page n (1-based) at `scale` onto the canvas, and its words into `text` (left out for thumbnails) */
  draw: (n: number, canvas: HTMLCanvasElement, text: HTMLDivElement | null, scale: number) => PdfJob;
  /** the words on page n, for searching */
  text: (n: number) => Promise<string>;
}
export type PdfState =
  | { status: 'loading'; progress: number }
  | { status: 'password'; wrong: boolean; submit: (password: string) => void }
  | { status: 'error' }
  | { status: 'ready'; doc: PdfDoc };


const EL = 'pdfViewer';
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
type Zoom = 'width' | 'page' | number;

export interface PdfViewerProps extends ElBase {
  record?: ViewRow | null;
  entity?: string;
  field?: string;
  info?: KindInfo;
  value?: unknown;
  label?: string;
  height?: string;
  download?: boolean;
}

const TOOL = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-foreground outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none';

function Skeleton({ pages = 2, cls }: { pages?: number; cls?: string }) {
  return (
    <div aria-hidden className={cn('grid justify-items-center gap-4 p-4', cls)}>
      {Array.from({ length: pages }, (_, i) => (
        <div key={i} className="aspect-[1/1.414] w-full max-w-2xl animate-pulse rounded-sm bg-background shadow-sm motion-reduce:animate-none">
          <div className="grid gap-3 p-[8%]">
            <div className="h-4 w-1/2 rounded bg-muted" />
            {[92, 86, 95, 70, 88, 60].map((w, k) => (
              <div key={k} className="h-2.5 rounded bg-muted" style={{ width: `${w}%` }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One page: a sheet of its size, drawn when it comes near the view (`root`), its words over it for selecting. */
function PageView({ doc, n, scale, root, query, thumb, parts, eager }: { doc: PdfDoc; n: number; scale: number; root: React.RefObject<HTMLElement | null>; query: string; thumb?: boolean; parts?: Record<string, string>; eager?: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const text = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(!!eager);
  const [drawn, setDrawn] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const size = doc.size(n);
  React.useEffect(() => {
    if (eager) return setNear(true);
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver((es) => setNear(es.some((e) => e.isIntersecting)), { root: root.current, rootMargin: thumb ? '400px' : '150% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [root, thumb, eager]);
  React.useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (!near) {
      // far away: its picture is let go (a long document keeps only a few pages in memory)
      c.width = 0;
      c.height = 0;
      setDrawn(false);
      return;
    }
    setFailed(false);
    const job = doc.draw(n, c, thumb ? null : text.current, scale);
    job.promise.then(() => setDrawn(true)).catch(() => setFailed(true));
    return () => job.cancel();
  }, [near, scale, n, doc, thumb]);
  React.useEffect(() => {
    const layer = text.current;
    if (!layer || !drawn) return;
    const q = query.trim().toLocaleLowerCase(locale());
    for (const s of layer.querySelectorAll<HTMLElement>('span')) {
      const hit = !!q && (s.textContent ?? '').toLocaleLowerCase(locale()).includes(q);
      if (hit) s.dataset.hit = '1';
      else delete s.dataset.hit;
    }
  }, [query, drawn]);
  const w = Math.floor(size.w * scale);
  const h = Math.floor(size.h * scale);
  return (
    <div
      ref={box}
      data-page={n}
      role={thumb ? undefined : 'img'}
      aria-label={thumb ? undefined : t('el.pdfViewer.pageOf', { at: String(n), count: String(doc.pages) })}
      style={{ width: w, height: h }}
      {...part(EL, thumb ? 'thumb' : 'page', parts, cn('relative shrink-0 overflow-hidden bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)] [color-scheme:light]', !drawn && 'animate-pulse motion-reduce:animate-none'), drawn ? 'drawn' : failed ? 'failed' : 'waiting')}
    >
      <canvas ref={canvas} aria-hidden className="block" />
      {!thumb ? <div ref={text} data-pdf-text="" /> : null}
      {failed ? (
        <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-muted-foreground">
          <TriangleAlert aria-hidden className="me-1 size-3.5" />
          {t('el.pdfViewer.pageFailed')}
        </span>
      ) : null}
    </div>
  );
}

function Viewer({ doc, variant, parts, url, name, heading, download, height }: { doc: PdfDoc; variant: string; parts?: Record<string, string>; url: string; name: string; heading: string; download: boolean; height?: string }) {
  const scroller = React.useRef<HTMLDivElement>(null);
  const rail = React.useRef<HTMLDivElement>(null);
  const searchBox = React.useRef<HTMLInputElement>(null);
  const [page, setPage] = React.useState(1);
  const [zoom, setZoom] = React.useState<Zoom>(variant === 'frame' ? 'width' : 'page');
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  const [searching, setSearching] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [hits, setHits] = React.useState<{ page: number; count: number }[] | null>(null);
  const [hitAt, setHitAt] = React.useState(0);
  const [pageText, setPageText] = React.useState('1');
  const [said, setSaid] = React.useState('');
  const swipe = React.useRef<number | null>(null);
  const pages = doc.pages;

  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  React.useEffect(() => setPageText(String(page)), [page]);

  const size = doc.size(page);
  const pad = variant === 'pages' ? 24 : 32;
  const fitW = box.w ? (box.w - pad) / size.w : 1;
  const fitP = box.h ? Math.min(fitW, (box.h - pad) / size.h) : fitW;
  const scale = Math.min(4, Math.max(0.25, zoom === 'width' ? fitW : zoom === 'page' ? fitP : zoom));
  const percent = Math.round(scale * 100);

  const goTo = (n: number) => {
    const next = Math.min(pages, Math.max(1, n));
    setPage(next);
    setSaid(t('el.pdfViewer.pageOf', { at: String(next), count: String(pages) }));
    if (variant !== 'pages') {
      const el = scroller.current?.querySelector<HTMLElement>(`[data-part="page"][data-page="${next}"]`);
      if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop - 12, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  };
  // the page in view, from where the column is scrolled to
  const onScroll = () => {
    if (variant === 'pages') return;
    const el = scroller.current;
    if (!el) return;
    const mark = el.scrollTop + el.clientHeight / 3;
    let cur = 1;
    for (const p of el.querySelectorAll<HTMLElement>('[data-part="page"]')) if (p.offsetTop <= mark) cur = Number(p.dataset.page);
    if (cur !== page) setPage(cur);
  };
  // the thumbnail of the page in view stays in sight
  React.useEffect(() => {
    rail.current?.querySelector<HTMLElement>(`[data-thumb="${page}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page]);

  const zoomBy = (d: number) => {
    const i = d > 0 ? ZOOMS.findIndex((z) => z > scale + 0.01) : ZOOMS.findLastIndex((z) => z < scale - 0.01);
    const z = ZOOMS[i] ?? (d > 0 ? ZOOMS[ZOOMS.length - 1] : ZOOMS[0]);
    setZoom(z);
    setSaid(t('el.pdfViewer.zoomIs', { n: String(Math.round(z * 100)) }));
  };

  // searching: every page's words, read once, then counted for the words asked
  React.useEffect(() => {
    const q = query.trim().toLocaleLowerCase(locale());
    if (!q) return setHits(null);
    let live = true;
    const timer = setTimeout(async () => {
      const out: { page: number; count: number }[] = [];
      for (let n = 1; n <= pages; n++) {
        const words = (await doc.text(n).catch(() => '')).toLocaleLowerCase(locale());
        let c = 0;
        for (let i = words.indexOf(q); i >= 0; i = words.indexOf(q, i + q.length)) c++;
        if (c) out.push({ page: n, count: c });
      }
      if (!live) return;
      setHits(out);
      setHitAt(0);
      const total = out.reduce((s, h) => s + h.count, 0);
      setSaid(total ? tn('el.pdfViewer.matches', total, { pages: String(out.length) }) : t('el.pdfViewer.noMatches'));
      if (out[0]) goTo(out[0].page);
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, doc, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepHit = (d: number) => {
    if (!hits?.length) return;
    const i = (hitAt + d + hits.length) % hits.length;
    setHitAt(i);
    goTo(hits[i].page);
  };
  const openSearch = () => {
    setSearching(true);
    requestAnimationFrame(() => searchBox.current?.focus());
  };

  const onKey = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const inField = (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT';
    if (mod && (e.key === '+' || e.key === '=')) zoomBy(1);
    else if (mod && e.key === '-') zoomBy(-1);
    else if (mod && e.key === '0') setZoom(variant === 'frame' ? 'width' : 'page');
    else if (mod && e.key.toLowerCase() === 'f') openSearch();
    else if (inField) return;
    else if (e.key === 'PageDown' || (variant === 'pages' && e.key === 'ArrowRight')) goTo(page + 1);
    else if (e.key === 'PageUp' || (variant === 'pages' && e.key === 'ArrowLeft')) goTo(page - 1);
    else if (e.key === 'Home') goTo(1);
    else if (e.key === 'End') goTo(pages);
    else return;
    e.preventDefault();
  };

  const counter = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(pageText);
        if (Number.isFinite(n)) goTo(n);
        else setPageText(String(page));
      }}
      {...part(EL, 'counter', parts, 'flex items-center gap-1.5 text-sm tabular-nums text-muted-foreground')}
    >
      <input
        inputMode="numeric"
        value={pageText}
        onChange={(e) => setPageText(e.target.value.replace(/\D/g, ''))}
        onBlur={() => setPageText(String(page))}
        aria-label={t('el.pdfViewer.page')}
        className="h-8 w-11 rounded-md border border-input bg-background text-center text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span>{t('el.pdfViewer.ofPages', { count: String(pages) })}</span>
    </form>
  );
  const zoomTools = (
    <div role="group" aria-label={t('el.pdfViewer.zoom')} {...part(EL, 'zoom', parts, 'flex items-center gap-0.5')}>
      <button type="button" onClick={() => zoomBy(-1)} disabled={scale <= ZOOMS[0]} aria-label={t('el.pdfViewer.zoomOut')} className={TOOL}>
        <ZoomOut aria-hidden className="size-4" />
      </button>
      <select
        value={typeof zoom === 'number' ? String(zoom) : zoom}
        onChange={(e) => setZoom(e.target.value === 'width' || e.target.value === 'page' ? e.target.value : Number(e.target.value))}
        aria-label={t('el.pdfViewer.zoom')}
        className="h-8 max-w-28 rounded-md border border-input bg-background px-1.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="width">{t('el.pdfViewer.fitWidth')}</option>
        <option value="page">{t('el.pdfViewer.fitPage')}</option>
        {typeof zoom !== 'number' ? <option value={String(scale)} disabled>{`${percent}%`}</option> : null}
        {ZOOMS.map((z) => (
          <option key={z} value={String(z)}>{`${Math.round(z * 100)}%`}</option>
        ))}
      </select>
      <button type="button" onClick={() => zoomBy(1)} disabled={scale >= ZOOMS[ZOOMS.length - 1]} aria-label={t('el.pdfViewer.zoomIn')} className={TOOL}>
        <ZoomIn aria-hidden className="size-4" />
      </button>
    </div>
  );
  const fileTools = (
    <div className="flex items-center gap-0.5">
      <button type="button" onClick={() => (searching ? setSearching(false) : openSearch())} aria-pressed={searching} aria-label={t('el.pdfViewer.search')} {...part(EL, 'searchToggle', parts, cn(TOOL, 'aria-pressed:bg-muted'))}>
        <Search aria-hidden className="size-4" />
      </button>
      {download ? (
        <a href={url} download={name} aria-label={t('el.pdfViewer.download')} {...part(EL, 'download', parts, TOOL)}>
          <Download aria-hidden className="size-4" />
        </a>
      ) : null}
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={t('el.pdfViewer.openNew')} {...part(EL, 'open', parts, TOOL)}>
        <ExternalLink aria-hidden className="size-4" />
      </a>
    </div>
  );
  const total = hits?.reduce((s, h) => s + h.count, 0) ?? 0;
  const searchRow = searching ? (
    <div role="search" {...part(EL, 'search', parts, 'flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2')}>
      <Search aria-hidden className="size-4 text-muted-foreground" />
      <input
        ref={searchBox}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.preventDefault(), stepHit(e.shiftKey ? -1 : 1));
          else if (e.key === 'Escape') (e.preventDefault(), setSearching(false), setQuery(''));
        }}
        placeholder={t('el.pdfViewer.searchPlaceholder')}
        aria-label={t('el.pdfViewer.search')}
        className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      <span className="text-xs tabular-nums text-muted-foreground">{hits === null ? '' : total ? tn('el.pdfViewer.matches', total, { pages: String(hits.length) }) : t('el.pdfViewer.noMatches')}</span>
      <button type="button" onClick={() => stepHit(-1)} disabled={!hits?.length} aria-label={t('el.pdfViewer.prevMatch')} className={TOOL}>
        <ChevronUp aria-hidden className="size-4" />
      </button>
      <button type="button" onClick={() => stepHit(1)} disabled={!hits?.length} aria-label={t('el.pdfViewer.nextMatch')} className={TOOL}>
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <button type="button" onClick={() => (setSearching(false), setQuery(''))} aria-label={t('el.pdfViewer.closeSearch')} className={TOOL}>
        <X aria-hidden className="size-4" />
      </button>
    </div>
  ) : null;
  const live = (
    <span role="status" aria-live="polite" className="sr-only">
      {said}
    </span>
  );
  const h = heightOf(height, variant === 'pages' ? 'h-[min(80vh,52rem)]' : 'h-[min(78vh,48rem)]');
  const column = (
    <div ref={scroller} onScroll={onScroll} tabIndex={0} aria-label={t('el.pdfViewer.pagesOf', { title: heading })} {...part(EL, 'scroller', parts, 'min-h-0 min-w-0 flex-1 overflow-auto bg-muted outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}>
      <div className="grid w-max min-w-full justify-items-center gap-4 p-4">
        {Array.from({ length: pages }, (_, i) => (
          <PageView key={i} doc={doc} n={i + 1} scale={scale} root={scroller} query={query} parts={parts} eager={i === 0} />
        ))}
      </div>
    </div>
  );

  if (variant === 'pages') {
    return (
      <section aria-label={heading} onKeyDown={onKey} data-variant={variant} {...part(EL, 'root', parts, cn('relative flex flex-col gap-3', h.cls))} style={h.style}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 {...part(EL, 'title', parts, 'flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground')}>
            <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{heading}</span>
          </h3>
          <div {...part(EL, 'toolbar', parts, 'flex items-center gap-1')}>
            {zoomTools}
            {fileTools}
          </div>
        </div>
        {searchRow ? <div className="overflow-hidden rounded-lg border border-border">{searchRow}</div> : null}
        <div className="relative flex min-h-0 flex-1 items-stretch gap-2 sm:gap-4">
          <button type="button" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t('el.pdfViewer.previous')} {...part(EL, 'prev', parts, 'hidden size-12 shrink-0 self-center items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 sm:inline-flex')}>
            <ChevronLeft aria-hidden className="size-6 rtl:rotate-180" />
          </button>
          <div
            ref={scroller}
            tabIndex={0}
            aria-label={t('el.pdfViewer.pagesOf', { title: heading })}
            onPointerDown={(e) => (swipe.current = e.pointerType === 'touch' ? e.clientX : null)}
            onPointerUp={(e) => {
              if (swipe.current === null) return;
              const dx = e.clientX - swipe.current;
              if (Math.abs(dx) > 50) goTo(page + (dx < 0 ? 1 : -1) * (document.dir === 'rtl' ? -1 : 1));
              swipe.current = null;
            }}
            {...part(EL, 'stage', parts, 'flex min-h-0 min-w-0 flex-1 touch-pan-y items-start justify-center overflow-auto rounded-xl bg-muted p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <PageView key={page} doc={doc} n={page} scale={scale} root={scroller} query={query} parts={parts} eager />
          </div>
          <button type="button" onClick={() => goTo(page + 1)} disabled={page >= pages} aria-label={t('el.pdfViewer.next')} {...part(EL, 'next', parts, 'hidden size-12 shrink-0 self-center items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 sm:inline-flex')}>
            <ChevronRight aria-hidden className="size-6 rtl:rotate-180" />
          </button>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button type="button" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t('el.pdfViewer.previous')} className={cn(TOOL, 'size-10 rounded-full border border-border sm:hidden')}>
            <ChevronLeft aria-hidden className="size-5 rtl:rotate-180" />
          </button>
          <div className="rounded-full border border-border bg-card px-3 py-1 shadow-xs ds-pill">{counter}</div>
          <button type="button" onClick={() => goTo(page + 1)} disabled={page >= pages} aria-label={t('el.pdfViewer.next')} className={cn(TOOL, 'size-10 rounded-full border border-border sm:hidden')}>
            <ChevronRight aria-hidden className="size-5 rtl:rotate-180" />
          </button>
        </div>
        {live}
      </section>
    );
  }

  const toolbar = (
    <div role="toolbar" aria-label={t('el.pdfViewer.tools')} {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-card px-2 py-1.5')}>
      <span {...part(EL, 'title', parts, 'hidden min-w-0 max-w-[14rem] items-center gap-2 truncate px-1 text-sm font-semibold text-foreground md:flex')}>
        <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{heading}</span>
      </span>
      <div className="flex items-center gap-0.5">
        <button type="button" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t('el.pdfViewer.previous')} {...part(EL, 'prev', parts, TOOL)}>
          <ChevronUp aria-hidden className="size-4" />
        </button>
        <button type="button" onClick={() => goTo(page + 1)} disabled={page >= pages} aria-label={t('el.pdfViewer.next')} {...part(EL, 'next', parts, TOOL)}>
          <ChevronDown aria-hidden className="size-4" />
        </button>
      </div>
      {counter}
      <span className="flex-1" />
      {zoomTools}
      {fileTools}
    </div>
  );

  if (variant === 'thumbnails') {
    return (
      <section aria-label={heading} onKeyDown={onKey} data-variant={variant} {...part(EL, 'root', parts, cn('flex flex-col overflow-hidden rounded-xl border border-border bg-card', h.cls))} style={h.style}>
        {toolbar}
        {searchRow}
        <div className="flex min-h-0 flex-1 flex-col-reverse sm:flex-row">
          <nav aria-label={t('el.pdfViewer.thumbnails')} ref={rail} {...part(EL, 'rail', parts, 'flex shrink-0 gap-3 overflow-auto border-t border-border bg-card p-3 sm:w-40 sm:flex-col sm:border-e sm:border-t-0')}>
            {Array.from({ length: pages }, (_, i) => {
              const n = i + 1;
              const sz = doc.size(n);
              const ts = (sz.w > sz.h ? 112 : 84) / sz.w;
              const hit = hits?.some((x) => x.page === n);
              return (
                <button
                  key={n}
                  type="button"
                  data-thumb={n}
                  onClick={() => goTo(n)}
                  aria-current={n === page ? 'page' : undefined}
                  aria-label={t('el.pdfViewer.pageOf', { at: String(n), count: String(pages) })}
                  className={cn('group/thumb grid shrink-0 justify-items-center gap-1 rounded-lg p-1.5 outline-none transition focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', n === page ? 'bg-[var(--sel,var(--foreground))]/10' : 'hover:bg-muted')}
                >
                  <span className={cn('rounded-sm ring-2 ring-offset-1 ring-offset-card', n === page ? 'ring-primary' : 'ring-transparent')}>
                    <PageView doc={doc} n={n} scale={ts} root={rail} query="" thumb parts={parts} />
                  </span>
                  <span className={cn('flex items-center gap-1 text-xs tabular-nums', n === page ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                    {hit ? <span aria-hidden className="size-1.5 rounded-full bg-primary" /> : null}
                    {String(n)}
                  </span>
                </button>
              );
            })}
          </nav>
          {column}
        </div>
        {live}
      </section>
    );
  }

  // frame
  return (
    <section aria-label={heading} onKeyDown={onKey} data-variant={variant} {...part(EL, 'root', parts, cn('flex flex-col overflow-hidden rounded-xl border border-border bg-card', h.cls))} style={h.style}>
      {toolbar}
      {searchRow}
      {column}
      {live}
    </section>
  );
}

function Password({ wrong, submit, parts }: { wrong: boolean; submit: (pw: string) => void; parts?: Record<string, string> }) {
  const [pw, setPw] = React.useState('');
  const id = React.useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pw) submit(pw);
      }}
      {...part(EL, 'password', parts, 'mx-auto grid w-full max-w-sm gap-3 p-6 text-center')}
    >
      <Lock aria-hidden className="mx-auto size-7 text-muted-foreground" />
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {t('el.pdfViewer.passwordAsk')}
      </label>
      <input id={id} type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={wrong || undefined} aria-describedby={wrong ? `${id}-err` : undefined} className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-danger" />
      {wrong ? (
        <p id={`${id}-err`} role="alert" className="text-xs text-danger">
          {t('el.pdfViewer.passwordWrong')}
        </p>
      ) : null}
      <button type="submit" className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        {t('el.pdfViewer.open')}
      </button>
    </form>
  );
}

export function ElPdfViewer({ v: _v, variant = 'frame', studio, parts, className, record, field, info, value, label, height, download = true }: PdfViewerProps) {
  const raw = record ? record[info?.name ?? field ?? ''] : value;
  const file = asFile(Array.isArray(raw) ? raw[0] : raw);
  const url = file ? fileHref(file) : null;
  const name = file?.name ?? 'document.pdf';
  const pretty = file?.name && !/^[\w-]{20,}\.pdf$/i.test(file.name) ? file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() : '';
  const heading = label || pretty || info?.label || t('el.pdfViewer.document');
  const h = heightOf(height, variant === 'pages' ? 'h-[min(80vh,52rem)]' : 'h-[min(78vh,48rem)]');
  const shell = (state: string, body: React.ReactNode) => (
    <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('flex flex-col overflow-hidden rounded-xl border border-border bg-muted', h.cls, className), state)} data-studio={studio} style={h.style}>
      {body}
    </section>
  );
  if (!url) {
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground', className), 'empty')} data-studio={studio}>
        <FileText aria-hidden className="size-8" />
        {t('el.pdfViewer.empty')}
      </div>
    );
  }
  const links = (
    <div className="flex flex-wrap justify-center gap-2">
      <a href={url} download={name} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
        <Download aria-hidden className="size-4" />
        {t('el.pdfViewer.download')}
      </a>
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
        <ExternalLink aria-hidden className="size-4" />
        {t('el.pdfViewer.openNew')}
      </a>
    </div>
  );
  const render = (s: PdfState): React.ReactNode => {
    if (s.status === 'loading')
      return shell(
        'loading',
        <div role="status" aria-busy aria-label={t('el.pdfViewer.loading')} className="relative min-h-0 flex-1 overflow-hidden">
          {s.progress > 0 ? <span className="absolute inset-x-0 top-0 h-0.5 bg-primary transition-[width]" style={{ width: `${Math.round(s.progress * 100)}%` }} /> : null}
          <Skeleton />
        </div>,
      );
    if (s.status === 'password') return shell('locked', <div className="flex flex-1 items-center bg-card">{<Password wrong={s.wrong} submit={s.submit} parts={parts} />}</div>);
    if (s.status === 'error')
      return shell(
        'error',
        <div role="alert" {...part(EL, 'error', parts, 'flex flex-1 flex-col items-center justify-center gap-3 bg-card p-6 text-center')}>
          <TriangleAlert aria-hidden className="size-8 text-warning" />
          <p className="text-sm font-medium text-foreground">{t('el.pdfViewer.failed')}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{t('el.pdfViewer.failedHint')}</p>
          {links}
        </div>,
      );
    return (
      <div className={cn('min-w-0', className)}>
        <Viewer doc={s.doc} variant={variant} parts={parts} url={url} name={name} heading={heading} download={download} height={height} />
      </div>
    );
  };
  return <Engine name="pdfjs" props={{ url, render }} fallback={shell('loading', <Skeleton />)} />;
}
