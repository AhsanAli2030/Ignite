'use client';

/**
 * Kit element `importWizard` (P14): records brought in from a spreadsheet (an entity with `import`). Choose a CSV or
 * XLSX file; each column is matched to a field (guessed by name, changed by hand, or left out); a dry run checks every
 * row and lists what is wrong where; the import then runs in the background (each row through every rule), its
 * progress shown, and ends with a report. With a key field, a row whose key exists changes that record. `steps` walks
 * through it with a stepper; `panel` keeps it in one card, each part opening in turn.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { errorMessage, imports, type ImportCheck, type ImportStatus, type ImportUpload } from './api';
import { part, type ElBase } from './el-kit';
import { entity as entitySpec } from './spec';
import { t, tn } from './text';

type Step = 'file' | 'map' | 'check' | 'run' | 'done';
const STEPS: Step[] = ['file', 'map', 'check', 'run', 'done'];

export interface ImportWizardProps extends ElBase {
  entity: string;
  title?: string;
}

export function ElImportWizard({ variant = 'steps', studio, parts, className, entity, title }: ImportWizardProps) {
  const spec = entitySpec(entity);
  const qc = useQueryClient();
  const [step, setStep] = React.useState<Step>('file');
  const [up, setUp] = React.useState<ImportUpload | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [check, setCheck] = React.useState<ImportCheck | null>(null);
  const [status, setStatus] = React.useState<ImportStatus | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string>();
  const [over, setOver] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => headingRef.current?.focus(), [step]);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const u = await imports.upload(entity, file);
      setUp(u);
      setMapping(u.mapping);
      setStep('map');
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const dryRun = async () => {
    if (!up) return;
    setBusy(true);
    setProblem(undefined);
    try {
      setCheck(await imports.check(up.id, mapping, up.key));
      setStep('check');
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const start = async () => {
    if (!up) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await imports.run(up.id);
      setStep('run');
      // follow it until it ends
      for (;;) {
        const s = await imports.status(up.id);
        setStatus(s);
        if (s.status === 'done' || s.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 600));
      }
      setStep('done');
      await qc.invalidateQueries({ queryKey: ['view'] });
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const restart = () => {
    setStep('file');
    setUp(null);
    setCheck(null);
    setStatus(null);
    setProblem(undefined);
  };
  // the app's own words for a field ("Budget"), the API's when the page has none
  const labelOf = (name: string) => spec.fields[name]?.label ?? up?.fields.find((f) => f.name === name)?.label ?? name;
  const missing = up ? up.fields.filter((f) => f.required && !Object.values(mapping).includes(f.name)) : [];
  const keyUnmapped = !!up?.key && !Object.values(mapping).includes(up.key);
  const at = STEPS.indexOf(step);
  const panel = variant === 'panel';

  const body = (() => {
    if (step === 'file') {
      return (
        <div className="grid gap-3">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void take(e.dataTransfer.files[0]);
            }}
            disabled={busy}
            {...part('importWizard', 'drop', parts, cn('grid place-items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center outline-none transition focus-visible:ring-2 focus-visible:ring-ring', over ? 'border-primary bg-primary-soft' : 'border-border hover:border-primary/60 hover:bg-muted/40'))}
          >
            {busy ? <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden /> : <FileSpreadsheet className="h-8 w-8 text-primary" aria-hidden />}
            <span className="text-sm font-medium">{t('el.import.drop')}</span>
            <span className="text-xs text-muted-foreground">{t('el.import.kinds')}</span>
          </button>
          <input ref={input} type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv" className="sr-only" tabIndex={-1} onChange={(e) => void take(e.target.files?.[0])} aria-label={t('el.import.choose')} />
          {spec.import?.key && <p className="text-xs text-muted-foreground">{t('el.import.keyNote', { field: spec.fields[spec.import.key]?.label ?? spec.import.key })}</p>}
        </div>
      );
    }
    if (step === 'map' && up) {
      return (
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">{tn('el.import.read', up.total, { file: up.fileName })}{up.truncated ? ` ${t('el.import.truncated')}` : ''}</p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table {...part('importWizard', 'map', parts, 'w-full text-sm')}>
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">{t('el.import.column')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('el.import.example')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('el.import.field')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {up.columns.map((c, i) => (
                  <tr key={i}>
                    <th scope="row" className="px-3 py-2 text-left font-medium">{c}</th>
                    <td className="max-w-[16rem] truncate px-3 py-2 text-muted-foreground">{up.sample[0]?.[i] ?? ''}</td>
                    <td className="px-3 py-1.5">
                      <select
                        aria-label={t('el.import.fieldFor', { column: c })}
                        value={mapping[String(i)] ?? ''}
                        onChange={(e) => setMapping((m) => ({ ...Object.fromEntries(Object.entries(m).filter(([k, v]) => k !== String(i) && v !== e.target.value)), ...(e.target.value ? { [String(i)]: e.target.value } : {}) }))}
                        className="h-9 w-full min-w-[11rem] rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">{t('el.import.skip')}</option>
                        {up.fields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {labelOf(f.name)}
                            {f.required ? ' *' : ''}
                            {up.key === f.name ? ` (${t('el.import.matchBy')})` : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(missing.length > 0 || keyUnmapped) && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {keyUnmapped ? t('el.import.keyMissing', { field: labelOf(up.key!) }) : t('el.import.required', { fields: missing.map((f) => labelOf(f.name)).join(', ') })}
            </p>
          )}
        </div>
      );
    }
    if (step === 'check' && check) {
      const ok = check.creates + check.updates;
      return (
        <div className="grid gap-4">
          <dl {...part('importWizard', 'summary', parts, 'grid grid-cols-3 gap-3')}>
            {[
              [t('el.import.new'), check.creates, 'text-success'],
              [t('el.import.changed'), check.updates, 'text-primary'],
              [t('el.import.refused'), check.skipped, check.skipped ? 'text-danger' : 'text-muted-foreground'],
            ].map(([label, n, tone]) => (
              <div key={String(label)} className="rounded-xl border border-border bg-card px-4 py-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className={cn('text-2xl font-semibold tabular-nums', String(tone))}>{String(n)}</dd>
              </div>
            ))}
          </dl>
          {check.errors.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-xl border border-danger/30">
              <table {...part('importWizard', 'errors', parts, 'w-full text-sm')}>
                <caption className="sr-only">{t('el.import.problems')}</caption>
                <thead className="sticky top-0 bg-danger-soft text-left text-xs text-danger">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">{t('el.import.row')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('el.import.field')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('el.import.problem')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {check.errors.map((e, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 tabular-nums">{e.row}</td>
                      <td className="px-3 py-1.5">{labelOf(e.field)}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {check.moreErrors > 0 && <p className="text-xs text-muted-foreground">{tn('el.import.more', check.moreErrors)}</p>}
          {ok === 0 && <p className="text-sm text-danger">{t('el.import.nothing')}</p>}
        </div>
      );
    }
    if (step === 'run' || step === 'done') {
      const s = status;
      const pct = s && s.total ? Math.round((s.done / s.total) * 100) : 0;
      const r = s?.report;
      return (
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <div className="flex justify-between text-sm">
              <span>{step === 'done' ? (s?.status === 'failed' ? t('el.import.failed') : t('el.import.finished')) : t('el.import.running')}</span>
              <span className="tabular-nums text-muted-foreground">{s ? `${s.done} / ${s.total}` : ''}</span>
            </div>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={step === 'done' ? 100 : pct} aria-label={t('el.import.progress')} {...part('importWizard', 'progress', parts, 'h-2 overflow-hidden rounded-full bg-muted')}>
              <div className={cn('h-full rounded-full transition-[width] duration-500', s?.status === 'failed' ? 'bg-danger' : 'bg-primary')} style={{ width: `${step === 'done' ? 100 : pct}%` }} />
            </div>
          </div>
          {step === 'done' && r && (
            <div {...part('importWizard', 'report', parts, 'grid gap-3')}>
              <p className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
                {t('el.import.report', { created: String(r.created ?? 0), updated: String(r.updated ?? 0), failed: String(r.failedCount ?? 0) })}
              </p>
              {r.error && <p className="text-sm text-danger">{r.error}</p>}
              {(r.failed ?? []).length > 0 && (
                <ul className="max-h-56 overflow-auto rounded-xl border border-border text-sm">
                  {r.failed.map((f, i) => (
                    <li key={i} className="flex gap-3 border-b border-border px-3 py-1.5 last:border-0">
                      <span className="w-14 shrink-0 tabular-nums text-muted-foreground">{t('el.import.rowN', { n: String(f.row) })}</span>
                      <span>{f.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      );
    }
    return null;
  })();

  const titles: Record<Step, string> = { file: t('el.import.step.file'), map: t('el.import.step.map'), check: t('el.import.step.check'), run: t('el.import.step.run'), done: t('el.import.step.done') };
  return (
    <section aria-label={title ?? t('el.import.title', { things: spec.plural.toLowerCase() })} {...part('importWizard', 'root', parts, cn('grid gap-5', panel ? 'rounded-2xl border border-border bg-card p-5' : '', className))} data-studio={studio}>
      {!panel ? (
        <ol {...part('importWizard', 'steps', parts, 'flex flex-wrap items-center gap-x-2 gap-y-1 text-sm')}>
          {STEPS.slice(0, 4).map((s, i) => (
            <li key={s} aria-current={s === step || (s === 'run' && step === 'done') ? 'step' : undefined} className="flex items-center gap-2">
              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold', i < at || step === 'done' ? 'bg-primary text-primary-foreground' : i === at ? 'bg-primary-soft text-primary ring-1 ring-primary' : 'bg-muted text-muted-foreground')}>{i + 1}</span>
              <span className={cn(i === at ? 'font-medium text-foreground' : 'text-muted-foreground')}>{titles[s]}</span>
              {i < 3 && <span className="mx-1 h-px w-6 bg-border" aria-hidden />}
            </li>
          ))}
        </ol>
      ) : null}
      <div className="grid gap-4">
        <h3 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold outline-none">
          {panel && <Upload className="h-4 w-4 text-muted-foreground" aria-hidden />}
          {panel ? `${title ?? t('el.import.title', { things: spec.plural.toLowerCase() })}: ${titles[step]}` : titles[step]}
        </h3>
        {body}
        {problem && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {problem}
          </p>
        )}
      </div>
      <div {...part('importWizard', 'actions', parts, 'flex flex-wrap items-center justify-between gap-2')}>
        {step === 'map' || step === 'check' ? (
          <button type="button" onClick={() => setStep(step === 'check' ? 'map' : 'file')} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden /> {t('el.import.back')}
          </button>
        ) : (
          <span />
        )}
        {step === 'map' && (
          <button type="button" onClick={dryRun} disabled={busy || missing.length > 0 || keyUnmapped} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {t('el.import.checkRows')} <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
        {step === 'check' && check && (
          <button type="button" onClick={start} disabled={busy || check.creates + check.updates === 0} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {tn('el.import.go', check.creates + check.updates)}
          </button>
        )}
        {step === 'done' && (
          <button type="button" onClick={restart} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input px-4 text-sm font-medium hover:bg-muted">
            {t('el.import.another')}
          </button>
        )}
      </div>
    </section>
  );
}
