'use client';

/**
 * Kit element `colorPicker`: choose a colour for a record's color field (kept as #rrggbb, saved in place) or for a
 * form's input. Swatches by default are the app's own theme colours (read from its tokens, so they suit the look),
 * or the `presets` given; a full picker (the `colour` engine: a saturation area and a hue strip, both keyboard
 * sliders) for anything else, with hex and RGB typed in, and the colours used last. A contrast hint says whether white
 * or black text reads on the colour, and how well.
 *
 * Variants (structure): `swatches` (a grid of swatches, a radio group, with a Custom cell opening the picker),
 * `popover` (one swatch button showing the colour and its hex; the picker opens under it), `inline` (the picker
 * always open beside a column of preview, hex, RGB and recent colours). `ColourPickerInput` is the popover as a form
 * control for color fields.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api, errorMessage } from './api';
import type { KindControlProps, KindInfo } from './controls';
import { Engine } from './engine';
import { part, type ElBase, type ElForm } from './el-kit';
import { t } from './text';

const EL = 'colorPicker';
const RECENT = 'cc.colour.recent';
const THEME = ['primary', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'info', 'success', 'warning', 'danger', 'muted-foreground', 'foreground'];

// ── colour arithmetic ───────────────────────────────────────────────────────────────────────────────

/** "#abc", "abc", "#AABBCC" → "#aabbcc"; anything else → null. */
export function normalHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) s = s.replace(/(.)/g, '$1$1');
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}
const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const hexOf = (rgb: number[]) => `#${rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Which of white or black text reads better on this colour, and the contrast ratio it reaches. */
export function readable(hex: string): { text: 'white' | 'black'; ratio: number } {
  const l = luminance(hex);
  const white = 1.05 / (l + 0.05);
  const black = (l + 0.05) / 0.05;
  return white >= black ? { text: 'white', ratio: white } : { text: 'black', ratio: black };
}

/** A CSS colour (a theme variable, oklch …) as #rrggbb, read back from a 1×1 canvas. */
function cssToHex(css: string): string | null {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = 'transparent';
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a ? hexOf([r, g, b]) : null;
}

/** The theme's own colours as swatches (once the page is in the browser). */
function useThemeSwatches(given?: string[]): string[] {
  const fixed = React.useMemo(() => (given?.length ? given.map(normalHex).filter((x): x is string => !!x) : null), [given]);
  const [theme, setTheme] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (fixed) return;
    const probe = document.createElement('span');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const out: string[] = [];
    for (const name of THEME) {
      probe.style.color = `var(--${name}, var(--color-${name}))`;
      const hex = cssToHex(getComputedStyle(probe).color);
      if (hex && !out.includes(hex)) out.push(hex);
    }
    probe.remove();
    setTheme(out);
  }, [fixed]);
  return fixed ?? theme;
}

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(v) ? v.map(normalHex).filter((x): x is string => !!x).slice(0, 8) : [];
  } catch {
    return [];
  }
}
function remember(hex: string) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([hex, ...readRecent().filter((x) => x !== hex)].slice(0, 8)));
  } catch {
    /* storage blocked: recent colours are a convenience */
  }
}

// ── pieces ──────────────────────────────────────────────────────────────────────────────────────────

function Chip({ hex, className }: { hex: string | null; className?: string }) {
  return <span aria-hidden className={cn('inline-block shrink-0 rounded-md border border-border', !hex && 'bg-[repeating-linear-gradient(45deg,var(--color-muted)_0_4px,var(--color-background)_4px_8px)]', className)} style={hex ? { background: hex } : undefined} data-colour="content" />;
}

function Contrast({ hex, parts }: { hex: string | null; parts?: Record<string, string> }) {
  if (!hex) return null;
  const r = readable(hex);
  const ratio = r.ratio.toFixed(1);
  const grade = r.ratio >= 7 ? t('el.colorPicker.gradeAAA') : r.ratio >= 4.5 ? t('el.colorPicker.gradeAA') : t('el.colorPicker.gradeLarge');
  return (
    <div {...part(EL, 'contrast', parts, 'flex items-center gap-2')}>
      <span aria-hidden className="inline-flex h-8 min-w-10 items-center justify-center rounded-md px-2 text-sm font-semibold ring-1 ring-border" style={{ background: hex, color: r.text }} data-colour="content">
        {t('el.colorPicker.sample')}
      </span>
      <span className="text-xs text-muted-foreground">
        {r.text === 'white' ? t('el.colorPicker.whiteReads', { ratio }) : t('el.colorPicker.blackReads', { ratio })} · {grade}
      </span>
    </div>
  );
}

function HexField({ id, value, onCommit, disabled, parts, describedBy, invalid }: { id: string; value: string | null; onCommit: (hex: string) => void; disabled?: boolean; parts?: Record<string, string>; describedBy?: string; invalid?: boolean }) {
  const [text, setText] = React.useState(value ?? '');
  const [bad, setBad] = React.useState(false);
  React.useEffect(() => {
    setText(value ?? '');
    setBad(false);
  }, [value]);
  const commit = () => {
    if (!text.trim()) return;
    const hex = normalHex(text);
    if (!hex) return setBad(true);
    setBad(false);
    if (hex !== value) onCommit(hex);
    setText(hex);
  };
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {t('el.colorPicker.hex')}
      </label>
      <input
        id={id}
        value={text}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        aria-invalid={bad || invalid || undefined}
        aria-describedby={cn(bad && `${id}-bad`, describedBy) || undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        {...part(EL, 'hex', parts, 'h-9 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-sm uppercase text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 aria-[invalid=true]:border-danger disabled:opacity-60')}
      />
      {bad ? (
        <span id={`${id}-bad`} role="alert" className="text-xs text-danger">
          {t('el.colorPicker.badHex')}
        </span>
      ) : null}
    </div>
  );
}

function RgbFields({ id, value, onCommit, disabled, parts }: { id: string; value: string | null; onCommit: (hex: string) => void; disabled?: boolean; parts?: Record<string, string> }) {
  const rgb = value ? rgbOf(value) : [0, 0, 0];
  return (
    <fieldset {...part(EL, 'rgb', parts, 'grid grid-cols-3 gap-2')}>
      <legend className="sr-only">{t('el.colorPicker.rgb')}</legend>
      {(['r', 'g', 'b'] as const).map((c, i) => (
        <div key={c} className="grid gap-1">
          <label htmlFor={`${id}-${c}`} className="text-xs font-medium text-muted-foreground">
            {t(`el.colorPicker.${c}` as 'el.colorPicker.r')}
          </label>
          <input
            id={`${id}-${c}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={255}
            disabled={disabled}
            value={rgb[i]}
            onChange={(e) => {
              const next = [...rgb];
              next[i] = Number(e.target.value) || 0;
              onCommit(hexOf(next));
            }}
            className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm tabular-nums text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
          />
        </div>
      ))}
    </fieldset>
  );
}

