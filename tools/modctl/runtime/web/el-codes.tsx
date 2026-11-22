'use client';

/**
 * Codes, drawn in the page and never by an outside service:
 *
 *   `qrCode`   a QR code for a page of the app (`to`, made a full address) or any text (`value`): `card` (the code framed
 *              with its title, caption and actions), `badge` (a small code beside its words, for a line or a sidebar) and
 *              `ticket` (a tear-off ticket: title and details on the stub, a dashed tear line, the code on the other side).
 *   `barcode`  one barcode (CODE128, EAN-13, UPC-A, CODE39) for a value or a record's field: `plain`, `framed` (a card with
 *              its label and actions) and `tag` (a hanging price tag, punched at the top).
 *   `labels`   a printable sheet of labels from a `source`'s rows, each with a barcode or a QR code of a field, a title, lines
 *              and a price: `sheet` (a grid like a label sheet), `roll` (one label after another, as a label printer's roll)
 *              and `cards` (shelf-edge cards with a large price).
 *
 * Each can be downloaded (SVG or PNG, in the colours it shows) and printed: printing shows the code or the sheet alone, on
 * paper of its size, with nothing of the app around it. Paper is paper: labels and printed codes are dark on white.
 */
import * as React from 'react';
import { Check, Copy, Download, Printer, QrCode, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Engine } from './engine';
import { part, type ElBase } from './el-kit';
import { shortUrl } from './kinds';
import { t, tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

// ── shared ────────────────────────────────────────────────────────────────────────────────────────

/** A page link (or any text) as a full address, worked out in the browser (the server doesn't know the origin). */
function useAbsolute(href?: string, text?: string): string | undefined {
  const [abs, setAbs] = React.useState<string | undefined>(text || undefined);
  React.useEffect(() => {
    if (text) return setAbs(text);
    if (!href) return setAbs(undefined);
    try {
      setAbs(new URL(href, window.location.origin).toString());
    } catch {
      setAbs(href);
    }
  }, [href, text]);
  return abs;
}

/**
 * Print CSS that shows one node alone, on paper of `page` (a CSS @page size), dark on white — only while that node's Print
 * button is printing (`html[data-printing]`), so several codes on one page never print over each other; the paper is a
 * named page, so each keeps its own size.
 */
function printCss(id: string, page: string, margin = '12mm', extra = '') {
  const on = `html[data-printing="${id}"]`;
  return `@media print {
  @page p${id} { size: ${page}; margin: ${margin}; }
  ${on} body * { visibility: hidden !important; }
  ${on} [data-print="${id}"], ${on} [data-print="${id}"] * { visibility: visible !important; color: black !important; box-shadow: none !important; }
  ${on} [data-print="${id}"] { page: p${id}; position: absolute !important; inset: 0 auto auto 0 !important; margin: 0 !important; background: white !important; }
  ${on} [data-print="${id}"] [data-noprint] { display: none !important; }
  ${extra.replace(/\[data-print=/g, `${on} [data-print=`)}
}`;
}

/** Prints the node `id` alone (its print CSS applies only while this runs). */
function printOne(id: string) {
  const root = document.documentElement;
  root.dataset.printing = id;
  const done = () => {
    if (root.dataset.printing === id) delete root.dataset.printing;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

/** A drawn code as a file: its SVG with the colours it shows written in, or a PNG of it at `scale`. */
async function saveCode(svg: SVGSVGElement | null, name: string, as: 'svg' | 'png', scale = 8) {
  if (!svg) return;
  const fg = getComputedStyle(svg).color;
  let bg = 'white';
  for (let el: Element | null = svg; el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) {
      bg = c;
      break;
    }
  }
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const vb = svg.viewBox.baseVal;
  const w = vb?.width || svg.clientWidth;
  const h = vb?.height || svg.clientHeight;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(w));
  copy.setAttribute('height', String(h));
  copy.removeAttribute('class');
  copy.removeAttribute('style');
  const back = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  back.setAttribute('x', String(vb?.x ?? 0));
  back.setAttribute('y', String(vb?.y ?? 0));
  back.setAttribute('width', String(w));
  back.setAttribute('height', String(h));
  back.setAttribute('fill', bg);
  copy.insertBefore(back, copy.firstChild);
  const text = new XMLSerializer().serializeToString(copy).replace(/currentColor/g, fg);
  const fileName = `${name.replace(/[^\w.-]+/g, '-').replace(/^-|-$/g, '') || 'code'}.${as}`;
  const give = (blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (as === 'svg') return give(new Blob([text], { type: 'image/svg+xml' }));
  const img = new Image();
  const px = Math.max(1, scale);
  await new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error('image'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * px);
  canvas.height = Math.round(h * px);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  await new Promise<void>((ok) => canvas.toBlob((b) => (b && give(b), ok()), 'image/png'));
}

const ACT = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';
const ICON = 'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

/** Download (PNG, SVG), print and copy, as labelled buttons or as icons. */
function Actions({ el, parts, holder, name, download, print, copy, icons, onPrint }: { el: string; parts?: Record<string, string>; holder: React.RefObject<HTMLElement | null>; name: string; download?: boolean; print?: boolean; copy?: string; icons?: boolean; onPrint: () => void }) {
  const [copied, setCopied] = React.useState(false);
  if (!download && !print && !copy) return null;
  const svg = () => holder.current?.querySelector<SVGSVGElement>('svg[role="img"]') ?? null;
  const save = (as: 'svg' | 'png') => void saveCode(svg(), name, as).catch(() => toast.error(t('el.qrCode.saveFailed')));
  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(copy!);
      setCopied(true);
      toast.success(t('el.qrCode.copied'));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t('el.qrCode.copyFailed'));
    }
  };
  return (
    <div data-noprint="" {...part(el, 'actions', parts, cn('flex flex-wrap items-center print:hidden', icons ? 'gap-0.5' : 'gap-2'))}>
      {download ? (
        icons ? (
          <button type="button" onClick={() => save('png')} aria-label={t('el.qrCode.downloadPng')} className={ICON}>
            <Download aria-hidden className="size-4" />
          </button>
        ) : (
          <>
            <button type="button" onClick={() => save('png')} aria-label={t('el.qrCode.downloadPng')} {...part(el, 'download', parts, ACT)}>
              <Download aria-hidden className="size-4" />
              {t('el.qrCode.png')}
            </button>
            <button type="button" onClick={() => save('svg')} aria-label={t('el.qrCode.downloadSvg')} className={ACT}>
              {t('el.qrCode.svg')}
            </button>
          </>
        )
      ) : null}
      {print ? (
        <button type="button" onClick={onPrint} aria-label={icons ? t('el.qrCode.print') : undefined} {...part(el, 'print', parts, icons ? ICON : ACT)}>
          <Printer aria-hidden className="size-4" />
          {icons ? null : t('el.qrCode.print')}
        </button>
      ) : null}
      {copy ? (
        <button type="button" onClick={() => void doCopy()} aria-label={icons ? t('el.qrCode.copy') : undefined} {...part(el, 'copy', parts, icons ? ICON : ACT)}>
          {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
          {icons ? null : t('el.qrCode.copy')}
        </button>
      ) : null}
    </div>
  );
}

function Invalid({ text, cls }: { text: string; cls?: string }) {
  return (
    <span role="img" aria-label={text} className={cn('flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border p-2 text-center text-xs text-muted-foreground', cls)}>
      <TriangleAlert aria-hidden className="size-4 text-warning" />
      {text}
    </span>
  );
}

function QrDrawing({ text, label, cls }: { text?: string; label: string; cls: string }) {
  const [bad, setBad] = React.useState(false);
  const onInvalid = React.useCallback((b: boolean) => setBad(b), []);
  if (!text) return <span aria-hidden className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', cls)} />;
  return (
    <>
      <Engine name="qr" props={{ text, label, className: cn('block', cls), onInvalid }} fallback={<span className={cn('block animate-pulse rounded-md bg-muted motion-reduce:animate-none', cls)} />} />
      {bad ? <Invalid text={t('el.qrCode.tooLong')} cls={cls} /> : null}
    </>
  );
}

function BarDrawing({ value, format, label, height, showValue, cls, fontSize }: { value: string; format: string; label: string; height: number; showValue: boolean; cls: string; fontSize?: number }) {
  const [bad, setBad] = React.useState(false);
  const onInvalid = React.useCallback((b: boolean) => setBad(b), []);
  if (!value) return <Invalid text={t('el.barcode.noValue')} cls={cls} />;
  return (
    <>
      <Engine name="barcode" props={{ value, format, label, height, displayValue: showValue, fontSize, className: cn('block h-auto max-w-full', cls), onInvalid }} fallback={<span className={cn('block h-12 animate-pulse rounded bg-muted motion-reduce:animate-none', cls)} />} />
      {bad ? <Invalid text={t('el.barcode.invalid', { format: FORMAT_NAME[format] ?? format })} cls={cls} /> : null}
    </>
  );
}

// ── qrCode ────────────────────────────────────────────────────────────────────────────────────────

const QR_SIZE: Record<string, string> = { sm: 'size-28', md: 'size-44', lg: 'size-60' };

export interface QrCodeProps extends ElBase {
  to?: string;
  value?: unknown;
  label?: string;
  caption?: string;
  size?: 'sm' | 'md' | 'lg';
  download?: boolean;
  print?: boolean;
  copy?: boolean;
  details?: { label: string; value: string }[];
}

export function ElQrCode({ variant = 'card', studio, parts, className, to, value, label, caption, size, download = true, print = true, copy, details }: QrCodeProps) {
  const EL = 'qrCode';
  const text = useAbsolute(to, value === undefined || value === null || value === '' ? undefined : String(value));
  const holder = React.useRef<HTMLDivElement>(null);
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const heading = label ?? t('el.qrCode.scan');
  const alt = t('el.qrCode.alt', { title: heading });
  const shown = text && /^https?:\/\//.test(text) ? shortUrl(text) : undefined;
  const linkCopy = copy ?? !!to;
  const doPrint = () => printOne(id);
  const css = <style>{printCss(id, variant === 'ticket' ? 'A4 landscape' : 'A4')}</style>;

  if (variant === 'badge') {
    const sz = size === 'lg' ? 'size-28' : size === 'md' ? 'size-20' : 'size-16';
    return (
      <div ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, cn('inline-flex max-w-full items-center gap-3 rounded-lg border border-border bg-card p-2 pe-3 text-card-foreground', className))} data-studio={studio}>
        {css}
        <span {...part(EL, 'code', parts, 'shrink-0 rounded-md bg-background p-1 text-foreground')}>
          <QrDrawing text={text} label={alt} cls={sz} />
        </span>
        <span className="grid min-w-0 gap-0.5">
          <span {...part(EL, 'title', parts, 'truncate text-sm font-semibold text-foreground')}>{heading}</span>
          {caption ? <span {...part(EL, 'caption', parts, 'line-clamp-2 text-xs text-muted-foreground')}>{caption}</span> : null}
          <Actions el={EL} parts={parts} holder={holder} name={heading} download={download} print={print} copy={linkCopy ? text : undefined} icons onPrint={doPrint} />
        </span>
      </div>
    );
  }

  if (variant === 'ticket') {
    return (
      <div className={cn('grid w-full max-w-3xl gap-3', className)}>
        {css}
        <div ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, 'relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm sm:flex-row')} data-studio={studio}>
          <div {...part(EL, 'stub', parts, 'grid flex-1 content-start gap-4 p-6')}>
            <span className="ds-label inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              <QrCode aria-hidden className="size-3.5" />
              {t('el.qrCode.ticket')}
            </span>
            <h3 {...part(EL, 'title', parts, 'ds-display text-2xl font-semibold leading-tight text-foreground')}>{heading}</h3>
            {details?.length ? (
              <dl {...part(EL, 'details', parts, 'grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3')}>
                {details.map((d, i) => (
                  <div key={i} className="grid min-w-0 gap-0.5">
                    <dt className="ds-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{d.label}</dt>
                    <dd className="truncate text-sm font-semibold text-foreground">{d.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {caption ? <p {...part(EL, 'caption', parts, 'text-sm text-muted-foreground')}>{caption}</p> : null}
          </div>
          {/* the tear line, with a notch at each end */}
          <div aria-hidden {...part(EL, 'divider', parts, 'relative mx-6 border-t-2 border-dashed border-border sm:mx-0 sm:my-6 sm:border-s-2 sm:border-t-0')}>
            <span className="absolute -start-9 -top-3 size-6 rounded-full border border-border bg-background sm:-start-3 sm:-top-9" />
            <span className="absolute -end-9 -top-3 size-6 rounded-full border border-border bg-background sm:-bottom-9 sm:-start-3 sm:end-auto sm:top-auto" />
          </div>
          <div {...part(EL, 'side', parts, 'grid justify-items-center gap-2 p-6 sm:w-64')}>
            <span {...part(EL, 'code', parts, 'rounded-lg bg-background p-2 text-foreground')}>
              <QrDrawing text={text} label={alt} cls={size === 'lg' ? 'size-52' : size === 'sm' ? 'size-32' : 'size-40'} />
            </span>
            {shown ? <span className="max-w-full truncate font-mono text-[11px] text-muted-foreground">{shown}</span> : null}
          </div>
        </div>
        <Actions el={EL} parts={parts} holder={holder} name={heading} download={download} print={print} copy={linkCopy ? text : undefined} onPrint={doPrint} />
      </div>
    );
  }

  // card
  return (
    <div ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, cn('grid w-full max-w-xs justify-items-center gap-3 rounded-xl border border-border bg-card p-[var(--ds-pad,1.25rem)] text-center text-card-foreground shadow-xs', className))} data-studio={studio}>
      {css}
      <h3 {...part(EL, 'title', parts, 'text-base font-semibold text-foreground')}>{heading}</h3>
      <span {...part(EL, 'code', parts, 'rounded-lg border border-border bg-background p-2 text-foreground')}>
        <QrDrawing text={text} label={alt} cls={QR_SIZE[size ?? 'md']} />
      </span>
      {caption ? <p {...part(EL, 'caption', parts, 'text-sm text-muted-foreground')}>{caption}</p> : null}
      {shown ? <p className="max-w-full truncate font-mono text-xs text-muted-foreground">{shown}</p> : null}
      <Actions el={EL} parts={parts} holder={holder} name={heading} download={download} print={print} copy={linkCopy ? text : undefined} onPrint={doPrint} />
    </div>
  );
}

// ── barcode ───────────────────────────────────────────────────────────────────────────────────────

const FORMATS: Record<string, string> = { CODE128: 'CODE128', EAN13: 'EAN13', UPC: 'UPC', CODE39: 'CODE39', EAN8: 'EAN8', ITF14: 'ITF14' };
const FORMAT_NAME: Record<string, string> = { CODE128: 'Code 128', EAN13: 'EAN-13', UPC: 'UPC-A', CODE39: 'Code 39', EAN8: 'EAN-8', ITF14: 'ITF-14' }; // text-lint-ignore
const BAR_H: Record<string, number> = { sm: 36, md: 60, lg: 90 };
const BAR_W: Record<string, string> = { sm: 'w-40', md: 'w-56', lg: 'w-80' };

export interface BarcodeProps extends ElBase {
  value?: unknown;
  format?: string;
  label?: string;
  caption?: string;
  extra?: string;
  size?: 'sm' | 'md' | 'lg';
  showValue?: boolean;
  download?: boolean;
  print?: boolean;
}

export function ElBarcode({ variant = 'plain', studio, parts, className, value, format = 'CODE128', label, caption, extra, size = 'md', showValue = true, download, print }: BarcodeProps) {
  const EL = 'barcode';
  const code = value === undefined || value === null ? '' : String(value).trim();
  const fmt = FORMATS[format] ?? 'CODE128';
  const holder = React.useRef<HTMLDivElement>(null);
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const alt = t('el.barcode.alt', { format: FORMAT_NAME[fmt], value: code });
  const drawing = <BarDrawing value={code} format={fmt} label={alt} height={BAR_H[size] ?? 60} showValue={showValue} cls={cn('max-w-full', variant === 'tag' ? 'w-full' : BAR_W[size])} />;
  const css = <style>{printCss(id, variant === 'tag' ? '70mm 110mm' : 'A4')}</style>;
  const name = label || code || 'barcode';

  if (variant === 'tag') {
    return (
      <div className={cn('inline-grid justify-items-center gap-3', className)}>
        {css}
        {/* the tag's shape (corners cut, punched at the top), its shadow drawn round that shape */}
        <div ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, 'drop-shadow-md')} data-studio={studio}>
          <div {...part(EL, 'tag', parts, 'relative grid w-56 justify-items-center gap-2 bg-card px-5 pb-5 pt-10 text-center text-card-foreground [clip-path:polygon(22%_0,78%_0,100%_14%,100%_100%,0_100%,0_14%)]')}>
            <span aria-hidden {...part(EL, 'hole', parts, 'absolute top-3.5 size-3.5 rounded-full border-2 border-border bg-background')} />
            {label ? <p {...part(EL, 'title', parts, 'line-clamp-2 text-sm font-semibold text-foreground')}>{label}</p> : null}
            {extra ? <p {...part(EL, 'extra', parts, 'ds-display text-3xl font-bold tabular-nums text-foreground')}>{extra}</p> : null}
            <span {...part(EL, 'code', parts, 'w-full text-foreground')}>{drawing}</span>
            {caption ? <p {...part(EL, 'caption', parts, 'text-xs text-muted-foreground')}>{caption}</p> : null}
          </div>
        </div>
        <Actions el={EL} parts={parts} holder={holder} name={name} download={download} print={print} icons onPrint={() => printOne(id)} />
      </div>
    );
  }
  if (variant === 'framed') {
    return (
      <div ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, cn('inline-grid max-w-full justify-items-center gap-3 rounded-xl border border-border bg-card p-[var(--ds-pad,1.25rem)] text-center text-card-foreground shadow-xs', className))} data-studio={studio}>
        {css}
        {label ? <p {...part(EL, 'title', parts, 'text-sm font-semibold text-foreground')}>{label}</p> : null}
        <span {...part(EL, 'code', parts, 'rounded-md bg-background px-3 py-2 text-foreground')}>{drawing}</span>
        {caption || extra ? (
          <p {...part(EL, 'caption', parts, 'flex items-center gap-2 text-xs text-muted-foreground')}>
            {caption}
            {extra ? <span className="font-semibold text-foreground">{extra}</span> : null}
          </p>
        ) : null}
        <Actions el={EL} parts={parts} holder={holder} name={name} download={download ?? true} print={print ?? true} onPrint={() => printOne(id)} />
      </div>
    );
  }
  return (
    <figure ref={holder} data-print={id} data-variant={variant} {...part(EL, 'root', parts, cn('inline-grid max-w-full justify-items-start gap-1 text-foreground', className))} data-studio={studio}>
      {css}
      {drawing}
      {caption || label ? <figcaption {...part(EL, 'caption', parts, 'text-xs text-muted-foreground')}>{caption ?? label}</figcaption> : null}
      <Actions el={EL} parts={parts} holder={holder} name={name} download={download} print={print} icons onPrint={() => printOne(id)} />
    </figure>
  );
}

