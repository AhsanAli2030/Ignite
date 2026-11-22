'use client';

/**
 * Kit element `emojiPicker`: picks an emoji into a form's text input (at the caret, or in place of what is there with
 * `mode: "replace"`, for a field that holds one emoji: a mood, a reaction, an icon), or simply shows the one chosen.
 * The full picker is the `emoji` engine: search first, then the grid by category; the arrow keys move through it,
 * Enter picks, Escape closes. Recently picked emoji are remembered on the device.
 *
 * Variants (structure): `popover` (a button that opens the picker under it), `inline` (the picker always open, in a
 * panel), `bar` (a toolbar of quick emoji with a "more" button that opens the full picker).
 *
 * `QuickBar` and `EmojiMore` are shared with `reactions`.
 */
import * as React from 'react';
import { Plus, Smile } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Engine } from './engine';
import { part, type ElBase, type ElForm } from './el-kit';
import { t } from './text';

const EL = 'emojiPicker';
const RECENT = 'cc.emoji.recent';
export const QUICK = ['👍', '❤️', '😂', '🎉', '😮', '🙏'];

export function rememberEmoji(e: string) {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    const next = [e, ...(Array.isArray(list) ? list.filter((x: unknown) => typeof x === 'string' && x !== e) : [])].slice(0, 16);
    localStorage.setItem(RECENT, JSON.stringify(next));
  } catch {
    /* storage blocked: nothing to remember */
  }
}
export function recentEmoji(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(list) ? list.filter((x: unknown): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** The full picker (the engine), with a quiet placeholder while it loads. */
export function EmojiMore({ onPick, height = '22rem', columns, autoFocus = true, el = EL, parts }: { onPick: (emoji: string, label: string) => void; height?: string; columns?: number; autoFocus?: boolean; el?: string; parts?: Record<string, string> }) {
  return (
    <Engine
      name="emoji"
      props={{ onPick, height, columns, autoFocus, el, parts }}
      fallback={
        <div className="grid gap-2 p-2" style={{ height }}>
          <div className="h-9 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          <div className="flex-1 animate-pulse rounded-lg bg-muted/60 motion-reduce:animate-none" />
        </div>
      }
    />
  );
}

/**
 * A row of emoji buttons as one toolbar: one tab stop, ← → Home End move along it. `pressed` marks the ones that are
 * on (a reaction of mine); `more` adds a last button.
 */
export function QuickBar({ emoji, onPick, pressed, label, more, el = EL, parts, className, size = 'md', describe }: { emoji: string[]; onPick: (e: string) => void; pressed?: (e: string) => boolean; label: string; more?: React.ReactNode; el?: string; parts?: Record<string, string>; className?: string; size?: 'sm' | 'md'; describe?: (e: string) => string }) {
  const bar = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState(0);
  const onKey = (e: React.KeyboardEvent) => {
    const btns = Array.from(bar.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const next = e.key === 'ArrowRight' ? (i + 1) % btns.length : e.key === 'ArrowLeft' ? (i - 1 + btns.length) % btns.length : e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    btns.forEach((b, j) => (b.tabIndex = j === next ? 0 : -1));
    btns[next].focus();
    setAt(next);
  };
  return (
    <div ref={bar} role="toolbar" aria-label={label} onKeyDown={onKey} {...part(el, 'quick', parts, cn('flex items-center gap-0.5', className))}>
      {emoji.map((e, i) => {
        const on = pressed?.(e);
        return (
          <button
            key={e}
            type="button"
            tabIndex={i === at ? 0 : -1}
            aria-pressed={pressed ? !!on : undefined}
            aria-label={describe?.(e)}
            onClick={() => onPick(e)}
            {...part(el, 'emoji', parts, cn('inline-flex items-center justify-center rounded-full transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:scale-110 motion-safe:active:scale-95', size === 'md' ? 'size-10 text-xl' : 'size-8 text-lg', on && 'bg-primary/10 ring-1 ring-primary/40'), on ? 'on' : undefined)}
          >
            {e}
          </button>
        );
      })}
      {more}
    </div>
  );
}

export function ElEmojiPicker({ form, input, label, quick, mode = 'insert', variant = 'popover', studio, parts, className }: ElBase & ElForm & { input?: string; label?: string; quick?: string[]; mode?: 'insert' | 'replace' }) {
  const id = React.useId();
  const [open, setOpen] = React.useState(false);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState('');
  const back = React.useRef<HTMLElement | null>(null);
  const intoForm = !!(form && input);
  const quickList = quick?.length ? quick : QUICK;
  const heading = label ?? t('el.emojiPicker.label');
  const shown = intoForm && mode === 'replace' ? String(form!.values[input!] ?? '') || null : chosen;

  const pick = (emoji: string, name?: string) => {
    rememberEmoji(emoji);
    setSaid(t('el.emojiPicker.picked', { emoji: name ?? emoji }));
    setOpen(false);
    if (!intoForm) return setChosen(emoji);
    if (mode === 'replace') return form!.set(input!, emoji);
    const cur = String(form!.values[input!] ?? '');
    const el = document.getElementById(form!.id(input!)) as HTMLInputElement | HTMLTextAreaElement | null;
    let s = cur.length;
    let e = cur.length;
    if (el && typeof el.selectionStart === 'number' && el.value === cur) {
      s = el.selectionStart;
      e = el.selectionEnd ?? s;
    }
    form!.set(input!, cur.slice(0, s) + emoji + cur.slice(e));
    back.current = el;
    // the caret goes back after the emoji, in the text it went into
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const caret = s + emoji.length;
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        /* inputs without a selection (type=email …) */
      }
    });
  };
  const live = (
    <span role="status" aria-live="polite" className="sr-only">
      {said}
    </span>
  );
  const content = (
    <PopoverContent
      align="start"
      className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      onCloseAutoFocus={(e) => {
        if (back.current) {
          e.preventDefault();
          back.current = null;
        }
      }}
    >
      <EmojiMore onPick={pick} parts={parts} />
    </PopoverContent>
  );

  if (variant === 'inline')
    return (
      <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className))} data-studio={studio}>
        <div className="flex items-center justify-between gap-2">
          <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
            {heading}
          </span>
          {shown ? (
            <span {...part(EL, 'chosen', parts, 'inline-flex items-center gap-1.5 text-sm text-muted-foreground')}>
              {t('el.emojiPicker.chosen')}
              <span className="text-xl">{shown}</span>
            </span>
          ) : null}
        </div>
        <div {...part(EL, 'panel', parts, 'w-full max-w-md overflow-hidden rounded-lg border border-border bg-popover')}>
          <EmojiMore onPick={pick} height="20rem" autoFocus={false} parts={parts} />
        </div>
        {live}
      </div>
    );

  if (variant === 'bar')
    return (
      <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className))} data-studio={studio}>
        <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
          {heading}
        </span>
        <Popover open={open} onOpenChange={setOpen}>
          <div {...part(EL, 'bar', parts, 'inline-flex w-fit items-center gap-1 rounded-full border border-border bg-card p-1 shadow-xs')}>
            <QuickBar
              emoji={quickList.slice(0, 6)}
              onPick={(e) => pick(e)}
              pressed={mode === 'replace' || !intoForm ? (e) => e === shown : undefined}
              label={t('el.emojiPicker.quick')}
              parts={parts}
              more={
                <PopoverTrigger asChild>
                  <button type="button" tabIndex={-1} aria-haspopup="dialog" aria-expanded={open} {...part(EL, 'more', parts, 'inline-flex size-10 items-center justify-center rounded-full border-s border-border text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
                    <Plus aria-hidden className="size-4" />
                    <span className="sr-only">{t('el.emojiPicker.more')}</span>
                  </button>
                </PopoverTrigger>
              }
            />
          </div>
          {content}
        </Popover>
        {live}
      </div>
    );

  return (
    <div data-variant={variant} {...part(EL, 'root', parts, cn('inline-grid gap-1.5', className))} data-studio={studio}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-haspopup="dialog" aria-expanded={open} {...part(EL, 'trigger', parts, 'inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground shadow-xs transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            {shown ? <span className="text-lg leading-none">{shown}</span> : <Smile aria-hidden className="size-4 text-muted-foreground" />}
            <span>{heading}</span>
          </button>
        </PopoverTrigger>
        {content}
      </Popover>
      {live}
    </div>
  );
}