/** A row or grid of swatches as one radio group: arrow keys move, Space or Enter (or the move itself) picks. */
function Swatches({ colours, value, onPick, label, disabled, parts, size = 'md', extra }: { colours: string[]; value: string | null; onPick: (hex: string) => void; label: string; disabled?: boolean; parts?: Record<string, string>; size?: 'sm' | 'md'; extra?: React.ReactNode }) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const at = colours.indexOf(value ?? '');
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = colours.length;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onPick(colours[next]);
  };
  return (
    <div role="radiogroup" aria-label={label} {...part(EL, 'swatches', parts, cn('grid gap-2', size === 'md' ? 'grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(1.75rem,1fr))] gap-1.5'))}>
      {colours.map((hex, i) => {
        const on = hex === value;
        return (
          <button
            key={hex}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={hex.toUpperCase()}
            tabIndex={on || (at < 0 && i === 0) ? 0 : -1}
            disabled={disabled}
            onClick={() => onPick(hex)}
            onKeyDown={(e) => onKey(e, i)}
            {...part(EL, 'swatch', parts, cn('relative inline-flex aspect-square items-center justify-center rounded-lg border border-border transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:hover:scale-100 disabled:opacity-50', on && 'ring-2 ring-foreground ring-offset-2 ring-offset-background'), on ? 'on' : undefined)}
            style={{ background: hex }}
            data-colour="content"
          >
            {on ? <Check aria-hidden className={size === 'md' ? 'size-4' : 'size-3'} style={{ color: readable(hex).text }} /> : null}
          </button>
        );
      })}
      {extra}
    </div>
  );
}