// ── labels ────────────────────────────────────────────────────────────────────────────────────────

/** Label sizes in millimetres (like Avery's): small 38.1 × 21.2 (address), medium 63.5 × 38.1 (product), shipping 99.1 × 139. */
const LABEL: Record<string, { w: number; h: number; per: number }> = {
  small: { w: 38.1, h: 21.2, per: 4 },
  medium: { w: 63.5, h: 38.1, per: 3 },
  shipping: { w: 99.1, h: 139, per: 2 },
};

export interface LabelsProps extends ElBase {
  source: ViewQuery;
  code: string;
  symbol?: 'barcode' | 'qr';
  format?: string;
  title?: (r: ViewRow) => string;
  text?: (r: ViewRow) => string;
  extra?: (r: ViewRow) => string;
  link?: (r: ViewRow) => string;
  per?: number;
  size?: 'small' | 'medium' | 'shipping';
  copies?: number;
  printButton?: boolean;
  label?: string;
}

function LabelLink({ href, children }: { href?: string; children: (abs?: string) => React.ReactNode }) {
  const abs = useAbsolute(href);
  return <>{children(abs)}</>;
}

export function ElLabels({ variant = 'sheet', studio, parts, className, source, code, symbol = 'barcode', format = 'CODE128', title, text, extra, link, per, size = 'medium', copies = 1, printButton = true, label }: LabelsProps) {
  const EL = 'labels';
  const list = useViewList({ ...source, limit: source.limit ?? 120 });
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const dim = LABEL[size] ?? LABEL.medium;
  const cols = Math.min(4, Math.max(2, per ?? dim.per));
  const fmt = FORMATS[format] ?? 'CODE128';
  const heading = label ?? t('el.labels.label');
  const items = React.useMemo(() => list.rows.flatMap((r) => Array.from({ length: Math.max(1, Math.min(20, copies)) }, (_, k) => ({ row: r, k }))), [list.rows, copies]);
  const small = size === 'small';
  const css =
    variant === 'roll'
      ? printCss(id, `${dim.w}mm ${dim.h}mm`, '0', `[data-print="${id}"] [data-part="label"] { break-after: page; border: 0 !important; width: ${dim.w}mm !important; height: ${dim.h}mm !important; } [data-print="${id}"] [data-part="perforation"] { display: none !important; }`)
      : printCss(id, 'A4', '8mm', `[data-print="${id}"] { width: 194mm !important; } [data-print="${id}"] [data-part="label"] { break-inside: avoid; }`);

  const symbolFor = (r: ViewRow, cls: string, qrCls: string) => {
    const v = r[code] === undefined || r[code] === null ? '' : String(r[code]);
    if (symbol === 'qr') {
      return (
        <LabelLink href={link?.(r)}>
          {(abs) => <QrDrawing text={abs ?? (v || undefined)} label={t('el.qrCode.alt', { title: title?.(r) || v })} cls={qrCls} />}
        </LabelLink>
      );
    }
    return <BarDrawing value={v} format={fmt} label={t('el.barcode.alt', { format: FORMAT_NAME[fmt], value: v })} height={small ? 34 : size === 'shipping' ? 80 : 46} showValue={!small} fontSize={small ? 12 : 14} cls={cls} />;
  };

  const toolbar = (
    <div data-noprint="" {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center justify-between gap-3 print:hidden')}>
      <p className="text-sm text-muted-foreground">{list.loading ? t('el.labels.loading') : tn('el.labels.count', items.length)}</p>
      {printButton ? (
        <button type="button" onClick={() => printOne(id)} disabled={!items.length} {...part(EL, 'print', parts, cn(ACT, 'disabled:opacity-50'))}>
          <Printer aria-hidden className="size-4" />
          {t('el.labels.print')}
        </button>
      ) : null}
    </div>
  );
  if (list.loading) {
    return (
      <div role="status" aria-busy aria-label={t('el.labels.loading')} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className), 'loading')} data-studio={studio}>
        {toolbar}
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${variant === 'roll' ? 1 : cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols * 2 }, (_, i) => (
            <span key={i} className="animate-pulse rounded-md bg-muted motion-reduce:animate-none" style={{ aspectRatio: `${dim.w} / ${dim.h}` }} />
          ))}
        </div>
      </div>
    );
  }
  if (!items.length) {
    return (
      <div data-variant={variant} role={list.error ? 'alert' : undefined} {...part(EL, 'root', parts, cn('rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground', className), list.error ? 'error' : 'empty')} data-studio={studio}>
        {list.error ? t('el.labels.failed') : t('el.labels.empty')}
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
        <style>{css}</style>
        {toolbar}
        {/* shelf-edge strips: one long strip a row, the way they run along a shelf */}
        <div data-print={id} {...part(EL, 'sheet', parts, 'grid gap-2 print:gap-[3mm]')}>
          {items.map(({ row, k }) => (
            <article key={`${row.id}-${k}`} {...part(EL, 'label', parts, 'flex min-h-20 items-stretch overflow-hidden rounded-md border border-border bg-white text-black [color-scheme:light] print:rounded-none')}>
              <span aria-hidden className="w-1.5 shrink-0 bg-primary print:bg-black" />
              <div className="grid min-w-0 flex-1 content-between gap-2 p-3">
                <div className="min-w-0">
                  {title ? <h3 {...part(EL, 'title', parts, 'line-clamp-2 text-sm font-semibold leading-snug')}>{title(row)}</h3> : null}
                  {text ? <p {...part(EL, 'lines', parts, 'line-clamp-2 whitespace-pre-line text-xs opacity-70')}>{text(row)}</p> : null}
                </div>
                {extra ? <p {...part(EL, 'extra', parts, 'ds-display text-3xl font-bold leading-none tabular-nums')}>{extra(row)}</p> : null}
              </div>
              <div className="flex w-[34%] max-w-72 shrink-0 items-center justify-center border-s border-dashed border-black/20 p-2">{symbolFor(row, 'w-full', 'size-16')}</div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  if (variant === 'roll') {
    return (
      <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
        <style>{css}</style>
        {toolbar}
        <div className="flex justify-center rounded-xl bg-muted px-4 py-6 print:block print:bg-transparent print:p-0">
          <div data-print={id} {...part(EL, 'sheet', parts, 'grid w-full max-w-[min(100%,26rem)] bg-white text-black shadow-md [color-scheme:light] print:max-w-none print:shadow-none')} style={{ width: `${dim.w * 1.6}mm` }}>
            {items.map(({ row, k }, i) => (
              <React.Fragment key={`${row.id}-${k}`}>
                {i > 0 ? <span aria-hidden {...part(EL, 'perforation', parts, 'mx-2 border-t border-dashed border-black/30')} /> : null}
                <article {...part(EL, 'label', parts, 'flex items-center gap-3 overflow-hidden px-4 py-3')} style={{ aspectRatio: `${dim.w} / ${dim.h}` }}>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    {title ? <h3 {...part(EL, 'title', parts, cn('line-clamp-2 font-semibold leading-tight', small ? 'text-xs' : 'text-sm'))}>{title(row)}</h3> : null}
                    {text ? <p {...part(EL, 'lines', parts, 'line-clamp-3 whitespace-pre-line text-[11px] opacity-70')}>{text(row)}</p> : null}
                    {extra ? <p {...part(EL, 'extra', parts, 'mt-1 text-lg font-bold tabular-nums')}>{extra(row)}</p> : null}
                  </div>
                  <div className={cn('flex shrink-0 items-center justify-center', symbol === 'qr' ? '' : 'w-1/2')}>{symbolFor(row, 'w-full', small ? 'size-14' : 'size-24')}</div>
                </article>
              </React.Fragment>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // sheet: a grid of labels on a page, as a label sheet
  return (
    <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
      <style>{css}</style>
      {toolbar}
      <div className="overflow-x-auto rounded-xl bg-muted p-3 sm:p-6 print:overflow-visible print:bg-transparent print:p-0">
        <div data-print={id} {...part(EL, 'sheet', parts, 'mx-auto grid gap-[2mm] bg-white p-[4mm] text-black shadow-md [color-scheme:light] print:p-0 print:shadow-none')} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: `${cols * dim.w + (cols - 1) * 2 + 8}mm`, minWidth: `${Math.min(cols * 30, 120)}mm` }}>
          {items.map(({ row, k }) => (
            <article key={`${row.id}-${k}`} {...part(EL, 'label', parts, cn('flex flex-col items-center justify-center gap-1 overflow-hidden rounded-[2mm] border border-black/15 text-center', small ? 'p-[1.5mm]' : 'p-[3mm]'))} style={{ aspectRatio: `${dim.w} / ${dim.h}` }}>
              {title ? <h3 {...part(EL, 'title', parts, cn('line-clamp-1 w-full font-semibold leading-tight', small ? 'text-[9px]' : 'text-xs'))}>{title(row)}</h3> : null}
              {text && !small ? <p {...part(EL, 'lines', parts, 'line-clamp-2 w-full whitespace-pre-line text-[10px] leading-snug opacity-70')}>{text(row)}</p> : null}
              <div className="flex min-h-0 w-full flex-1 items-center justify-center">{symbolFor(row, 'max-h-full w-[88%]', small ? 'size-10' : size === 'shipping' ? 'size-32' : 'size-16')}</div>
              {extra ? <p {...part(EL, 'extra', parts, cn('font-bold tabular-nums', small ? 'text-[10px]' : 'text-sm'))}>{extra(row)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
