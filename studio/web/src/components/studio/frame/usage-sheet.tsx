'use client';

/**
 * `?sheet=usage`, from the project switcher: what Studio spent on this project, from the interview's first answer to the latest
 * change: the API-equivalent cost, where it went by stage and by model, and every call. Kiln has no sheet for a desktop, so it
 * is a Kiln Dialog panel made wide (layout only) with SchemaTable grids, and does what every Kiln dialog does (`useDialogFocus`: focus,
 * the page behind inert, Tab kept inside, Esc, focus back); Close and the backdrop close it too.
 */
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useDialogFocus } from '@/components/kiln/dialog';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useUsage, type UsageStage, type UsageTotals, type UsageView } from '@/lib/studio/api';
import { agoOf, usd } from '@/lib/studio/changes';
import { useWorkspace } from './workspace-frame';
import './usage-sheet.css';

/** The stages in their fixed order and colours (globals.css --usage-*: a validated categorical set). */
const STAGE: Record<UsageStage, { label: string; color: string }> = {
  INTERVIEW: { label: 'Interview', color: 'var(--usage-1)' },
  EXPLORE: { label: 'Reading the site', color: 'var(--usage-1)' },   // a website from a URL has this where the others have the interview: the one colour
  SPEC: { label: 'Plan', color: 'var(--usage-2)' },
  BUILD: { label: 'Build', color: 'var(--usage-3)' },
  CHANGE: { label: 'Changes', color: 'var(--usage-4)' },
};
const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
/** Token counts: in full under 10,000, compact above (12.9K, 4.2M); a dash where no call reported them. */
const tokens = (n: number, known = true) => (!known ? '—' : n < 10_000 ? n.toLocaleString('en') : COMPACT.format(n));
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** "claude-opus-5-5" → "Opus 5.5". */
const modelName = (id: string) => {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id || 'Not recorded';
};
const PAGE = 40;

/**
 * It stays in the page once opened, so it can leave the way it came (a dialog fades and scales in within 200ms and out faster): `open` is
 * the address, `data-open` follows it a frame after the first mount so the dialog transitions in from its closed style. Closed, it reads nothing.
 */
export function UsageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return seen ? <Sheet open={open} onClose={onClose} /> : null;
}

function Sheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { slug } = useWorkspace();
  const { data, isLoading, error } = useUsage(slug, open);
  const id = useId();
  const close = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);   // the closed style has been computed once: from now on `open` is a change the dialog can transition
  useLayoutEffect(() => {
    void panel.current?.offsetWidth;   // computed here, in the press frame, so the transition starts from it at once (not two frames later)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the second commit is the point: the dialog is drawn closed once, then opened
    setDrawn(true);
  }, []);
  const onKeyDown = useDialogFocus(open && drawn, onClose, panel, close);   // focus goes in once it is visible
  return (
    <div className="k-dialog" data-open={open && drawn ? '' : undefined} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div ref={panel} className="k-dialog__panel s-usage" role="dialog" aria-modal="true" aria-labelledby={id} inert={!open}>
        <header className="s-usage__head">
          <h2 className="k-dialog__title" id={id}>Usage</h2>
          <button ref={close} type="button" className="k-iconbtn" aria-label="Close" {...tip('Close', 'Esc')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <p className="k-dialog__body">Every model call since the first answer: tokens in and out, and what they cost.</p>
        {isLoading ? null
          : error || !data ? <p className="k-dialog__body">Usage couldn’t be loaded.</p>
          : !data.entries.length ? <p className="k-dialog__body">Nothing spent yet.</p>
          : <Board u={data} />}
      </div>
    </div>
  );
}