/** The engine's picker, with a native colour input standing in while it loads. */
function Picker({ value, onChange, onEnd, height, parts }: { value: string | null; onChange: (hex: string) => void; onEnd: (hex: string) => void; height?: string; parts?: Record<string, string> }) {
  return (
    <Engine
      name="colour"
      props={{ value: value ?? '#808080', onChange, onChangeEnd: onEnd, height, parts }}
      fallback={<input type="color" aria-label={t('el.colorPicker.pick')} value={value ?? '#808080'} onChange={(e) => onEnd(e.target.value)} className="h-44 w-full cursor-pointer rounded-lg border border-input bg-background p-1" />}
    />
  );
}

function Recent({ value, onPick, parts }: { value: string | null; onPick: (hex: string) => void; parts?: Record<string, string> }) {
  const [list, setList] = React.useState<string[]>([]);
  React.useEffect(() => setList(readRecent()), [value]);
  if (!list.length) return null;
  return (
    <div {...part(EL, 'recent', parts, 'grid gap-1.5')}>
      <span className="text-xs font-medium text-muted-foreground">{t('el.colorPicker.recent')}</span>
      <Swatches colours={list} value={value} onPick={onPick} label={t('el.colorPicker.recent')} size="sm" parts={parts} />
    </div>
  );
}

// ── the chooser every variant (and the form control) is made of ───────────────────────────────────

interface ChooserProps {
  value: string | null;
  /** `final`: worth keeping now (a click, a typed hex, the end of a drag); else a drag in progress */
  onPick: (hex: string | null, final: boolean) => void;
  label: string;
  hint?: string;
  variant: 'swatches' | 'popover' | 'inline';
  presets?: string[];
  readOnly?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  status?: React.ReactNode;
  studio?: string;
  parts?: Record<string, string>;
  className?: string;
  controlId?: string;
  describedBy?: string;
  invalid?: boolean;
  /** a form's control: the form draws the label (`<id>-label`) */
  bare?: boolean;
}

