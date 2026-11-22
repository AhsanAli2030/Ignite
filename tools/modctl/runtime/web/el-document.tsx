'use client';

/**
 * Kit element `document` (P21): paper the browser prints or saves as a PDF — an invoice, a receipt, a letter, a
 * certificate, a label, a ticket, a badge, a report. Its words and rows are the page's own markup (children); the
 * element gives them the sheet (A4, Letter, an 80 mm till roll, a 62 mm label), the margins, the letterhead with the
 * app's brand and the look of the kind of paper it is, and a Print button. Printing shows only the sheet, at its size,
 * with nothing of the app around it; a long one breaks across pages between rows, never through one.
 */
import * as React from 'react';
import { Printer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { SPEC } from './spec';
import { t } from './text';

type Kind = 'invoice' | 'receipt' | 'letter' | 'certificate' | 'label' | 'ticket' | 'badge' | 'report';

/** Each sheet's width, its shape (width / height, kept on screen as the column narrows) and its CSS page size. */
const SHEET: Record<string, { w: string; ratio?: string; css: string }> = {
  A4: { w: '210mm', ratio: '210 / 297', css: 'A4' },
  letter: { w: '8.5in', ratio: '8.5 / 11', css: 'letter' },
  A4landscape: { w: '297mm', ratio: '297 / 210', css: 'A4 landscape' },
  receipt: { w: '80mm', css: '80mm auto' },
  label: { w: '62mm', ratio: '62 / 29', css: '62mm 29mm' },
  ticket: { w: '200mm', ratio: '200 / 80', css: '200mm 80mm' },
  badge: { w: '86mm', ratio: '86 / 54', css: '86mm 54mm' },
};

/** Each kind's paper, unless `size` says otherwise. */
const DEFAULT_SIZE: Record<Kind, string> = { invoice: 'A4', receipt: 'receipt', letter: 'A4', certificate: 'A4landscape', label: 'label', ticket: 'ticket', badge: 'badge', report: 'A4' };

export interface DocumentProps extends ElBase {
  title?: string;
  /** A4, letter, A4landscape, receipt (80 mm), label (62 × 29 mm), ticket, badge */
  size?: string;
  /** the Print button (default on) */
  printButton?: boolean;
  children?: React.ReactNode;
}

export function ElDocument({ variant = 'invoice', studio, parts, className, title, size, printButton = true, children }: DocumentProps) {
  const kind = (variant as Kind) in DEFAULT_SIZE ? (variant as Kind) : 'invoice';
  const sheet = SHEET[size ?? DEFAULT_SIZE[kind]] ?? SHEET.A4;
  const id = React.useId().replace(/:/g, '');
  const small = ['receipt', 'label', 'badge', 'ticket'].includes(kind);
  // printing shows this sheet alone, at its own size
  const css = `@media print {
  @page { size: ${sheet.css}; margin: 0; }
  body * { visibility: hidden !important; }
  [data-doc="${id}"], [data-doc="${id}"] * { visibility: visible !important; }
  [data-doc="${id}"] { position: absolute !important; inset: 0 auto auto 0 !important; margin: 0 !important; box-shadow: none !important; border: 0 !important; border-radius: 0 !important; }
  [data-doc="${id}"] [data-part="print"] { display: none !important; }
  [data-doc="${id}"] tr, [data-doc="${id}"] li, [data-doc="${id}"] [data-keep] { break-inside: avoid; }
}`;
  const brand = SPEC.brand.name;
  return (
    // never wider than its column on screen (the sheet narrows; printing gives it its real size)
    <div {...part('document', 'root', parts, cn('grid w-full min-w-0 grid-cols-1 content-start justify-items-center gap-3 print:block', className))} data-studio={studio}>
      <style>{css}</style>
      {printButton && (
        <button type="button" data-part="print" onClick={() => window.print()} className="inline-flex h-9 items-center gap-2 justify-self-end rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring print:hidden">
          <Printer className="h-4 w-4" aria-hidden /> {t('el.document.print')}
        </button>
      )}
      <article
        data-doc={id}
        aria-label={t('el.document.label', { title: title ?? brand })}
        style={{ width: sheet.w, aspectRatio: sheet.ratio, maxWidth: '100%', minWidth: 0 }}
        {...part(
          'document',
          'sheet',
          parts,
          cn(
            'relative overflow-hidden bg-white text-[#111827] shadow-[0_1px_3px_rgba(0,0,0,0.08),0_10px_30px_-12px_rgba(0,0,0,0.25)] [color-scheme:light]',
            small ? 'rounded-md p-[5mm] text-[11px]' : 'rounded-sm p-[16mm] text-[13px] leading-relaxed',
            kind === 'certificate' && 'border-[10px] border-double border-[color:var(--primary)] p-[18mm] text-center',
            kind === 'ticket' && 'border-l-[8mm] border-dashed border-l-[color:var(--primary)]',
          ),
        )}
      >
        {!small && kind !== 'certificate' && (
          <header {...part('document', 'letterhead', parts, cn('mb-[10mm] flex items-start justify-between gap-6 border-b pb-[6mm]', kind === 'invoice' ? 'border-[color:var(--primary)]' : 'border-[#e5e7eb]'))}>
            <span className="ds-display text-[20px] font-semibold tracking-tight">{brand}</span>
            {title && <span className={cn('text-right font-semibold uppercase tracking-[0.18em]', kind === 'invoice' ? 'text-[color:var(--primary)]' : 'text-[#6b7280]', 'text-[12px]')}>{title}</span>}
          </header>
        )}
        {kind === 'certificate' && (
          <header {...part('document', 'letterhead', parts, 'mb-[8mm] grid gap-2')}>
            <span className="text-[12px] font-semibold uppercase tracking-[0.3em] text-[color:var(--primary)]">{brand}</span>
            {title && <span className="ds-display text-[30px] font-semibold">{title}</span>}
          </header>
        )}
        {small && title && <p className="mb-[2mm] text-center text-[12px] font-semibold uppercase tracking-[0.12em]">{title}</p>}
        <div {...part('document', 'body', parts, cn('grid gap-[5mm]', small && 'gap-[2mm]'))}>{children}</div>
        {kind === 'receipt' && <p className="mt-[4mm] border-t border-dashed border-[#9ca3af] pt-[2mm] text-center text-[10px] text-[#6b7280]">{brand}</p>}
      </article>
    </div>
  );
}
