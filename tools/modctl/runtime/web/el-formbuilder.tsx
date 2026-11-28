'use client';

/**
 * Kit element `formBuilder`: a form built by hand and kept in a record's `form` field (`{title?, questions:[…]}`, checked
 * by the API). Question types come from a palette (click one, or drag it into the form); each question's words, help,
 * whether it must be answered and its options are changed in place; questions are duplicated, deleted (with Undo) and put
 * in order by dragging or from the keyboard. `quiz` adds each question's right answer and points. A preview shows the
 * form as people will fill it in (`FormRendererView`). `save: "auto"` keeps it a moment after each change, `button` when
 * Save is pressed; a status line says which. Looks: `canvas` (palette, the form, and the chosen question's settings side
 * by side), `list` (one column of question cards, the chosen one open, an "Add question" menu between them), `split`
 * (the questions on the left, the live preview on the right).
 */
import * as React from 'react';
import type { KindControlProps } from './controls';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlignLeftIcon, CalendarIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, CircleDotIcon, CopyIcon, EyeIcon, GripVerticalIcon, HashIcon, ListChecksIcon, Loader2Icon, PencilIcon, PlusIcon, StarIcon, ToggleLeftIcon, Trash2Icon, TypeIcon, XIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import type { KindInfo } from './controls';
import { useDrag } from './drag';
import { part, type ElBase, type IconComp } from './el-kit';
import { asForm, CHOICE_KINDS, FormRendererView, hasAnswer, QUESTION_KINDS, RATING_MAX, type BuiltForm, type Question, type QuestionKind } from './el-formrenderer';
import { t, tn } from './text';
import type { ViewRow } from './view-hooks';

const EL = 'formBuilder';
type Look = 'canvas' | 'list' | 'split';
type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'invalid';
const DRAG_TYPE = 'application/x-cc-question-kind';

const ICONS: Record<QuestionKind, IconComp> = {
  text: TypeIcon,
  longText: AlignLeftIcon,
  choice: CircleDotIcon,
  choices: ListChecksIcon,
  number: HashIcon,
  date: CalendarIcon,
  yesNo: ToggleLeftIcon,
  rating: StarIcon,
};
const kindName = (k: QuestionKind) => t(`el.formBuilder.kind.${k}` as never);
const isChoice = (k: QuestionKind) => CHOICE_KINDS.includes(k);

const INPUT =
  'w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 aria-[invalid=true]:border-danger motion-reduce:transition-none';
const ICON_BTN =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none';