function Chooser({ value, onPick, label, hint, variant, presets, readOnly, disabled, clearable, status, studio, parts, className, controlId, describedBy, invalid, bare }: ChooserProps) {
  const id = React.useId();
  const colours = useThemeSwatches(presets);
  const [open, setOpen] = React.useState(false);
  const hex = normalHex(value);
  const pick = (h: string, final = true) => {
    onPick(h, final);
    if (final) remember(h);
  };
  const hintId = hint ? `${id}-hint` : undefined;
  const described = cn(hintId, describedBy) || undefined;
  const labelledBy = bare && controlId ? `${controlId}-label` : `${id}-label`;
  const heading = bare ? null : (
    <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
      {label}
    </span>
  );
  const foot = (
    <>
      {hint ? (
        <p id={hintId} {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>
          {hint}
        </p>
      ) : null}
      {status}
    </>
  );
  if (readOnly)
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className), 'readonly')} data-studio={studio}>
        {heading}
        <span className="inline-flex items-center gap-2 text-sm text-foreground">
          <Chip hex={hex} className="size-6" />
          <span className="font-mono uppercase">{hex ?? t('el.colorPicker.none')}</span>
        </span>
      </div>
    );
  const full = (h: string) => (
    <div className="grid gap-3">
      <Picker value={hex} onChange={(x) => pick(x, false)} onEnd={(x) => pick(x)} height={h} parts={parts} />
      <HexField id={`${id}-hex`} value={hex} onCommit={(x) => pick(x)} disabled={disabled} parts={parts} />
      <Contrast hex={hex} parts={parts} />
    </div>
  );
  const clearBtn =
    clearable && hex ? (
      <button type="button" onClick={() => onPick(null, true)} disabled={disabled} className="inline-flex h-8 items-center gap-1.5 justify-self-start rounded-lg px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <X aria-hidden className="size-3.5" />
        {t('el.colorPicker.clear')}
      </button>
    ) : null;

  if (variant === 'swatches') {
    const custom = !!hex && !colours.includes(hex);
    return (
      <div role="group" id={controlId} aria-labelledby={labelledBy} aria-describedby={described} data-variant={variant} {...part(EL, 'root', parts, cn('grid max-w-md gap-2', className), hex ? 'chosen' : 'empty')} data-studio={studio}>
        {heading}
        <Swatches
          colours={colours}
          value={hex}
          onPick={(x) => pick(x)}
          label={label}
          disabled={disabled}
          parts={parts}
          extra={
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <button type="button" disabled={disabled} aria-label={custom ? t('el.colorPicker.customIs', { hex: hex!.toUpperCase() }) : t('el.colorPicker.custom')} {...part(EL, 'custom', parts, cn('inline-flex aspect-square items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground transition hover:border-foreground/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', custom && 'border-solid ring-2 ring-foreground ring-offset-2 ring-offset-background'), custom ? 'on' : undefined)} style={custom ? { background: hex! } : undefined} data-colour="content">
                  {custom ? <Check aria-hidden className="size-4" style={{ color: readable(hex!).text }} /> : <Plus aria-hidden className="size-4" />}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-3">
                {full('10rem')}
              </PopoverContent>
            </Popover>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {hex ? <Contrast hex={hex} parts={parts} /> : <span className="text-xs text-muted-foreground">{t('el.colorPicker.none')}</span>}
          {clearBtn}
        </div>
        {foot}
      </div>
    );
  }
  if (variant === 'inline') {
    const r = hex ? readable(hex) : null;
    return (
      <div role="group" id={controlId} aria-labelledby={labelledBy} aria-describedby={described} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), hex ? 'chosen' : 'empty')} data-studio={studio}>
        {heading}
        <div {...part(EL, 'panel', parts, 'grid gap-4 rounded-lg border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_13rem]')}>
          <Picker value={hex} onChange={(x) => pick(x, false)} onEnd={(x) => pick(x)} height="14rem" parts={parts} />
          <div className="grid content-start gap-3">
            <div {...part(EL, 'preview', parts, 'flex h-16 items-end justify-between rounded-lg p-2 ring-1 ring-border')} style={hex ? { background: hex, color: r!.text } : undefined} data-colour="content">
              <span className="text-lg font-semibold">{t('el.colorPicker.sample')}</span>
              <span className="font-mono text-xs uppercase">{hex ?? t('el.colorPicker.none')}</span>
            </div>
            <HexField id={`${id}-hex`} value={hex} onCommit={(x) => pick(x)} disabled={disabled} parts={parts} describedBy={describedBy} invalid={invalid} />
            <RgbFields id={`${id}-rgb`} value={hex} onCommit={(x) => pick(x, false)} disabled={disabled} parts={parts} />
            <Contrast hex={hex} parts={parts} />
            <Recent value={hex} onPick={(x) => pick(x)} parts={parts} />
            {clearBtn}
          </div>
        </div>
        {foot}
      </div>
    );
  }
  // popover
  return (
    <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className), hex ? 'chosen' : 'empty')} data-studio={studio}>
      {heading}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" id={controlId} disabled={disabled} aria-labelledby={bare ? undefined : `${id}-label ${id}-value`} aria-describedby={bare ? cn(`${id}-value`, described) : described} aria-invalid={invalid || undefined} {...part(EL, 'trigger', parts, 'inline-flex h-11 w-full max-w-xs items-center gap-2.5 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground shadow-xs transition hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-danger disabled:opacity-60')}>
            <Chip hex={hex} className="size-7" />
            <span id={`${id}-value`} className="flex-1 text-start font-mono uppercase">
              {hex ?? t('el.colorPicker.choose')}
            </span>
            <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-72 gap-3 p-3">
          {full('10rem')}
          {colours.length ? <Swatches colours={colours} value={hex} onPick={(x) => pick(x)} label={t('el.colorPicker.presets')} size="sm" parts={parts} /> : null}
          {clearBtn}
        </PopoverContent>
      </Popover>
      {foot}
    </div>
  );
}

