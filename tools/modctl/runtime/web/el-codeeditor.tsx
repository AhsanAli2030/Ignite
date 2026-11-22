'use client';

/**
 * Kit element `codeEditor`: a record's program code (a `source` field, or plain text), written in place with syntax
 * highlighting from the `codemirror` engine, coloured by the app's tokens. Until the engine arrives a monospace text
 * box already edits. `save: "auto"` keeps the code a moment after typing stops and when it loses focus (⌘S keeps it
 * at once); `save: "button"` keeps it on Save. With `run`, a Run button (and ⌘Enter) saves and then starts that
 * action on the record; its result shows in the output pane when `output` names the field it lands in.
 *
 * Variants (structure): `editor` (a frame: line-number gutter, and a status bar with the language, line and column,
 * the save state and the buttons), `split` (the code beside a read-only output or preview pane, a header above both;
 * HTML with no `output` previews itself in a sandbox), `inline` (no frame, no gutter, it grows with its text: a
 * snippet inside a form or a card). `CodeInput` is the inline editor as a form control for source fields.
 */
import * as React from 'react';
import { Check, Loader2, Play, Save } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import type { KindControlProps, KindInfo } from './controls';
import { Engine } from './engine';
import { part, type ElBase } from './el-kit';
import { t } from './text';
import { useRun, type RunSpec, type ViewRow } from './view-hooks';

const EL = 'codeEditor';
const LANGS = ['javascript', 'typescript', 'python', 'sql', 'html', 'css', 'json', 'plain'] as const;
type Lang = (typeof LANGS)[number];
type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const langOf = (l: unknown): Lang => (LANGS.includes(l as Lang) ? (l as Lang) : 'plain');
const langName = (l: Lang) => t(`el.codeEditor.lang.${l}` as 'el.codeEditor.lang.plain');
/** A field's language from its name, for a form's control ("query" → SQL, "styles" → CSS …). */
function guessLang(name: string): Lang {
  const n = name.toLowerCase();
  if (/sql|query/.test(n)) return 'sql';
  if (/py(thon)?\b|python/.test(n)) return 'python';
  if (/html|markup|template/.test(n)) return 'html';
  if (/css|style/.test(n)) return 'css';
  if (/json|config|payload|schema/.test(n)) return 'json';
  if (/ts\b|typescript/.test(n)) return 'typescript';
  if (/js\b|script|javascript|code|snippet|function/.test(n)) return 'javascript';
  return 'plain';
}
const LINE_REM = 1.6 * 0.8125;

/** The text box that edits until the engine has loaded (and if it can't). */
function Fallback({ value, onChange, rows, readOnly, labelledBy, label, describedBy, inline, className }: { value: string; onChange: (s: string) => void; rows: number; readOnly?: boolean; labelledBy?: string; label?: string; describedBy?: string; inline?: boolean; className?: string }) {
  return (
    <textarea
      value={value}
      readOnly={readOnly}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      rows={rows}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      aria-describedby={describedBy}
      onChange={(e) => onChange(e.target.value)}
      className={cn('block w-full resize-none bg-transparent px-3 py-2 font-mono text-[0.8125rem] leading-[1.6] text-foreground outline-none', inline ? 'min-h-10' : 'h-full', className)}
      style={inline ? undefined : { tabSize: 2 }}
    />
  );
}

