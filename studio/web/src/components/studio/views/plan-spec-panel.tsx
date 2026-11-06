'use client';

/**
 * The spec beside the map in Technical (technical-plan.html; studio/design/screens/assets/plan-spec.js): the plan's files in
 * Kiln's SpecDoc (markdown) and CodeBlock (JSON), every file one click away in SpecDoc's own list. The map is the navigator:
 * `pick(key)` opens a page's module or the data model for a record, and says whether it found one.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSwap } from '@/components/kiln/use-swap';
import type { MapData } from '@/components/studio/map/types';
import { JsonView, prettyJson } from '@/components/studio/spec/json-view';
import { MarkdownView } from '@/components/studio/spec/markdown-view';
import type { SpecNode } from '@/lib/mock/studio/schemas';
import { useSpec, useSpecFile } from '@/lib/studio/api';

export type SpecPick = { pick: (key: string) => boolean };

/** What each well-known file holds, beside its name in the list (plan-spec.js HOLDS). */
const HOLDS: Record<string, string> = {
  'README.md': 'The folder', 'SPEC.md': 'Roles, lifecycle, rules', 'data-model.md': 'Every table', 'access.md': 'Who opens what', 'flows.md': 'Journeys',
  'design.md': 'The look', 'elements.md': 'Kit parts and gaps', 'screens.json': 'Pages and paths',
};
const holds = (path: string) => HOLDS[path] ?? (path.endsWith('.manifest.json') ? 'The manifest' : path.endsWith('.workflow.json') ? 'A lifecycle' : '');

/** Every file path in the tree, in display order. */
const flatten = (nodes: SpecNode[]): string[] => nodes.flatMap((n) => (n.kind === 'dir' ? flatten(n.children ?? []) : [n.path]));

/** The folders, then the file: the folders give way first when the header is narrow; the whole path is the tooltip while cut. */
function Path({ full, kind }: { full: string; kind: 'specdoc' | 'code' }) {
  const el = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return;
    const fit = () => setCut([...e.querySelectorAll('[data-clip]')].some((c) => c.scrollWidth > c.clientWidth + 1));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(e);
    return () => ro.disconnect();
  }, [full]);
  const at = full.lastIndexOf('/') + 1;
  return (
    <span ref={el} className={`k-${kind}__path`} data-full={full} {...(cut ? tip(full) : {})}>
      <span className={`k-${kind}__dir`} data-clip>{full.slice(0, at)}&lrm;</span><span className={`k-${kind}__file`} data-clip>{full.slice(at)}</span>
    </span>
  );
}

/** SpecDoc's own list, listing the files. */
function Files({ files, sel, onPick }: { files: string[]; sel: string; onPick: (p: string) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    (menu.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? menu.current?.querySelector<HTMLElement>('button'))?.focus();
    const away = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.s-plan-files')) setOpen(false); };
    document.addEventListener('click', away);
    return () => document.removeEventListener('click', away);
  }, [open]);
  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    const all = [...(menu.current?.querySelectorAll<HTMLElement>('.k-specdoc__opt') ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(i + 1, all.length - 1)]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(i - 1, 0)]?.focus(); }
  };
  return (
    <div className="k-specdoc__pick s-plan-files" onKeyDown={onKey}>
      <button ref={btn} type="button" className="k-iconbtn" aria-haspopup="listbox" aria-expanded={open} aria-label="All files" {...tip('All files')} onClick={() => setOpen((o) => !o)}><Icon name="files" /></button>
      <div ref={menu} className="k-specdoc__menu" role="listbox" aria-label="Files" data-open={open ? '' : undefined}>
        {files.map((p) => (
          <button key={p} type="button" className="k-specdoc__opt" role="option" aria-selected={p === sel} onClick={() => { setOpen(false); onPick(p); btn.current?.focus(); }}>
            <Icon name="check" size="sm" /><span className="k-specdoc__opt-t" data-trunc>{p.split('/').pop()}</span><span className="k-specdoc__opt-w">{holds(p)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const [shown, swapping] = useSwap(copied);
  const copy = () => {
    if (copied) return;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return <button type="button" className="k-iconbtn k-code__copy" aria-label="Copy" {...tip(shown ? 'Copied' : 'Copy')} data-swapping={swapping ? '' : undefined} onClick={copy}><Icon name={shown ? 'check' : 'copy'} /></button>;
}

export function PlanSpecPanel({ slug, data, ref }: { slug: string; data: MapData; ref?: Ref<SpecPick> }) {
  const { data: spec, error } = useSpec(slug);
  const files = useMemo(() => (spec?.tree ? flatten(spec.tree) : []), [spec]);
  const [chosen, setChosen] = useState<string | null>(null);
  const sel = (chosen && files.includes(chosen) ? chosen : null) ?? files.find((f) => f.startsWith('modules/')) ?? files.find((f) => f === 'README.md') ?? files[0] ?? null;
  const file = useSpecFile(slug, sel);
  const body = useRef<HTMLDivElement>(null);
  const root = `specs/${slug}/`;

  // a piece of the map → its file (plan-spec.js `pick`): a page its module (by its id, else its name), Sign in the access
  // file, a record the data model
  useImperativeHandle(ref, () => ({
    pick: (key) => {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      const node = data.nodes.find((n) => n.id === id), name = node?.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const path = kind === 'rec' ? files.find((f) => f === 'data-model.md')
        : kind !== 'node' ? undefined
        : node?.gate ? files.find((f) => f === 'access.md')
        : files.find((f) => f.startsWith('modules/') && [id, name].some((x) => x && new RegExp(`(^|[-/])${x}\\.md$`).test(f)));
      if (path) setChosen(path);
      return !!path;
    },
  }), [files, data]);
  const known = useRef(files);
  useLayoutEffect(() => { known.current = files; });
  const openLink = useCallback((path: string) => { if (known.current.includes(path)) setChosen(path); }, []);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [sel]);

  if (!sel) {
    return <div className="k-specdoc"><div className="k-specdoc__empty"><span>{error ? 'The spec didn’t load.' : spec ? 'No spec yet' : ''}</span></div></div>;
  }
  const content = file.data?.content ?? '';
  const list = <Files files={files} sel={sel} onPick={setChosen} />;
  if (sel.endsWith('.json')) {
    return (
      <figure className="k-code" data-doc>
        <div className="k-code__head"><Icon name="brackets-curly" /><Path full={root + sel} kind="code" />{list}<Copy text={prettyJson(content)} /></div>
        <div ref={body} className="k-code__scroll" tabIndex={0} role="region" aria-label={sel.split('/').pop()}>{file.data && <JsonView content={content} />}</div>
      </figure>
    );
  }
  return (
    <div className="k-specdoc" data-doc>
      <header className="k-specdoc__head"><Icon name="file-text" /><Path full={root + sel} kind="specdoc" />{list}</header>
      <div ref={body} className="k-specdoc__body">
        {file.error ? <p className="k-specdoc__p">This file didn’t open.</p> : file.data && <MarkdownView content={content} path={sel} onOpen={openLink} />}
      </div>
    </div>
  );
}
