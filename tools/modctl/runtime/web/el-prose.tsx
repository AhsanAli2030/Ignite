'use client';

/**
 * Kit element `prose`: long text in the app's type. A record's rich text or markdown field is HTML the API cleaned
 * when it was written (markdown's is kept beside it, `<field>Html`); text written out (`value`) is never read as HTML:
 * blank lines make paragraphs. `toc` lists the headings as links (each heading gets an id); `clamp` shows that many
 * lines and a Read more button. Variants: `article` (generous, the reading measure), `compact`, `card` (on a surface).
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { PROSE } from './kind-values';
import type { KindInfo } from './controls';
import { t } from './text';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

/** Give each h2/h3 an id (for the contents), and list them. */
function withAnchors(html: string): { html: string; heads: { id: string; text: string; level: number }[] } {
  const heads: { id: string; text: string; level: number }[] = [];
  const used = new Set<string>();
  const out = html.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/g, (_m, lvl: string, attrs: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, '').trim();
    let id = slug(text) || 'section';
    for (let n = 2; used.has(id); n++) id = `${slug(text)}-${n}`;
    used.add(id);
    heads.push({ id, text, level: Number(lvl) });
    return `<h${lvl}${attrs.replace(/\sid="[^"]*"/, '')} id="${id}">${inner}</h${lvl}>`;
  });
  return { html: out, heads };
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function ElProse({ record, info, value, toc, clamp, variant = 'article', studio, parts, className }: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; value?: string; toc?: boolean; clamp?: number }) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  // a record's field: its clean HTML (markdown's beside it); plain text fields and written-out text: paragraphs
  let html = '';
  if (info && record) {
    const raw = record[info.kind === 'markdown' ? `${info.name}Html` : info.name];
    if (info.kind === 'richtext' || info.kind === 'markdown') html = typeof raw === 'string' ? raw : '';
    else if (raw) html = String(raw).split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`).join('');
  } else if (typeof value === 'string' && value) {
    html = value.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`).join('');
  }
  const { html: body, heads } = React.useMemo(() => withAnchors(html), [html]);
  if (!body) return null;
  const clamped = !!clamp && !open;
  return (
    <article
      data-variant={variant}
      {...part(
        'prose',
        'root',
        parts,
        cn(variant === 'card' && 'rounded-xl border border-border bg-card p-5 sm:p-6', variant === 'article' && 'max-w-[68ch]', toc && heads.length > 1 && 'lg:grid lg:max-w-none lg:grid-cols-[12rem_minmax(0,68ch)] lg:gap-10', className),
      )} data-studio={studio}
    >
      {toc && heads.length > 1 ? (
        <nav aria-label={t('el.prose.toc')} {...part('prose', 'toc', parts, 'mb-6 text-sm lg:sticky lg:top-24 lg:mb-0 lg:self-start')}>
          <p className="mb-2 font-medium text-foreground">{t('el.prose.toc')}</p>
          <ul className="grid gap-1.5 border-s border-border">
            {heads.map((h) => (
              <li key={h.id} className={cn(h.level === 3 && 'ps-3')}>
                <a href={`#${h.id}`} className="-ms-px block border-s border-transparent ps-3 text-muted-foreground transition hover:border-foreground hover:text-foreground">
                  {h.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <div>
        <div
          id={`${id}-body`}
          {...part('prose', 'body', parts, cn(PROSE, variant === 'article' && 'text-base leading-7 [&_h2]:text-xl [&_h3]:text-lg', variant === 'compact' && 'text-sm', clamped && 'overflow-hidden'))}
          style={clamped ? { display: '-webkit-box', WebkitLineClamp: clamp, WebkitBoxOrient: 'vertical' } : undefined}
          dangerouslySetInnerHTML={{ __html: body }}
        />
        {clamp ? (
          <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((x) => !x)} {...part('prose', 'more', parts, 'mt-2 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            {open ? t('el.prose.less') : t('el.prose.more')}
          </button>
        ) : null}
      </div>
    </article>
  );
}