export function ElCodeEditor({
  record,
  entity,
  info,
  label,
  language,
  readOnly,
  save = 'auto',
  lines,
  run,
  runLabel,
  output,
  placeholder,
  variant = 'editor',
  studio,
  parts,
  className,
}: ElBase & {
  record?: any;
  entity?: string;
  field?: string;
  info?: KindInfo;
  label?: string;
  language?: string;
  readOnly?: boolean;
  save?: 'auto' | 'button';
  lines?: number;
  run?: { spec: RunSpec; record: ViewRow | null };
  runLabel?: string;
  output?: unknown;
  placeholder?: string;
}) {
  const id = React.useId();
  const name = info?.name ?? '';
  const stored = record?.[name] === null || record?.[name] === undefined ? '' : String(record[name]);
  const [code, setCode] = React.useState(stored);
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [pos, setPos] = React.useState({ line: 1, col: 1 });
  const [running, setRunning] = React.useState(false);
  const [ran, setRan] = React.useState<string | null>(null);
  const latest = React.useRef(code);
  latest.current = code;
  const kept = React.useRef(stored);
  const runner = useRun(run?.spec ?? null);
  const lang = langOf(language);
  React.useEffect(() => {
    if (status === 'idle' || status === 'saved') {
      setCode(stored);
      kept.current = stored;
    }
  }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const persist = React.useCallback(async () => {
    if (!record?.id || !entity) return true;
    const text = latest.current;
    if (text === kept.current) {
      setStatus('saved');
      return true;
    }
    setStatus('saving');
    setError(null);
    try {
      await api.update(entity, record.id, { [name]: text || null });
      kept.current = text;
      setStatus(latest.current === text ? 'saved' : 'dirty');
      return true;
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err, t('el.codeEditor.failed')));
      return false;
    }
  }, [record?.id, entity, name]);
  React.useEffect(() => {
    if (save !== 'auto' || status !== 'dirty') return;
    const timer = setTimeout(() => void persist(), 1200);
    return () => clearTimeout(timer);
  }, [code, status, save, persist]);
  React.useEffect(() => {
    if (status !== 'dirty' && status !== 'saving' && status !== 'error') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);
  if (!info || !entity) return null;
  const heading = label ?? info.label;
  const canRun = !!run && runner.allowed((run.record ?? record) as ViewRow | null);
  const doRun = async () => {
    if (!run || running) return;
    setRunning(true);
    setRan(null);
    try {
      if (!(await persist())) return;
      const res = await runner.run((run.record ?? record) as ViewRow | null);
      setRan(runner.wording(res) ?? t('el.codeEditor.ran'));
    } catch (err) {
      setRan(errorMessage(err, t('el.codeEditor.runFailed')));
    } finally {
      setRunning(false);
    }
  };
  const onChange = (next: string) => {
    setCode(next);
    setStatus('dirty');
  };
  const inline = variant === 'inline';
  const rows = Math.max(3, Math.min(60, lines ?? (variant === 'split' ? 16 : 12)));
  const height = `${(rows * LINE_REM + 1).toFixed(2)}rem`;
  const statusId = `${id}-status`;
  const editor = (
    <Engine
      name="codemirror"
      props={{ value: code, onChange, language: lang, readOnly, labelledBy: `${id}-label`, describedBy: statusId, invalid: status === 'error', placeholder, variant, height: inline ? undefined : height, onCursor: (line: number, col: number) => setPos({ line, col }), onRun: run ? () => void doRun() : undefined, onSave: readOnly ? undefined : () => void persist(), onBlur: () => save === 'auto' && status === 'dirty' && void persist() }}
      fallback={
        <div style={inline ? undefined : { height }}>
          <Fallback value={code} onChange={onChange} rows={inline ? Math.max(2, code.split('\n').length) : rows} readOnly={readOnly} labelledBy={`${id}-label`} describedBy={statusId} inline={inline} />
        </div>
      }
    />
  );
  const saveWords = status === 'saving' ? t('el.codeEditor.saving') : status === 'saved' ? t('el.codeEditor.saved') : status === 'error' ? (error ?? t('el.codeEditor.failed')) : status === 'dirty' && save === 'button' ? t('el.codeEditor.unsaved') : '';
  const statusEl = (
    <span id={statusId} role="status" aria-live="polite" {...part(EL, 'status', parts, cn('inline-flex items-center gap-1.5', status === 'error' && 'text-danger'), status)}>
      {status === 'saving' ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : status === 'saved' ? <Check aria-hidden className="size-3.5 text-success" /> : null}
      {saveWords}
    </span>
  );
  const btn = 'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
  const actions = (
    <span className="inline-flex items-center gap-1.5">
      {!readOnly && (save === 'button' || status === 'error') ? (
        <button type="button" onClick={() => void persist()} disabled={status === 'saving' || status === 'idle' || status === 'saved'} {...part(EL, 'save', parts, cn(btn, 'border border-border bg-background text-foreground hover:bg-muted'))}>
          <Save aria-hidden className="size-3.5" />
          {status === 'error' ? t('el.codeEditor.retry') : t('el.codeEditor.save')}
        </button>
      ) : null}
      {run ? (
        <button type="button" onClick={() => void doRun()} disabled={!canRun || running} aria-keyshortcuts="Control+Enter Meta+Enter" {...part(EL, 'run', parts, cn(btn, 'ds-shape bg-primary text-primary-foreground hover:bg-primary/90'))}>
          {running ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Play aria-hidden className="size-3.5" />}
          {runLabel ?? t('el.codeEditor.run')}
        </button>
      ) : null}
    </span>
  );
  const ranLine = ran ? (
    <p role="status" {...part(EL, 'ran', parts, 'text-xs text-muted-foreground')}>
      {ran}
    </p>
  ) : null;
  const labelEl = (
    <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
      {heading}
    </span>
  );

  if (inline)
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className), status)} data-studio={studio}>
        <div className="flex items-center justify-between gap-2">
          {labelEl}
          <span {...part(EL, 'language', parts, 'rounded-full bg-muted px-2 py-0.5 font-mono text-[0.6875rem] text-muted-foreground')}>{langName(lang)}</span>
        </div>
        <div {...part(EL, 'box', parts, 'rounded-lg bg-muted/40 focus-within:ring-2 focus-within:ring-ring/40')}>{editor}</div>
        <div className="flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          {statusEl}
          {actions}
        </div>
        {ranLine}
      </div>
    );

  if (variant === 'split') {
    const out = output === undefined || output === null ? null : typeof output === 'string' ? output : JSON.stringify(output, null, 2);
    const preview = out === null && lang === 'html';
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), status)} data-studio={studio}>
        <div {...part(EL, 'frame', parts, 'overflow-hidden rounded-lg border border-border bg-card')}>
          <div {...part(EL, 'header', parts, 'flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5')}>
            <span className="inline-flex items-center gap-2">
              {labelEl}
              <span {...part(EL, 'language', parts, 'font-mono text-[0.6875rem] text-muted-foreground')}>{langName(lang)}</span>
            </span>
            {actions}
          </div>
          <div className="grid lg:grid-cols-2">
            <div className="min-w-0 border-border max-lg:border-b lg:border-e">{editor}</div>
            <section aria-labelledby={`${id}-out`} {...part(EL, 'output', parts, 'flex min-w-0 flex-col bg-background')} style={{ minHeight: height }}>
              <h4 id={`${id}-out`} className="border-b border-border px-3 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {preview ? t('el.codeEditor.preview') : t('el.codeEditor.output')}
              </h4>
              {preview ? (
                <iframe title={t('el.codeEditor.preview')} sandbox="" srcDoc={code} className="w-full flex-1 bg-background" style={{ height }} />
              ) : out ? (
                <pre tabIndex={0} className="flex-1 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[0.8125rem] leading-[1.6] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" style={{ maxHeight: height }}>
                  {out}
                </pre>
              ) : (
                <p {...part(EL, 'empty', parts, 'flex flex-1 items-center justify-center px-3 py-6 text-center text-sm text-muted-foreground')}>{run ? t('el.codeEditor.noOutputRun') : t('el.codeEditor.noOutput')}</p>
              )}
            </section>
          </div>
          <div className="flex min-h-7 items-center gap-3 border-t border-border bg-muted/40 px-3 text-xs text-muted-foreground">
            {statusEl}
          </div>
        </div>
        {ranLine}
      </div>
    );
  }

  return (
    <div data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-1.5', className), status)} data-studio={studio}>
      {labelEl}
      <div {...part(EL, 'frame', parts, 'overflow-hidden rounded-lg border border-border bg-card shadow-xs focus-within:border-ring')}>
        {editor}
        <div {...part(EL, 'bar', parts, 'flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border bg-muted/40 px-3 py-1 text-xs text-muted-foreground')}>
          <span className="inline-flex items-center gap-3">
            <span {...part(EL, 'language', parts, 'font-medium text-foreground')}>{langName(lang)}</span>
            <span {...part(EL, 'position', parts, 'tabular-nums')}>{t('el.codeEditor.position', { line: pos.line, col: pos.col })}</span>
            {readOnly ? <span>{t('el.codeEditor.readOnly')}</span> : statusEl}
          </span>
          {actions}
        </div>
      </div>
      {ranLine}
    </div>
  );
}

/** A form's control for a source field: the inline editor (the language guessed from the field's name). */
export function CodeInput(p: KindControlProps) {
  const value = p.value === null || p.value === undefined ? '' : String(p.value);
  const lang = guessLang(p.info.name);
  const onChange = (s: string) => p.onChange(s === '' ? null : s);
  return (
    <div id={p.id} data-el={EL} data-part="box" data-variant="inline" aria-invalid={p.invalid || undefined} className={cn('rounded-lg border border-input bg-background shadow-xs transition focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40 aria-[invalid=true]:border-danger', p.disabled && 'opacity-60')}>
      <Engine
        name="codemirror"
        props={{ value, onChange, language: lang, readOnly: p.disabled, labelledBy: `${p.id}-label`, describedBy: p.describedBy, invalid: p.invalid, variant: 'inline' }}
        fallback={<Fallback value={value} onChange={onChange} rows={Math.max(3, value.split('\n').length)} readOnly={p.disabled} labelledBy={`${p.id}-label`} describedBy={p.describedBy} inline />}
      />
    </div>
  );
}
