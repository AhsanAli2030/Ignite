'use client';

/**
 * The spec beside the map in Technical (technical-plan.html; studio/design/screens/assets/plan-spec.js): the plan's files in
 * Kiln's SpecDoc (markdown) and CodeBlock (JSON), every file one click away in SpecDoc's own list, every version of them in its
 * picker, and Compare for what a version changed (use-spec-doc.ts holds which one is read). The map is the navigator:
 * `pick(key)` opens a page's module or the data model for a record, and says by `onOpen` when it found a file to show.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import type { MapData } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSwap } from '@/components/kiln/use-swap';
import { JsonDiffView } from '@/components/studio/spec/json-diff';
import { JsonView, prettyJson } from '@/components/studio/spec/json-view';
import { MarkdownView } from '@/components/studio/spec/markdown-view';
import { useListbox } from '@/components/studio/spec/use-listbox';
import { useSpecDoc } from '@/components/studio/spec/use-spec-doc';
import { VersionPick } from '@/components/studio/spec/version-pick';
import { addedLines } from '@/lib/studio/spec/diff';

export type SpecPick = { pick: (key: string) => void };

/** Where a press on the map opens: a file, and (a JSON one) the line its piece starts at, found in the file's lines once it is read (-1: not there). */
type Open = { path: string; find?: (lines: string[]) => number };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** A canvas id as the map's (a Brief's screen is its node by its key in kebab, a workflow its file). */
const kebabOf = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** What each well-known file holds, beside its name in the list (plan-spec.js HOLDS). */
const HOLDS: Record<string, string> = {
  'README.md': 'The folder', 'SPEC.md': 'Roles, lifecycle, rules', 'data-model.md': 'Every table', 'access.md': 'Who opens what', 'flows.md': 'Journeys',
  'design.md': 'The look', 'elements.md': 'Kit parts and gaps', 'screens.json': 'Pages and paths',
  'look.json': 'The look', 'proof.json': 'What was left out', 'seed/catalog.json': 'Example rows', 'seed/names.json': 'Example names', 'seed/users.json': 'Example people',
};
const holds = (path: string) => HOLDS[path] ?? (path.endsWith('.manifest.json') ? 'The manifest' : path.endsWith('.workflow.json') ? 'A lifecycle' : '');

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
function Files({ files, sel, onPick }: { files: string[]; sel: string | null; onPick: (p: string) => void }) {
  const { open, btn, menu, close, toggle, wrapper, menuProps } = useListbox('s-plan-files');
  return (
    <div className="k-specdoc__pick k-specdoc__pick--head s-plan-files" {...wrapper}>
      <button ref={btn} type="button" className="k-iconbtn" aria-haspopup="listbox" aria-expanded={open} aria-label="All files" {...tip('All files')} onClick={toggle}><Icon name="files" /></button>
      <div ref={menu} className="k-specdoc__menu k-specdoc__menu--scroll k-specdoc__menu--wide" role="listbox" aria-label="Files" {...menuProps}>
        {files.map((p) => (
          <button key={p} type="button" className="k-specdoc__opt" role="option" aria-selected={p === sel} onClick={(e) => { close(e.detail === 0); onPick(p); }}>
            <Icon name="check" size="sm" /><span className="k-specdoc__opt-t" data-trunc>{p.split('/').pop()}</span><span className="k-specdoc__opt-w">{holds(p)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Copy: `text` null when there is no file to copy (the body says why in a sentence): then it is off, and says so. */
function Copy({ text }: { text: string | null }) {
  const [copied, setCopied] = useState(false);
  const [shown, swapping] = useSwap(copied);
  const copy = () => {
    if (copied || text === null) return;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return <button type="button" className="k-iconbtn k-code__copy" aria-label="Copy" {...tip(text === null ? 'Nothing to copy' : shown ? 'Copied' : 'Copy')} aria-disabled={text === null ? true : undefined} data-swapping={swapping ? '' : undefined} onClick={copy}><Icon name={shown ? 'check' : 'copy'} /></button>;
}

/** One sentence in the place of a file (it is not in this version, or it did not load): in a document's own column, or in a code block's body. */
const Say = ({ text, doc }: { text: string; doc?: boolean }) => (doc ? <article className="k-specdoc__doc"><p className="k-specdoc__p">{text}</p></article> : <p className="s-plan-say">{text}</p>);

export function PlanSpecPanel({ slug, data, ref, onOpen }: { slug: string; data: MapData; ref?: Ref<SpecPick>; onOpen?: () => void }) {
  const doc = useSpecDoc(slug);
  const { files, path, body: view, busy, empty, viewing, choose } = doc;
  const scroll = useRef<HTMLDivElement>(null);
  const root = `specs/${slug}/`;

  // a piece of the map or of the canvas → its file (plan-spec.js `pick`): a page its module (by its id, else its name), Sign in (and the sign-in tables)
  // the access file, a record or a table the data model, a workflow (a state, a move of it) its lifecycle, the look its file, the demo rows and people theirs.
  // A folder with no such documents (a real build writes the plan, the manifest, the look and the demo data) opens the plan's screens.json at the page or
  // the area, and the manifest at the table's model, the workflow or its sign-in settings.
  const fileOf = useCallback((key: string): Open | undefined => {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const node = data.nodes.find((n) => n.id === id) ?? data.nodes.find((n) => n.id === kebabOf(id)), name = node?.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const manifest = files.find((f) => f.endsWith('.manifest.json'));
    const line = (is: (l: string) => boolean): Open['find'] => (ls) => ls.findIndex(is) - 1;   // the line before the piece's own: the `{` it opens with
    const first = (...paths: string[]) => paths.find((p) => files.includes(p));
    const gate = (): Open | undefined => (files.includes('access.md') ? { path: 'access.md' } : manifest ? { path: manifest, find: line((l) => l.trim().startsWith('"signInPage"')) } : undefined);
    if (kind === 'rec' || kind === 'table') return files.includes('data-model.md') ? { path: 'data-model.md' } : manifest ? { path: manifest, find: line((l) => norm(/^\s*"model": "([^"]+)"/.exec(l)?.[1] ?? '-') === norm(id)) } : undefined;
    if (key === 'base') return gate();
    if (kind === 'flow' || kind === 'state' || kind === 'move') {
      const wf = id.split(':')[0], file = files.find((f) => f.endsWith('.workflow.json') && [wf, kebabOf(wf)].some((x) => f.endsWith(`/${x}.workflow.json`)));
      return file ? { path: file } : manifest ? { path: manifest, find: line((l) => l.trim().replace(/,$/, '') === `"name": "${wf}"`) } : undefined;
    }
    if (kind === 'look' || key === 'look') { const p = first('look.json', 'design.md'); return p ? { path: p } : undefined; }
    if (kind === 'demo' || key === 'counts') { const p = first('seed/catalog.json'); return p ? { path: p } : undefined; }
    if (kind === 'person') { const p = first('seed/users.json', 'seed/catalog.json'); return p ? { path: p } : undefined; }
    if (kind === 'area') return files.includes('screens.json') ? { path: 'screens.json', find: line((l) => l.trim().startsWith(`"${id}": {`)) } : undefined;
    if (kind !== 'node' && kind !== 'page') return undefined;
    if (node?.gate) return gate();
    const mod = files.find((f) => f.startsWith('modules/') && [id, name].some((x) => x && new RegExp(`(^|[-/])${x}\\.md$`).test(f)));
    return mod ? { path: mod } : files.includes('screens.json') ? { path: 'screens.json', find: line((l) => l.trim().replace(/,$/, '') === `"id": "${id}"`) } : undefined;
  }, [files, data]);
  const [at, setAt] = useState<Open | null>(null);   // where in the file the last press opens it, until the file is there to be read
  const open = useCallback((key: string) => {
    const found = fileOf(key);
    if (!found) return;
    choose(found.path);
    setAt(found);
    onOpen?.();
  }, [fileOf, choose, onOpen]);
  // a press on the map before the file list is read (the spec's reads begin when Technical first shows the spec): it is kept, and opens when the list is there
  const [early, setEarly] = useState<string | null>(null);
  useEffect(() => { if (early && files.length) { setEarly(null); open(early); } }, [early, files, open]);
  useImperativeHandle(ref, () => ({
    pick: (key) => { if (!files.length && empty === '') setEarly(key); else open(key); },
  }), [files, empty, open]);
  // another file opens at its top, and a JSON file read at a piece is scrolled to it after that: the piece's first line is the first in view (both before it is painted)
  useLayoutEffect(() => { scroll.current?.scrollTo({ top: 0 }); }, [path]);
  useLayoutEffect(() => {
    if (!at || at.path !== path || busy || !view) return;
    setAt(null);
    const i = view.kind === 'json' && !view.compare ? at.find?.(prettyJson(view.content).split('\n')) ?? -1 : -1;
    const box = scroll.current, line = i < 0 ? undefined : box?.querySelectorAll<HTMLElement>('.k-code__line')[i];
    if (box && line) box.scrollTop += line.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [at, path, busy, view]);
  const known = useRef(files);
  useLayoutEffect(() => { known.current = files; });
  const openLink = useCallback((p: string) => { if (known.current.includes(p)) choose(p); }, [choose]);
  const added = useMemo(() => (view?.kind === 'md' && view.compare ? addedLines(view.compare.diff) : undefined), [view]);

  // Until the panel has something to show (the reads of a slow API end after the swap, the panel's own dip is over) it is blank, in the pane's own surface; what it shows then
  // crosses to it by a fade over dur-base from wherever it is drawn (plan-view.css), never at full strength in the frame it comes. A file loading in place later is not an arrival.
  const ready = path ? !!view : !!empty;
  const [shown, setShown] = useState(ready);
  if (ready && !shown) setShown(true);
  const blank = !ready && !shown;
  const wrap = (children: ReactNode) => <div className="s-plan-doc" data-ready={!blank || undefined}>{children}</div>;
  if (!path || blank) return wrap(<div className="k-specdoc k-specdoc--flush"><div className="k-specdoc__empty"><span>{empty}</span></div></div>);
  const list = <Files files={files} sel={path} onPick={(p) => { setAt(null); choose(p); }} />;   // a file chosen from the list opens at its top, whatever a press was waiting for
  const picker = viewing === undefined ? null : <VersionPick versions={doc.versions} viewing={viewing} current={doc.current} titles={doc.titles} onPick={doc.pick} compare={doc.compare} />;

  if (path.endsWith('.json')) {
    const c = view?.kind === 'json' ? view.compare : null, lines = c && !c.diff.capped;
    return wrap(
      <figure className={`k-code k-code--flush${lines ? ' k-code--diff' : ''}`} data-doc>
        <div className="k-code__head">
          <Icon name={lines ? 'git-diff' : 'brackets-curly'} /><Path full={root + path} kind="code" />
          {c && <span className="k-code__stat k-num" {...tip(`${c.diff.added} added · ${c.diff.removed} removed`)}><span className="k-code__plus">+{c.diff.added}</span><span className="k-code__minus">−{c.diff.removed}</span></span>}
          {list}{picker}<Copy text={view?.kind === 'json' ? prettyJson(view.content) : null} />
        </div>
        <div ref={scroll} className="k-code__scroll" tabIndex={0} role="region" aria-label={path.split('/').pop()} aria-busy={busy || undefined}>
          {view?.kind === 'say' ? <Say text={view.text} />
            : view?.kind === 'json' ? (c?.diff.capped ? <Say text="This file changed throughout" /> : c ? <JsonDiffView diff={c.diff} /> : <JsonView content={view.content} />)
            : null}
        </div>
      </figure>
    );
  }
  const c = view?.kind === 'md' ? view.compare : null;
  return wrap(
    <div className="k-specdoc k-specdoc--flush k-specdoc--pane" data-doc {...(c ? { 'data-compare': '' } : {})}>
      <header className="k-specdoc__head"><Icon name="file-text" /><Path full={root + path} kind="specdoc" />{list}{picker}</header>
      <div className="k-specdoc__note" role="status">
        {c && (
          <>
            <Icon name="git-diff" size="sm" />
            {c.diff.added + c.diff.removed ? <><span className="k-specdoc__plus k-num">+{c.diff.added}</span><span className="k-specdoc__minus k-num">−{c.diff.removed}</span><span>since version {c.since}</span></> : <span>No changes since version {c.since}</span>}
            {c.diff.capped && <span>· This file changed throughout</span>}
          </>
        )}
      </div>
      <div ref={scroll} className="k-specdoc__body" aria-busy={busy || undefined}>
        {view?.kind === 'say' ? <Say text={view.text} doc /> : view?.kind === 'md' && <MarkdownView content={view.content} path={path} onOpen={openLink} added={added} />}
      </div>
    </div>
  );
}