function Board({ u }: { u: UsageView }) {
  const [all, setAll] = useState(false);
  const t = u.total, rows = all ? u.entries : u.entries.slice(0, PAGE);
  const first = u.entries[u.entries.length - 1]?.at;
  const parts = u.stages.filter((s) => s.costUsd > 0);
  return (
    <div className="s-usage__board">
      <div className="s-usage__total">
        <span className="s-usage__sum">{usd(t.costUsd)}</span>
        <span className="s-usage__calls"><span className="k-num">{t.calls}</span> model call{t.calls === 1 ? '' : 's'}{first ? ` since ${new Date(first).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
        {u.live && <span className="s-usage__calls" role="status"><span className="k-live" aria-hidden="true" /> <span className="k-num">+{usd(u.live.costUsd)}</span> now, {u.live.label}</span>}
      </div>
      <p className="s-usage__note">What these calls would cost on the Anthropic API, as Claude’s own tools estimate it. On a Claude plan nothing is billed per token.</p>
      <div className="s-usage__bar" role="img" aria-label={`Where the spend went: ${parts.map((s) => `${STAGE[s.stage].label} ${usd(s.costUsd)} (${pct(s.costUsd, t.costUsd)}%)`).join(', ')}`}>
        {parts.map((s) => <span key={s.stage} style={{ flexGrow: s.costUsd, background: STAGE[s.stage].color } as CSSProperties} {...tip(`${STAGE[s.stage].label} · ${usd(s.costUsd)} · ${pct(s.costUsd, t.costUsd)}%`)} />)}
      </div>
      <Totals title="By stage" icon="chart-bar" first="Stage" rows={u.stages.map((s) => ({ key: s.stage, name: STAGE[s.stage].label, color: STAGE[s.stage].color, t: s }))} whole={t.costUsd} />
      <Totals title="By model" icon="graph" first="Model" rows={u.models.map((m) => ({ key: m.model, name: modelName(m.model), t: m }))} whole={t.costUsd} />
      <section className="k-schema" aria-label="Every call">
        <header className="k-schema__head"><Icon name="list" /><h3 className="k-schema__name">Every call</h3><span className="k-schema__meta">Newest first</span></header>
        <div className="k-schema__scroll">
          <table className="k-schema__table">
            <thead><tr><th scope="col">When</th><th scope="col" className="s-usage__what">What</th><th scope="col">Model</th><th scope="col" className="k-schema__c--num">Input</th><th scope="col" className="k-schema__c--num">Output</th><th scope="col" className="k-schema__c--num">Cost</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="k-schema__row">
                  <td>{agoOf(e.at)}</td>
                  <td className="k-schema__c-name s-usage__what" data-trunc><span className="s-usage__swatch" style={{ background: STAGE[e.stage].color }} />{e.label}</td>
                  <td>{e.tokensKnown ? modelName(e.model) : '—'}</td>
                  <td className="k-schema__c--num">{tokens(e.input, e.tokensKnown)}</td>
                  <td className="k-schema__c--num">{tokens(e.output, e.tokensKnown)}</td>
                  <td className="k-schema__c--num k-schema__c-name">{usd(e.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {u.entries.length > PAGE && (
        <button type="button" className="k-btn k-btn--ghost k-btn--sm s-usage__more" onClick={() => setAll((v) => !v)}>
          <span className="k-btn__label">{all ? 'Show the latest only' : `Show all ${u.entries.length} calls`}</span>
        </button>
      )}
    </div>
  );
}

function Totals({ title, icon, first, rows, whole }: { title: string; icon: string; first: string; rows: { key: string; name: string; color?: string; t: UsageTotals }[]; whole: number }) {
  return (
    <section className="k-schema" aria-label={title}>
      <header className="k-schema__head"><Icon name={icon} /><h3 className="k-schema__name">{title}</h3></header>
      <div className="k-schema__scroll">
        <table className="k-schema__table">
          <thead><tr><th scope="col" className="s-usage__what">{first}</th><th scope="col" className="k-schema__c--num">Cost</th><th scope="col" className="k-schema__c--num">Share</th><th scope="col" className="k-schema__c--num">Input</th><th scope="col" className="k-schema__c--num">Output</th><th scope="col" className="k-schema__c--num">Cache read</th><th scope="col" className="k-schema__c--num">Cache write</th><th scope="col" className="k-schema__c--num">Calls</th></tr></thead>
          <tbody>
            {rows.map(({ key, name, color, t }) => (
              <tr key={key} className="k-schema__row">
                <td className="k-schema__c-name s-usage__what" data-trunc>{color && <span className="s-usage__swatch" style={{ background: color }} />}{name}</td>
                <td className="k-schema__c--num k-schema__c-name">{usd(t.costUsd)}</td>
                <td className="k-schema__c--num">{pct(t.costUsd, whole)}%</td>
                <td className="k-schema__c--num">{tokens(t.input, !!t.known)}</td>
                <td className="k-schema__c--num">{tokens(t.output, !!t.known)}</td>
                <td className="k-schema__c--num">{tokens(t.cacheRead, !!t.known)}</td>
                <td className="k-schema__c--num">{tokens(t.cacheWrite, !!t.known)}</td>
                <td className="k-schema__c--num">{t.calls}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