function newId(taken: Set<string>): string {
  for (;;) {
    const id = `q_${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.has(id)) return id;
  }
}

/** What the API keeps: words trimmed, empty options gone, a right answer only when it is one of the options. */
function cleaned(f: BuiltForm, quiz: boolean): BuiltForm {
  const title = f.title?.trim();
  return {
    ...(title ? { title } : {}),
    questions: f.questions.map((q) => {
      const out: Question = { id: q.id, label: q.label.trim(), kind: q.kind };
      if (isChoice(q.kind)) out.choices = [...new Set((q.choices ?? []).map((c) => c.trim()).filter(Boolean))];
      if (q.required) out.required = true;
      if (q.help?.trim()) out.help = q.help.trim();
      let answer = q.answer;
      if (q.kind === 'choice' && typeof answer === 'string' && !out.choices?.includes(answer)) answer = undefined;
      if (q.kind === 'choices' && Array.isArray(answer)) answer = answer.filter((a) => out.choices?.includes(a));
      if (answer !== undefined && hasAnswer({ ...q, answer })) out.answer = answer;
      if (q.points !== undefined && (quiz || q.points)) out.points = Math.max(0, Math.min(1000, Math.round(q.points)));
      return out;
    }),
  };
}

/** A `form` field's control in a record form: the builder, its form kept by the surrounding form. */
export function FormBuilderInput(p: KindControlProps) {
  return <ElFormBuilder v={undefined as unknown as ElBase['v']} variant="list" info={p.info} entity={p.info.entity} value={p.value} onChange={p.onChange} save="auto" readOnly={p.disabled} />;
}

export function ElFormBuilder({
  v,
  record,
  entity,
  info,
  label,
  save = 'auto',
  quiz = false,
  readOnly,
  variant = 'canvas',
  studio,
  parts,
  className,
  value,
  onChange,
}: ElBase & { record?: ViewRow | null; entity?: string; field?: string; info?: KindInfo; label?: string; save?: 'auto' | 'button'; quiz?: boolean; readOnly?: boolean; /** a form's own field (controlled): the built form goes to `onChange` instead of being saved */ value?: unknown; onChange?: (form: unknown) => void }) {
  const look: Look = variant === 'list' || variant === 'split' ? variant : 'canvas';
  const qc = useQueryClient();
  const uid = React.useId();
  const name = info?.name ?? '';
  const controlled = !!onChange;
  const stored = React.useMemo(() => asForm(controlled ? value : record?.[name]) ?? { questions: [] }, [controlled, value, record, name]);
  const storedKey = JSON.stringify(stored);
  const [draft, setDraft] = React.useState<BuiltForm>(stored);
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(stored.questions[0]?.id ?? null);
  const [previewing, setPreviewing] = React.useState(false);
  const [say, setSay] = React.useState('');
  const [dropAt, setDropAt] = React.useState<number | null>(null);
  const latest = React.useRef(draft);
  latest.current = draft;
  const savedKey = React.useRef(JSON.stringify(cleaned(stored, quiz)));
  const focusAfter = React.useRef<{ id: string; what: 'label' | 'handle' } | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);

  // a reloaded record replaces the form only while nothing is waiting to be saved
  React.useEffect(() => {
    if (status === 'idle' || status === 'saved') {
      setDraft(stored);
      savedKey.current = JSON.stringify(cleaned(stored, quiz));
    }
  }, [storedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = React.useCallback(async () => {
    // in a form: hand the form to it as it changes (the form's own Save keeps it)
    if (onChange) {
      const body = cleaned(latest.current, quiz);
      onChange(body.questions.length ? body : null);
      savedKey.current = JSON.stringify(body);
      return setStatus('saved');
    }
    if (!record?.id || !entity || !name) return;
    const body = cleaned(latest.current, quiz);
    if (body.questions.some((q) => !q.label)) {
      setStatus('invalid');
      return;
    }
    const key = JSON.stringify(body);
    if (key === savedKey.current) return setStatus('saved');
    setStatus('saving');
    setError(null);
    try {
      await api.update(entity, String(record.id), { [name]: body });
      savedKey.current = key;
      setStatus(JSON.stringify(cleaned(latest.current, quiz)) === key ? 'saved' : 'dirty');
      void qc.invalidateQueries({ queryKey: ['view', entity] });
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err));
    }
  }, [record?.id, entity, name, quiz, qc, onChange]);

  React.useEffect(() => {
    if (save !== 'auto' || status !== 'dirty') return;
    const timer = setTimeout(() => void persist(), 1000);
    return () => clearTimeout(timer);
  }, [draft, status, save, persist]);
  React.useEffect(() => {
    if (status !== 'dirty' && status !== 'saving' && status !== 'error' && status !== 'invalid') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);

  const change = (fn: (f: BuiltForm) => BuiltForm) => {
    setDraft((f) => fn(f));
    setStatus('dirty');
  };
  const patch = (id: string, p: Partial<Question>) => change((f) => ({ ...f, questions: f.questions.map((q) => (q.id === id ? { ...q, ...p } : q)) }));
  const qs = draft.questions;
  const labelOf = (q: Question | undefined) => q?.label.trim() || t('el.formBuilder.untitled');

  const add = (kind: QuestionKind, at?: number) => {
    const id = newId(new Set(qs.map((q) => q.id)));
    const q: Question = { id, label: t('el.formBuilder.untitled'), kind, ...(isChoice(kind) ? { choices: [t('el.formBuilder.option', { n: 1 }), t('el.formBuilder.option', { n: 2 })] } : {}) };
    const index = at ?? (selected ? qs.findIndex((x) => x.id === selected) + 1 : qs.length);
    change((f) => {
      const list = [...f.questions];
      list.splice(index < 0 ? list.length : index, 0, q);
      return { ...f, questions: list };
    });
    setSelected(id);
    setPreviewing(false);
    focusAfter.current = { id, what: 'label' };
    setSay(t('el.formBuilder.added', { kind: kindName(kind), position: Math.max(0, index) + 1, total: qs.length + 1 }));
  };
  const duplicate = (id: string) => {
    const i = qs.findIndex((q) => q.id === id);
    if (i < 0) return;
    const copy: Question = { ...qs[i], id: newId(new Set(qs.map((q) => q.id))), label: t('el.formBuilder.copyOf', { label: qs[i].label }), choices: qs[i].choices ? [...qs[i].choices!] : undefined };
    change((f) => {
      const list = [...f.questions];
      list.splice(i + 1, 0, copy);
      return { ...f, questions: list };
    });
    setSelected(copy.id);
    focusAfter.current = { id: copy.id, what: 'label' };
    setSay(t('el.formBuilder.duplicated', { question: labelOf(qs[i]) }));
  };
  const remove = (id: string) => {
    const i = qs.findIndex((q) => q.id === id);
    if (i < 0) return;
    const gone = qs[i];
    change((f) => ({ ...f, questions: f.questions.filter((q) => q.id !== id) }));
    const next = qs[i + 1] ?? qs[i - 1];
    setSelected(next?.id ?? null);
    if (next) focusAfter.current = { id: next.id, what: 'handle' };
    setSay(t('el.formBuilder.removed', { question: labelOf(gone) }));
    toast(t('el.formBuilder.removed', { question: labelOf(gone) }), {
      action: {
        label: t('el.formBuilder.undo'),
        onClick: () => {
          change((f) => {
            const list = f.questions.filter((q) => q.id !== gone.id);
            list.splice(Math.min(i, list.length), 0, gone);
            return { ...f, questions: list };
          });
          setSelected(gone.id);
        },
      },
    });
  };
  const moveTo = (id: string, index: number) => {
    const q = qs.find((x) => x.id === id);
    if (!q) return;
    const list = qs.filter((x) => x.id !== id);
    const at = Math.max(0, Math.min(index, list.length));
    list.splice(at, 0, q);
    change((f) => ({ ...f, questions: list }));
    focusAfter.current = { id, what: 'handle' };
    setSay(t('el.formBuilder.moved', { question: labelOf(q), position: at + 1, total: list.length }));
  };
  const nudge = (id: string, by: -1 | 1) => {
    const i = qs.findIndex((x) => x.id === id);
    if (i < 0 || i + by < 0 || i + by >= qs.length) return;
    moveTo(id, i + by);
  };

  const dnd = useDrag({
    root: rootRef,
    cols: ['q'],
    locate: (id) => {
      const index = qs.findIndex((q) => q.id === id);
      return index < 0 ? undefined : { col: 'q', index };
    },
    count: () => qs.length - 1,
    onDrop: (id, _from, to) => moveTo(id, to.index),
    announce: (what, d) => {
      const q = qs.find((x) => x.id === d.id);
      const at = (d.over ?? d.from).index;
      if (what === 'lifted') setSay(t('el.formBuilder.lifted', { question: labelOf(q), position: at + 1, total: qs.length }));
      else if (what === 'cancelled' || what === 'dropped') setSay(t('el.formBuilder.putBack', { question: labelOf(q) }));
      else setSay(t('el.formBuilder.over', { position: at + 1, total: qs.length }));
    },
    disabled: !!readOnly,
  });
  // while one is held, the others make room for it where it would land
  const order = React.useMemo(() => {
    const d = dnd.drag;
    if (!d?.over) return qs;
    const held = qs.find((q) => q.id === d.id);
    if (!held) return qs;
    const list = qs.filter((q) => q.id !== d.id);
    list.splice(Math.min(d.over.index, list.length), 0, held);
    return list;
  }, [qs, dnd.drag]);

  React.useEffect(() => {
    const f = focusAfter.current;
    if (!f) return;
    focusAfter.current = null;
    const el = rootRef.current?.querySelector<HTMLElement>(f.what === 'label' ? `[data-edit-label="${CSS.escape(f.id)}"]` : `[data-handle="${CSS.escape(f.id)}"]`);
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  });

  if (!info || !entity) return null;
  if (!controlled && record === undefined && v?.loading) {
    return (
      <div aria-busy data-variant={look} {...part(EL, 'root', parts, cn('grid gap-3 rounded-2xl border border-border bg-card p-4', className), 'loading')} data-studio={studio}>
        <span className="sr-only">{t('el.formBuilder.loading')}</span>
        {[0, 1, 2].map((i) => (
          <div key={i} aria-hidden className="h-20 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    );
  }
  const heading = label ?? info.label;

  if (readOnly) {
    return (
      <section aria-label={heading} data-variant={look} {...part(EL, 'root', parts, cn('grid gap-3', className), 'readonly')} data-studio={studio}>
        <p {...part(EL, 'status', parts, 'text-sm text-muted-foreground')}>{t('el.formBuilder.readOnly')}</p>
        <FormRendererView form={draft} disabled mode={quiz ? 'quiz' : 'form'} />
      </section>
    );
  }

  const totalPoints = quiz ? qs.reduce((n, q) => n + (q.points ?? (hasAnswer(q) ? 1 : 0)), 0) : 0;
  const statusLine = (
    <p id={`${uid}-status`} role="status" aria-live="polite" {...part(EL, 'status', parts, cn('inline-flex min-h-6 items-center gap-1.5 text-xs', status === 'error' || status === 'invalid' ? 'text-danger' : 'text-muted-foreground'), status)}>
      {status === 'saving' ? <Loader2Icon aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : status === 'saved' ? <CheckIcon aria-hidden className="size-3.5" /> : null}
      {status === 'saving'
        ? t('el.formBuilder.saving')
        : status === 'saved'
          ? t('el.formBuilder.saved')
          : status === 'error'
            ? t('el.formBuilder.failed', { why: error ?? '' })
            : status === 'invalid'
              ? t('el.formBuilder.invalid')
              : status === 'dirty' && save === 'button'
                ? t('el.formBuilder.unsaved')
                : ''}
    </p>
  );
  const previewBtn = (
    <button
      type="button"
      aria-pressed={previewing}
      onClick={() => setPreviewing((p) => !p)}
      {...part(EL, 'preview', parts, cn('inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', previewing && 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] hover:bg-[var(--sel,var(--foreground))]', look === 'split' && 'lg:hidden'), previewing ? 'on' : undefined)}
    >
      {previewing ? <PencilIcon aria-hidden className="size-4" /> : <EyeIcon aria-hidden className="size-4" />}
      {previewing ? t('el.formBuilder.edit') : t('el.formBuilder.preview')}
    </button>
  );
  const toolbar = (
    <div {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center gap-x-3 gap-y-2')}>
      <label className="min-w-0 flex-1 basis-56">
        <span className="sr-only">{t('el.formBuilder.title')}</span>
        <input
          value={draft.title ?? ''}
          onChange={(e) => change((f) => ({ ...f, title: e.target.value }))}
          placeholder={t('el.formBuilder.titlePlaceholder')}
          maxLength={200}
          {...part(EL, 'title', parts, 'w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-semibold text-foreground outline-none hover:border-border focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 ds-display')}
        />
      </label>
      <span className="text-xs tabular-nums text-muted-foreground">
        {tn('el.formBuilder.count', qs.length)}
        {quiz ? ` · ${tn('el.formBuilder.totalPoints', totalPoints)}` : ''}
      </span>
      {statusLine}
      {previewBtn}
      {save === 'button' || status === 'error' ? (
        <button
          type="button"
          onClick={() => void persist()}
          disabled={status === 'saving' || status === 'idle' || status === 'saved'}
          {...part(EL, 'save', parts, 'ds-shape inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none transition hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 motion-reduce:transition-none')}
        >
          {status === 'error' ? t('el.formBuilder.retry') : t('el.formBuilder.save')}
        </button>
      ) : null}
    </div>
  );

  /** The question types: click to add, or drag one into the form (a mouse; touch and keys click). */
  const palette = (layout: 'column' | 'strip') => (
    <div role="group" aria-label={t('el.formBuilder.palette')} {...part(EL, 'palette', parts, cn(layout === 'column' ? 'grid content-start gap-1.5 lg:sticky lg:top-4' : 'flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]'))}>
      {layout === 'column' ? <p className="px-1 pb-1 text-xs font-medium text-muted-foreground ds-label">{t('el.formBuilder.palette')}</p> : null}
      {QUESTION_KINDS.map((k) => {
        const Icon = ICONS[k];
        return (
          <button
            key={k}
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, k);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onDragEnd={() => setDropAt(null)}
            onClick={() => add(k)}
            aria-label={t('el.formBuilder.addKind', { kind: kindName(k) })}
            {...part(
              EL,
              'kind',
              parts,
              cn(
                'inline-flex shrink-0 items-center gap-2.5 rounded-lg border border-border bg-background text-sm font-medium text-foreground outline-none transition hover:border-primary/50 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing motion-reduce:transition-none',
                layout === 'column' ? 'min-h-[var(--ds-row,2.75rem)] w-full cursor-grab px-3' : 'h-9 cursor-pointer px-3',
              ),
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{kindName(k)}</span>
            {layout === 'column' ? <PlusIcon aria-hidden className="ms-auto size-3.5 text-muted-foreground" /> : null}
          </button>
        );
      })}
      {layout === 'column' ? <p className="px-1 pt-1 text-xs text-muted-foreground">{t('el.formBuilder.paletteHint')}</p> : null}
    </div>
  );

  /** "Add question": a menu of the types, at a place in the form. */
  const addMenu = (at: number, kind: 'gap' | 'end') => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={kind === 'gap' ? t('el.formBuilder.addHere', { position: at + 1 }) : undefined}
          {...part(
            EL,
            'add',
            parts,
            kind === 'gap'
              ? 'group relative flex h-8 w-full items-center justify-center rounded-lg text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'
              : 'ds-shape inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background text-sm font-medium text-foreground outline-none hover:border-primary/60 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          {kind === 'gap' ? (
            <>
              <span aria-hidden className="absolute inset-x-6 top-1/2 h-px bg-border opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none" />
              <span className="relative inline-flex size-7 items-center justify-center rounded-full border border-border bg-card opacity-60 transition group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
                <PlusIcon aria-hidden className="size-4" />
              </span>
            </>
          ) : (
            <>
              <PlusIcon aria-hidden className="size-4" />
              {t('el.formBuilder.addQuestion')}
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-56">
        {QUESTION_KINDS.map((k) => {
          const Icon = ICONS[k];
          return (
            <DropdownMenuItem key={k} onSelect={() => add(k, at)} className="gap-2.5">
              <Icon aria-hidden className="size-4 text-muted-foreground" />
              {kindName(k)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // a type dragged in from the palette lands between the questions under the pointer
  const dropIndex = (y: number) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-drag-id]') ?? [])];
    const i = cards.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i < 0 ? cards.length : i;
  };
  const dropZone = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      const i = dropIndex(e.clientY);
      if (i !== dropAt) setDropAt(i);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropAt(null);
    },
    onDrop: (e: React.DragEvent) => {
      const k = e.dataTransfer.getData(DRAG_TYPE) as QuestionKind;
      setDropAt(null);
      if (!(QUESTION_KINDS as readonly string[]).includes(k)) return;
      e.preventDefault();
      add(k, dropIndex(e.clientY));
    },
  };
  const dropLine = (i: number) => (dropAt === i ? <div aria-hidden {...part(EL, 'drop', parts, 'h-1 rounded-full bg-primary')} /> : null);

  /** The grip: drag it, or Space to pick the question up (the arrow keys move it, Space puts it down). */
  const handle = (q: Question, i: number) => (
    <span
      role="button"
      tabIndex={0}
      data-handle={q.id}
      aria-label={t('el.formBuilder.handle', { question: labelOf(q), position: i + 1, total: qs.length })}
      aria-describedby={`${uid}-keys`}
      aria-pressed={dnd.drag?.id === q.id && dnd.drag.mode === 'keyboard'}
      onKeyDown={(e) => {
        if (e.altKey && !dnd.drag && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          nudge(q.id, e.key === 'ArrowUp' ? -1 : 1);
          return;
        }
        if (e.key === 'Enter' && !dnd.drag) {
          e.preventDefault();
          setSelected(q.id);
          focusAfter.current = { id: q.id, what: 'label' };
          return;
        }
        dnd.keyDown(q.id, e);
      }}
      {...part(EL, 'handle', parts, 'inline-flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing')}
    >
      <GripVerticalIcon aria-hidden className="size-4" />
    </span>
  );
  const tools = (q: Question, i: number, compact = false) => (
    <div role="group" aria-label={t('el.formBuilder.tools', { question: labelOf(q) })} {...part(EL, 'tools', parts, 'flex shrink-0 items-center')}>
      {compact ? null : (
        <>
          <button type="button" disabled={i === 0} onClick={() => nudge(q.id, -1)} aria-label={t('el.formBuilder.moveUp')} title={t('el.formBuilder.moveUp')} className={ICON_BTN}>
            <ChevronUpIcon aria-hidden className="size-4" />
          </button>
          <button type="button" disabled={i === qs.length - 1} onClick={() => nudge(q.id, 1)} aria-label={t('el.formBuilder.moveDown')} title={t('el.formBuilder.moveDown')} className={ICON_BTN}>
            <ChevronDownIcon aria-hidden className="size-4" />
          </button>
        </>
      )}
      <button type="button" onClick={() => duplicate(q.id)} aria-label={t('el.formBuilder.duplicate')} title={t('el.formBuilder.duplicate')} className={ICON_BTN}>
        <CopyIcon aria-hidden className="size-4" />
      </button>
      <button type="button" onClick={() => remove(q.id)} aria-label={t('el.formBuilder.remove')} title={t('el.formBuilder.remove')} className={cn(ICON_BTN, 'hover:bg-danger-soft hover:text-danger')}>
        <Trash2Icon aria-hidden className="size-4" />
      </button>
    </div>
  );

  /** A small picture of how a question will be answered (canvas cards). */
  const sketch = (q: Question) => {
    if (isChoice(q.kind))
      return (
        <span aria-hidden className="grid gap-1.5">
          {(q.choices ?? []).slice(0, 4).map((c, i) => (
            <span key={`${c}-${i}`} className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className={cn('size-3.5 shrink-0 border border-border-strong', q.kind === 'choice' ? 'rounded-full' : 'rounded-sm')} />
              <span className="truncate">{c}</span>
            </span>
          ))}
          {(q.choices?.length ?? 0) > 4 ? <span className="text-xs text-muted-foreground">{t('el.formBuilder.moreOptions', { n: (q.choices?.length ?? 0) - 4 })}</span> : null}
        </span>
      );
    if (q.kind === 'yesNo')
      return (
        <span aria-hidden className="flex gap-2">
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{t('el.formRenderer.yes')}</span>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{t('el.formRenderer.no')}</span>
        </span>
      );
    if (q.kind === 'rating')
      return (
        <span aria-hidden className="flex gap-1 text-muted-foreground/60">
          {Array.from({ length: RATING_MAX }, (_, i) => (
            <StarIcon key={i} className="size-5" />
          ))}
        </span>
      );
    const Icon = ICONS[q.kind];
    return (
      <span aria-hidden className={cn('flex items-center justify-end rounded-lg border border-dashed border-border px-3 text-muted-foreground', q.kind === 'longText' ? 'h-16 items-end py-2' : 'h-9 sm:max-w-xs')}>
        <Icon className="size-4" />
      </span>
    );
  };

  const editor = (q: Question, dense = false) => <QuestionEditor key={q.id} q={q} quiz={quiz} uid={uid} dense={dense} onChange={(p) => patch(q.id, p)} parts={parts} />;
  const empty = (
    <div {...part(EL, 'empty', parts, 'grid justify-items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center')}>
      <ListChecksIcon aria-hidden className="size-6 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{look === 'list' ? t('el.formBuilder.emptyList') : t('el.formBuilder.empty')}</p>
    </div>
  );
  const preview = <FormRendererView form={draft} preview mode={quiz ? 'quiz' : 'form'} />;
  const keysHint = (
    <p id={`${uid}-keys`} className="sr-only">
      {t('el.formBuilder.keys')}
    </p>
  );

  let body: React.ReactNode;
  if (look === 'canvas') {
    const sel = qs.find((q) => q.id === selected);
    body = (
      <div className="grid min-w-0 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <div className="hidden lg:block">{palette('column')}</div>
          <div className="lg:hidden">{palette('strip')}</div>
        </div>
        {previewing ? (
          <div className="min-w-0 lg:col-span-2">{preview}</div>
        ) : (
          <>
            <div
              ref={listRef}
              data-drop=""
              data-drop-col="q"
              aria-label={t('el.formBuilder.canvas')}
              role="list"
              {...dropZone}
              {...part(EL, 'canvas', parts, cn('grid min-h-64 min-w-0 content-start gap-3 rounded-2xl bg-muted/40 p-3 sm:p-4', dropAt !== null && 'ring-2 ring-primary/40'))}
            >
              {!qs.length && dropAt === null ? empty : null}
              {order.map((q, i) => {
                const on = q.id === selected;
                const held = dnd.drag?.id === q.id;
                return (
                  <React.Fragment key={q.id}>
                    {dropLine(i)}
                    <div
                      role="listitem"
                      data-drag-id={q.id}
                      onPointerDown={(e) => dnd.pointerDown(q.id, e)}
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('button, [role="button"], input, select, textarea')) setSelected(q.id);
                      }}
                      {...part(
                        EL,
                        'question',
                        parts,
                        cn('group grid gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-sm transition motion-reduce:transition-none sm:p-4', on ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-foreground/25', held && 'shadow-lg ring-2 ring-ring'),
                        held ? 'held' : on ? 'selected' : undefined,
                      )}
                    >
                      <div className="flex items-start gap-2">
                        {handle(q, i)}
                        <button type="button" aria-expanded={on} aria-controls={`${uid}-props`} onClick={() => setSelected(q.id)} className="grid min-w-0 flex-1 gap-0.5 rounded-md py-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            {React.createElement(ICONS[q.kind], { 'aria-hidden': true, className: 'size-3.5' })}
                            {t('el.formBuilder.numbered', { n: i + 1, kind: kindName(q.kind) })}
                            {q.required ? <span className="text-danger">{t('el.formBuilder.requiredMark')}</span> : null}
                            {quiz && hasAnswer(q) ? <span className="ms-1 rounded-full bg-success-soft px-1.5 text-[10px] font-semibold text-success">{tn('el.formBuilder.pointsShort', q.points ?? 1)}</span> : null}
                          </span>
                          <span className={cn('font-medium break-words [overflow-wrap:anywhere]', q.label.trim() ? 'text-foreground' : 'text-danger')}>{labelOf(q)}</span>
                          {q.help ? <span className="text-xs text-muted-foreground">{q.help}</span> : null}
                        </button>
                        <div className={cn('transition motion-reduce:transition-none', on ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100')}>{tools(q, i, true)}</div>
                      </div>
                      <div className="ps-11">{sketch(q)}</div>
                    </div>
                  </React.Fragment>
                );
              })}
              {dropLine(order.length)}
            </div>
            <aside id={`${uid}-props`} aria-label={t('el.formBuilder.properties')} {...part(EL, 'properties', parts, 'grid min-w-0 content-start gap-4 rounded-2xl border border-border bg-card p-4 text-card-foreground lg:sticky lg:top-4')}>
              <h3 className="text-sm font-semibold text-foreground">{t('el.formBuilder.properties')}</h3>
              {sel ? (
                <>
                  {editor(sel)}
                  <div className="flex items-center justify-between border-t border-border pt-3">{tools(sel, qs.indexOf(sel))}</div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t('el.formBuilder.nothingSelected')}</p>
              )}
            </aside>
          </>
        )}
      </div>
    );
  } else if (look === 'list') {
    body = previewing ? (
      <div className="mx-auto w-full max-w-2xl">{preview}</div>
    ) : (
      <div ref={listRef} data-drop="" data-drop-col="q" role="list" aria-label={t('el.formBuilder.canvas')} {...part(EL, 'canvas', parts, 'mx-auto grid w-full max-w-2xl content-start gap-1')}>
        {!qs.length ? empty : null}
        {order.map((q, i) => {
          const on = q.id === selected;
          const held = dnd.drag?.id === q.id;
          return (
            <React.Fragment key={q.id}>
              {i > 0 && !dnd.drag ? addMenu(i, 'gap') : <span aria-hidden className="h-2" />}
              <div
                role="listitem"
                data-drag-id={q.id}
                onPointerDown={(e) => dnd.pointerDown(q.id, e)}
                {...part(
                  EL,
                  'question',
                  parts,
                  cn('relative grid gap-3 rounded-2xl border bg-card p-4 text-card-foreground transition motion-reduce:transition-none', on ? 'border-border shadow-md before:absolute before:inset-y-3 before:start-0 before:w-1 before:rounded-full before:bg-primary' : 'border-border shadow-sm', held && 'shadow-lg ring-2 ring-ring'),
                  held ? 'held' : on ? 'selected' : undefined,
                )}
              >
                <div className="flex items-start gap-2">
                  {handle(q, i)}
                  {on ? (
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 pt-2 text-xs font-medium text-muted-foreground">
                      {React.createElement(ICONS[q.kind], { 'aria-hidden': true, className: 'size-3.5' })}
                      {t('el.formBuilder.numbered', { n: i + 1, kind: kindName(q.kind) })}
                    </span>
                  ) : (
                    <button type="button" aria-expanded={false} onClick={() => ((focusAfter.current = { id: q.id, what: 'label' }), setSelected(q.id))} className="grid min-w-0 flex-1 gap-1 rounded-md py-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {React.createElement(ICONS[q.kind], { 'aria-hidden': true, className: 'size-3.5' })}
                        {t('el.formBuilder.numbered', { n: i + 1, kind: kindName(q.kind) })}
                        {q.required ? <span className="text-danger">{t('el.formBuilder.requiredMark')}</span> : null}
                      </span>
                      <span className={cn('font-medium break-words [overflow-wrap:anywhere]', q.label.trim() ? 'text-foreground' : 'text-danger')}>{labelOf(q)}</span>
                    </button>
                  )}
                  {tools(q, i)}
                </div>
                {on ? <div className="ps-0 sm:ps-11">{editor(q)}</div> : null}
              </div>
            </React.Fragment>
          );
        })}
        <div className="pt-3">{addMenu(qs.length, 'end')}</div>
      </div>
    );
  } else {
    body = (
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className={cn('grid min-w-0 content-start gap-3', previewing && 'hidden lg:grid')}>
          {palette('strip')}
          <div ref={listRef} data-drop="" data-drop-col="q" role="list" aria-label={t('el.formBuilder.canvas')} {...dropZone} {...part(EL, 'canvas', parts, cn('grid content-start overflow-hidden rounded-xl border border-border bg-card text-card-foreground', dropAt !== null && 'ring-2 ring-primary/40'))}>
            {!qs.length && dropAt === null ? <div className="p-3">{empty}</div> : null}
            {order.map((q, i) => {
              const on = q.id === selected;
              const held = dnd.drag?.id === q.id;
              return (
                <React.Fragment key={q.id}>
                  {dropLine(i)}
                  <div role="listitem" data-drag-id={q.id} onPointerDown={(e) => dnd.pointerDown(q.id, e)} {...part(EL, 'question', parts, cn('border-b border-border bg-card last:border-b-0', on && 'bg-muted/40', held && 'ring-2 ring-inset ring-ring'), held ? 'held' : on ? 'selected' : undefined)}>
                    <div className="flex min-h-[var(--ds-row,3rem)] items-center gap-1 px-2">
                      {handle(q, i)}
                      <span aria-hidden className="w-6 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <button
                        type="button"
                        aria-expanded={on}
                        onClick={() => {
                          if (!on) focusAfter.current = { id: q.id, what: 'label' };
                          setSelected(on ? null : q.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {React.createElement(ICONS[q.kind], { 'aria-hidden': true, className: 'size-4 shrink-0 text-muted-foreground' })}
                        <span className={cn('truncate text-sm font-medium', q.label.trim() ? 'text-foreground' : 'text-danger')}>{labelOf(q)}</span>
                        {q.required ? <span className="text-danger">{t('el.formBuilder.requiredMark')}</span> : null}
                        <ChevronDownIcon aria-hidden className={cn('ms-auto size-4 shrink-0 text-muted-foreground transition motion-reduce:transition-none', on && 'rotate-180')} />
                      </button>
                      {tools(q, i, true)}
                    </div>
                    {on ? <div className="border-t border-border px-3 pb-4 pt-3 sm:ps-12">{editor(q, true)}</div> : null}
                  </div>
                </React.Fragment>
              );
            })}
            {dropLine(order.length)}
          </div>
        </div>
        <section aria-label={t('el.formBuilder.livePreview')} {...part(EL, 'side', parts, cn('min-w-0 content-start gap-2 lg:sticky lg:top-4 lg:grid', previewing ? 'grid' : 'hidden'))}>
          <h3 className="hidden text-xs font-medium text-muted-foreground ds-label lg:block">{t('el.formBuilder.livePreview')}</h3>
          {preview}
        </section>
      </div>
    );
  }

  return (
    <div ref={rootRef} role="group" aria-label={heading} data-variant={look} {...part(EL, 'root', parts, cn('grid min-w-0 gap-4', className), dnd.drag ? 'dragging' : previewing ? 'preview' : undefined)} data-studio={studio}>
      {toolbar}
      {body}
      {keysHint}
      <p className="sr-only" aria-live="assertive">
        {say}
      </p>
    </div>
  );
}

// ── one question's settings ─────────────────────────────────────────────────────────────────────────────────────

function QuestionEditor({ q, quiz, uid, dense, onChange, parts }: { q: Question; quiz: boolean; uid: string; dense?: boolean; onChange: (p: Partial<Question>) => void; parts?: Record<string, string> }) {
  const id = `${uid}-${q.id}`;
  const optionsRef = React.useRef<HTMLOListElement>(null);
  const focusOption = React.useRef<number | null>(null);
  const choices = q.choices ?? [];
  React.useEffect(() => {
    const i = focusOption.current;
    if (i === null) return;
    focusOption.current = null;
    optionsRef.current?.querySelectorAll<HTMLInputElement>('input[type="text"]')[i]?.focus();
  });
  const setChoices = (list: string[]) => onChange({ choices: list });
  const dupes = new Set(choices.map((c) => c.trim()).filter((c, i, all) => c && all.indexOf(c) !== i));
  const emptyLabel = !q.label.trim();

  const changeKind = (k: QuestionKind) => {
    const p: Partial<Question> = { kind: k, answer: undefined };
    if (isChoice(k) && !q.choices?.length) p.choices = [t('el.formBuilder.option', { n: 1 }), t('el.formBuilder.option', { n: 2 })];
    onChange(p);
  };

  let answer: React.ReactNode = null;
  if (quiz) {
    const a = q.answer;
    const lab = <span className="text-sm font-medium text-foreground">{t('el.formBuilder.correct')}</span>;
    if (q.kind === 'choice' || q.kind === 'yesNo') {
      const opts = q.kind === 'yesNo' ? [{ v: 'true', l: t('el.formRenderer.yes') }, { v: 'false', l: t('el.formRenderer.no') }] : choices.filter((c) => c.trim()).map((c) => ({ v: c, l: c }));
      const cur = q.kind === 'yesNo' ? (a === true || a === 'true' ? 'true' : a === false || a === 'false' ? 'false' : '') : typeof a === 'string' ? a : '';
      answer = (
        <label className="grid gap-1.5">
          {lab}
          <select value={cur} onChange={(e) => onChange({ answer: e.target.value === '' ? undefined : q.kind === 'yesNo' ? e.target.value === 'true' : e.target.value })} className={cn(INPUT, 'h-10')}>
            <option value="">{t('el.formBuilder.noCorrect')}</option>
            {opts.map((o) => (
              <option key={o.v} value={o.v}>
                {o.l}
              </option>
            ))}
          </select>
        </label>
      );
    } else if (q.kind === 'choices') {
      const list = Array.isArray(a) ? a.map(String) : [];
      answer = (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5">{lab}</legend>
          {choices
            .filter((c) => c.trim())
            .map((c, i) => (
              <label key={`${c}-${i}`} className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={list.includes(c)} onChange={(e) => onChange({ answer: e.target.checked ? choices.filter((x) => x === c || list.includes(x)) : list.filter((x) => x !== c) })} className="size-4 accent-primary" />
                {c}
              </label>
            ))}
        </fieldset>
      );
    } else if (q.kind === 'rating' || q.kind === 'number') {
      answer = (
        <label className="grid gap-1.5">
          {lab}
          <input type="number" inputMode="decimal" min={q.kind === 'rating' ? 1 : undefined} max={q.kind === 'rating' ? RATING_MAX : undefined} value={typeof a === 'number' ? a : ''} onChange={(e) => onChange({ answer: e.target.value === '' ? undefined : Number(e.target.value) })} className={cn(INPUT, 'h-10 w-32')} />
        </label>
      );
    } else {
      answer = (
        <label className="grid gap-1.5">
          {lab}
          <input type={q.kind === 'date' ? 'date' : 'text'} value={typeof a === 'string' ? a : ''} onChange={(e) => onChange({ answer: e.target.value || undefined })} placeholder={t('el.formBuilder.correctPlaceholder')} className={cn(INPUT, 'h-10')} />
        </label>
      );
    }
  }

  return (
    <div data-no-drag {...part(EL, 'editor', parts, cn('grid min-w-0', dense ? 'gap-3' : 'gap-4'))}>
      <div className={cn('grid gap-3', !dense && 'sm:grid-cols-[minmax(0,1fr)_11rem]')}>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium text-foreground">{t('el.formBuilder.questionLabel')}</span>
          <input
            data-edit-label={q.id}
            value={q.label}
            maxLength={500}
            onChange={(e) => onChange({ label: e.target.value })}
            aria-invalid={emptyLabel || undefined}
            aria-describedby={emptyLabel ? `${id}-label-error` : undefined}
            placeholder={t('el.formBuilder.questionPlaceholder')}
            className={cn(INPUT, 'h-10')}
          />
          {emptyLabel ? (
            <span id={`${id}-label-error`} className="text-xs font-medium text-danger">
              {t('el.formBuilder.labelNeeded')}
            </span>
          ) : null}
        </label>
        <label className="grid content-start gap-1.5">
          <span className="text-sm font-medium text-foreground">{t('el.formBuilder.kindLabel')}</span>
          <select value={q.kind} onChange={(e) => changeKind(e.target.value as QuestionKind)} className={cn(INPUT, 'h-10')}>
            {QUESTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {kindName(k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1.5">
        <span className="text-sm font-medium text-foreground">{t('el.formBuilder.help')}</span>
        <input value={q.help ?? ''} maxLength={500} onChange={(e) => onChange({ help: e.target.value || undefined })} placeholder={t('el.formBuilder.helpPlaceholder')} className={cn(INPUT, 'h-10')} />
      </label>
      {isChoice(q.kind) ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium text-foreground">{t('el.formBuilder.choicesLabel')}</legend>
          <ol ref={optionsRef} role="list" className="grid gap-1.5">
            {choices.map((c, i) => (
              <li key={i} className="flex items-center gap-2">
                <span aria-hidden className={cn('size-3.5 shrink-0 border border-border-strong', q.kind === 'choice' ? 'rounded-full' : 'rounded-sm')} />
                <input
                  type="text"
                  value={c}
                  maxLength={200}
                  aria-label={t('el.formBuilder.optionN', { n: i + 1 })}
                  aria-invalid={dupes.has(c.trim()) || undefined}
                  onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const list = [...choices];
                      list.splice(i + 1, 0, '');
                      focusOption.current = i + 1;
                      setChoices(list);
                    } else if (e.key === 'Backspace' && c === '' && choices.length > 1) {
                      e.preventDefault();
                      focusOption.current = Math.max(0, i - 1);
                      setChoices(choices.filter((_, j) => j !== i));
                    }
                  }}
                  className={cn(INPUT, 'h-9')}
                />
                <button type="button" disabled={choices.length <= 1} onClick={() => ((focusOption.current = Math.max(0, i - 1)), setChoices(choices.filter((_, j) => j !== i)))} aria-label={t('el.formBuilder.removeOption', { option: c || t('el.formBuilder.optionN', { n: i + 1 }) })} className={ICON_BTN}>
                  <XIcon aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ol>
          {dupes.size ? <p className="text-xs font-medium text-warning">{t('el.formBuilder.duplicateOptions')}</p> : null}
          {choices.filter((c) => c.trim()).length < 2 ? <p className="text-xs text-muted-foreground">{t('el.formBuilder.choicesNeeded')}</p> : null}
          <button
            type="button"
            disabled={choices.length >= 50}
            onClick={() => {
              focusOption.current = choices.length;
              setChoices([...choices, t('el.formBuilder.option', { n: choices.length + 1 })]);
            }}
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <PlusIcon aria-hidden className="size-4" />
            {t('el.formBuilder.addOption')}
          </button>
        </fieldset>
      ) : null}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-foreground">
          <input type="checkbox" role="switch" checked={!!q.required} onChange={(e) => onChange({ required: e.target.checked || undefined })} className="peer sr-only" />
          <span aria-hidden className="relative inline-flex h-6 w-10 shrink-0 rounded-full bg-muted-foreground/30 transition peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring motion-reduce:transition-none after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-background after:shadow-sm after:transition peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4" />
          {t('el.formBuilder.required')}
        </label>
        {quiz ? (
          <label className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">{t('el.formBuilder.points')}</span>
            <input type="number" min={0} max={1000} inputMode="numeric" value={q.points ?? ''} placeholder={hasAnswer(q) ? (1).toLocaleString() : undefined} onChange={(e) => onChange({ points: e.target.value === '' ? undefined : Math.max(0, Math.min(1000, Math.round(Number(e.target.value)))) })} className={cn(INPUT, 'h-10 w-24 tabular-nums')} />
          </label>
        ) : null}
      </div>
      {answer}
    </div>
  );
}
