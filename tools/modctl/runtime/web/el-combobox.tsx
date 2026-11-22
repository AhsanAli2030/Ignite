'use client';

/**
 * Kit element `combobox`: a text input with suggestions — fixed options, or the distinct values of a field in the
 * data — with highlighted matches, recent choices on this device, and full keyboard support (APG combobox).
 */
import * as React from 'react';
import { ChevronDownIcon, ClockIcon, SearchIcon, XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase, type ElForm, type IconComp } from './el-kit';
import { t } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface Option {
  value: string;
  label: string;
  hint?: string;
  icon?: IconComp;
}

const RECENT_KEY = 'el-combobox-recent';

function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}
function pushRecent(v: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([v, ...readRecent().filter((x) => x !== v)].slice(0, 5)));
  } catch {
    /* private mode: no memory, no harm */
  }
}

/** The text with the typed part in bold. */
function Mark({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-semibold text-foreground">{text.slice(i, i + q.length)}</strong>
      {text.slice(i + q.length)}
    </>
  );
}

/** Suggestions from fixed options or a data source's distinct field values (shared with the search bar). */
export function useSuggestions(o: { options?: Option[]; source?: ViewQuery; field?: string; hint?: string; icon?: IconComp }): Option[] {
  const list = useViewList(o.source ? { ...o.source, limit: o.source.limit ?? 100 } : null);
  return React.useMemo(() => {
    if (o.options) return o.options;
    const seen = new Map<string, Option>();
    for (const r of list.rows as ViewRow[]) {
      const v = r[o.field ?? ''];
      if (typeof v !== 'string' || !v || seen.has(v)) continue;
      seen.set(v, { value: v, label: v, hint: o.hint ? String(r[o.hint] ?? '') : undefined, icon: o.icon });
    }
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [o.options, o.field, o.hint, o.icon, list.rows]);
}

/** The input + listbox, controlled (used by the element and by the search bar's "where"). */
export function ComboField({
  value,
  onChange,
  options,
  placeholder,
  recent,
  studio,
  parts,
  autoFocus,
  onPick,
  className,
  inputClassName,
  label,
  look = 'input',
}: {
  value: string;
  onChange(v: string): void;
  options: Option[];
  placeholder?: string;
  recent?: boolean;
  studio?: string;
  parts?: Record<string, string>;
  autoFocus?: boolean;
  onPick?(v: string): void;
  className?: string;
  inputClassName?: string;
  label?: string;
  /** input: a field with a list that drops down; pill: a pill that opens a panel with the field; inline: the list always shown */
  look?: 'input' | 'pill' | 'inline';
}) {
  const uid = React.useId();
  const [openState, setOpen] = React.useState(false);
  const [panel, setPanel] = React.useState(false);
  const pillRef = React.useRef<HTMLButtonElement>(null);
  const open = look === 'inline' || openState;
  const [active, setActive] = React.useState(0);
  // this device's recent choices, read when the field is focused (never during server rendering)
  const [mem, setMem] = React.useState<string[]>([]);
  const q = value.trim();
  const matches = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()) || o.hint?.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  const shown: (Option & { recent?: boolean })[] = q ? matches : [...mem.map((m) => ({ value: m, label: m, recent: true })), ...options.slice(0, Math.max(0, 6 - mem.length))];
  const pick = (o: Option) => {
    onChange(o.value);
    if (recent) pushRecent(o.value);
    setOpen(false);
    if (look === 'pill') {
      setPanel(false);
      requestAnimationFrame(() => pillRef.current?.focus());
    }
    onPick?.(o.value);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && open && shown[active]) {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === 'Escape') {
      // an open list takes this Esc; a panel around it (the search bar's) waits for the next one
      if (open && shown.length) e.preventDefault();
      setOpen(false);
      if (look === 'pill') {
        setPanel(false);
        requestAnimationFrame(() => pillRef.current?.focus());
      }
    }
  };
  const field = (
    <>
      <div className="relative">
        <SearchIcon aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-label={label ?? placeholder ?? t('el.combobox.label')}
          aria-expanded={open && shown.length > 0}
          aria-controls={`${uid}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${uid}-o${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => {
            if (recent) setMem(readRecent());
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKey}
          {...part(
            'combobox',
            'input',
            parts,
            cn('h-11 w-full rounded-full ds-shape border border-border bg-card ps-10 pe-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-border-strong focus-visible:ring-2 focus-visible:ring-ring', inputClassName),
          )}
        />
        {value ? (
          <button
            type="button"
            aria-label={t('el.combobox.clear')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange('')}
            {...part('combobox', 'clear', parts, 'absolute end-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            <XIcon aria-hidden className="size-3.5" />
          </button>
        ) : null}
      </div>
      {open && (shown.length > 0 || q) ? (
        <ul
          id={`${uid}-list`}
          role="listbox"
          {...part('combobox', 'list', parts, look === 'input' ? 'absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-border bg-popover p-2 shadow-lg' : cn('mt-2 max-h-80 overflow-y-auto', look === 'inline' ? 'rounded-2xl border border-border bg-card p-1.5' : 'p-0.5'))}
        >
          {shown.length === 0 ? (
            <li role="presentation" {...part('combobox', 'empty', parts, 'px-3 py-4 text-sm text-muted-foreground')}>
              {t('el.combobox.empty', { q })}
            </li>
          ) : (
            shown.map((o, i) => {
              const Icon = o.recent ? ClockIcon : o.icon;
              return (
                <li
                  key={`${o.recent ? 'r' : 'o'}-${o.value}`}
                  id={`${uid}-o${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                  {...part('combobox', 'option', parts, cn('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground', i === active && 'bg-muted text-foreground'))}
                >
                  {Icon ? (
                    <span {...part('combobox', 'icon', parts, 'inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground')}>
                      <Icon aria-hidden className="size-4" />
                    </span>
                  ) : null}
                  <span className="min-w-0">
                    <span className="block truncate text-foreground">
                      <Mark text={o.label} q={q} />
                    </span>
                    {o.hint ? <span {...part('combobox', 'hint', parts, 'block truncate text-xs')}>{o.hint}</span> : null}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </>
  );
  if (look === 'pill') {
    return (
      <div {...part('combobox', 'root', parts, cn('relative inline-block', className))} data-variant={look} data-studio={studio}>
        <button
          ref={pillRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={panel}
          onClick={() => setPanel((x) => !x)}
          {...part('combobox', 'trigger', parts, cn('inline-flex h-10 max-w-full items-center gap-2 rounded-full ds-shape border px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', value ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-card text-foreground hover:border-border-strong'))}
        >
          <SearchIcon aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{value || label || placeholder || t('el.combobox.label')}</span>
          <ChevronDownIcon aria-hidden className={cn('size-4 shrink-0 transition-transform', panel && 'rotate-180')} />
        </button>
        {panel ? (
          <div {...part('combobox', 'panel', parts, 'absolute start-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-border bg-popover p-3 shadow-lg')}>{field}</div>
        ) : null}
      </div>
    );
  }
  return (
    <div {...part('combobox', 'root', parts, cn('relative', className))} data-variant={look} data-studio={studio}>
      {field}
    </div>
  );
}

export function ElCombobox({
  form,
  name,
  options,
  source,
  field,
  hint,
  icon,
  placeholder,
  recent,
  variant,
  studio,
  parts,
  className,
}: ElBase & ElForm & { name: string; options?: Option[]; source?: ViewQuery; field?: string; hint?: string; icon?: IconComp; placeholder?: string; recent?: boolean }) {
  const suggestions = useSuggestions({ options, source, field, hint, icon });
  return (
    <ComboField
      value={String(form?.values[name] ?? '')}
      onChange={(v) => form?.set(name, v)}
      options={suggestions}
      placeholder={placeholder}
      recent={recent}
      studio={studio}
      parts={parts}
      className={className}
      look={variant === 'pill' || variant === 'inline' ? variant : 'input'}
      autoFocus={variant === 'pill'}
    />
  );
}