// ── the element ─────────────────────────────────────────────────────────────────────────────────────

type Status = 'idle' | 'saving' | 'saved' | 'error';

export function ElColorPicker({
  form,
  record,
  entity,
  info,
  input,
  presets,
  label,
  hint,
  readOnly,
  variant = 'swatches',
  studio,
  parts,
  className,
}: ElBase & ElForm & { record?: any; entity?: string; field?: string; info?: KindInfo; input?: string; presets?: string[]; label?: string; hint?: string; readOnly?: boolean }) {
  const qc = useQueryClient();
  const name = info?.name ?? '';
  const bound = !!(info && entity);
  const stored = bound ? normalHex(record?.[name]) : null;
  const [local, setLocal] = React.useState<string | null>(stored);
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (status !== 'saving') setLocal(stored);
  }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const v = variant === 'popover' || variant === 'inline' ? variant : 'swatches';
  // saves run one after another: two picks a second apart never race, so the last colour picked is the one kept
  const chain = React.useRef<Promise<void>>(Promise.resolve());
  if (!bound && !(form && input)) return null;
  const heading = label ?? info?.label ?? '';
  if (!bound) {
    // a form's input: the form keeps it
    return <Chooser value={normalHex(form!.values[input!])} onPick={(hex) => form!.set(input!, hex)} label={heading} hint={hint} variant={v} presets={presets} readOnly={readOnly} clearable controlId={form!.id(input!)} invalid={!!form!.errors?.[input!]} studio={studio} parts={parts} className={className} />;
  }
  const keep = (hex: string | null) => { chain.current = chain.current.then(() => keepNow(hex)); return chain.current; };
  const keepNow = async (hex: string | null) => {
    if (!record?.id) return;
    setStatus('saving');
    setError(null);
    try {
      await api.update(entity!, record.id, { [name]: hex });
      setStatus('saved');
      void qc.invalidateQueries();
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err, t('el.colorPicker.failed')));
      setLocal(stored);
    }
  };
  const onPick = (hex: string | null, final: boolean) => {
    setLocal(hex);
    if (timer.current) clearTimeout(timer.current);
    // a drag waits for its end; a click is kept at once (a moment's grace for a run of arrow keys)
    timer.current = setTimeout(() => void keep(hex), final ? 250 : 900);
  };
  const status_ = (
    <p role="status" aria-live="polite" {...part(EL, 'status', parts, cn('inline-flex min-h-4 items-center gap-1.5 text-xs', status === 'error' ? 'text-danger' : 'text-muted-foreground'), status)}>
      {status === 'saving' ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : status === 'saved' ? <Check aria-hidden className="size-3.5 text-success" /> : null}
      {status === 'saving' ? t('el.colorPicker.saving') : status === 'saved' ? t('el.colorPicker.saved') : status === 'error' ? error : ''}
    </p>
  );
  return <Chooser value={local} onPick={onPick} label={heading} hint={hint} variant={v} presets={presets} readOnly={readOnly} status={status_} clearable studio={studio} parts={parts} className={className} />;
}

/** A form's control for a color field: the swatch button and its picker. */
export function ColourPickerInput(p: KindControlProps) {
  return <Chooser bare value={normalHex(p.value)} onPick={(hex) => p.onChange(hex)} label={p.info.label} variant="popover" disabled={p.disabled} clearable={!p.info.required} controlId={p.id} describedBy={p.describedBy} invalid={p.invalid} />;
}
