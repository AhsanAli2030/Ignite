'use client';

/**
 * The brief as a document you write in (Kiln BriefPanel / BriefPiece / Mention / LintNote, `Kiln.write`): no editor, no Save.
 * Each sentence is text you click into. Leaving a changed one hands it to Studio, by what it is:
 *  - a sentence that is one field of the Brief (`bind`: the one line, a rule, …) patches that field;
 *  - any other sentence, or a new one ("Add a detail"), is an edit (`editBrief`): Studio reads the words as a change to the
 *    brief and records it. It is not an answer, so the open question stays open and nothing joins the thread;
 *  - a sentence emptied or joined away is removed from the Brief (a bound one) or Studio is told to take it out (an edit).
 * Lint findings are notes under their section; "Ask me about it" asks Studio for a question about the finding, in the conversation
 * (after the open question, when one is open). `readOnly`: the brief is shown, not written in (no Kiln.write, no Add rows, no asking).
 * What Studio changes is tinted when the page is rebuilt, and said once in a polite live region beside the document.
 * `ghost`: the brief with the answer being pointed at applied; its sentences the page does not have are drawn dashed, `aria-hidden`, where they would land,
 * outside what Kiln.write edits, and are taken away with the preview.
 *
 * Kiln.write mutates the DOM it is mounted on, so React sets the document's HTML once per "build" (a keyed element) and never
 * reconciles inside it. A build is made when the Brief changed under the person; the person's own changes are already on the
 * page, so they don't rebuild it, and nothing is rebuilt while a sentence has focus.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BRIEF_UNSAVED, INTERVIEW_READ_FAILED, PROJECT_ARCHIVED, REMOVE_CONFLICT, itemText, type BriefPatch, type InterviewEvent, type LintItem } from 'studio-shared';
import { toast } from '@/components/kiln/toast';
import { useKilnWrite } from '@/hooks/use-kiln-write';
import { StudioError, keys, sendAnswer, usePatchBrief } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import { serial } from '@/lib/studio/serial';
import { readEdit, type EditOutcome } from '@/components/studio/thread/read-edit';
import { unsentKey, writeList } from '@/lib/use-kept-words';
import { docModel, type AnyBrief, type DocModel } from '@/lib/studio/brief/doc-model';
import { plainOf, type DocSentence } from '@/lib/studio/brief/sentences';
import './brief-doc.css';

/* ---------------- markup ---------------- */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const glyph = (name: string, cls?: string) => window.Kiln.icon(name, cls);
const PLACEHOLDER = 'Write a detail, or @ to mention';
/** How long after a sentence failed to go that a read of Studio answering sends it again (the reads poll every 2 to 4 s; a part up while the rest is down would send it at every one). */
const RETRY_AFTER = 5000;

type PieceIn = Pick<DocSentence, 'id' | 'text' | 'bind' | 'tech'>;
/** A BriefPiece: the sentence is where you write it. `plain`: words as they are (the name, the one line), not markup. */
function piece(s: PieceIn, label: string, o: { single?: boolean; plain?: boolean; cls?: string; placeholder?: string; readOnly?: boolean } = {}) {
  const tag = o.single ? 'span' : 'p';
  const attrs = o.single ? ` data-single${o.placeholder ? ` data-placeholder="${esc(o.placeholder)}"` : ''}` : ` aria-multiline="true" data-placeholder="${PLACEHOLDER}"`;
  const tech = s.tech?.length ? `<span class="s-brief-tech" contenteditable="false">${s.tech.map(([k, v]) => `<span>${esc(k)}</span><span data-trunc>${esc(v)}</span>`).join('')}</span>` : '';
  return `<div class="k-briefpiece${o.cls ? ` ${o.cls}` : ''}" data-state="written" data-line="${esc(s.id)}"${s.bind ? ` data-bind="${s.bind}"` : ''}>` +
    `<${tag} class="k-briefpiece__text" contenteditable="${o.readOnly ? 'false' : 'true'}" spellcheck="true" role="textbox" aria-label="${esc(label)}"${o.readOnly ? ' aria-readonly="true"' : ''}${attrs}>${o.plain ? esc(s.text) : window.Kiln.write.render(s.text)}</${tag}>${tech}</div>`;
}

/** A LintNote: blocking stops the plan and says so; advice is quieter. */
function note({ level, message }: LintItem, readOnly?: boolean) {
  const blocking = level === 'blocking';
  return `<div class="k-lintnote k-lintnote--${level}" role="note" data-text="${esc(message)}">${glyph(blocking ? 'warning-octagon' : 'warning')}` +
    `<div class="k-lintnote__text"><span class="k-sr">${blocking ? 'Blocks planning: ' : 'Advice: '}</span>${esc(message)}</div>` +
    (readOnly ? '' : blocking
      ? '<button type="button" class="k-btn k-btn--secondary k-btn--sm k-lintnote__act" data-ask-lint><span class="k-btn__label">Ask me about it</span></button>'
      : `<button type="button" class="k-iconbtn k-iconbtn--xs k-lintnote__act" aria-label="Ask me about it" data-tip="Ask me about it" data-ask-lint>${glyph('chat-circle')}</button>`) +
    '</div>';
}

/** The whole document. A section shows when it has a sentence or a note, and each has its Add row right after its list (Kiln.write's contract). */
function docHtml(m: DocModel, b: AnyBrief, sentences: DocSentence[], readOnly: boolean) {
  const notes: Record<string, LintItem[]> = {};
  for (const i of m.lint(b)) (notes[m.lintGroup[i.section] ?? m.groups[0][0]] ??= []).push(i);
  const sections = m.groups.map(([key, title]) => {
    const pieces = sentences.filter((s) => s.group === key), here = notes[key] ?? [];
    if (!pieces.length && !here.length) return '';
    return `<section class="s-brief-group" data-group="${key}"><h3 class="s-brief-h"><span>${title}</span></h3>` +
      `<div class="s-brief-lines" data-brief-lines>${pieces.map((s) => piece(s, title, { readOnly })).join('')}</div>` +
      (readOnly ? '' : `<button type="button" class="k-briefadd s-brief-add">${glyph('plus', 'k-i--sm')}<span>Add a detail</span></button>`) +
      (here.length ? `<div class="s-brief-notes">${here.map((n) => note(n, readOnly)).join('')}</div>` : '') + '</section>';
  }).join('');
  const one = sentences.find((s) => s.group === 'intro') ?? { id: 'oneLiner', text: '', bind: m.oneLiner };
  return `<div class="k-briefpanel__intro"><h1 class="k-briefpanel__name">${piece({ id: 'name', ...m.name(b) }, 'Name', { single: true, plain: true, cls: 'k-briefpiece--name', readOnly })}</h1>` +
    `<div class="k-briefpanel__lede">${piece(one, 'One line', { single: true, plain: true, cls: 'k-briefpiece--lede', placeholder: 'One line about it', readOnly })}</div></div>${sections}`;
}

/* ---------------- helpers ---------------- */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const valueAt = (b: AnyBrief, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], b);
/** The words of a piece, as written. */
const wordsIn = (piece: HTMLElement) => squash(piece.querySelector('.k-briefpiece__text')?.textContent ?? '');
/** What a piece names: its mentions' refs, once each, in order (the lanes and nodes they light on the map). */
export const refsIn = (piece: HTMLElement) => [...new Set([...piece.querySelectorAll<HTMLElement>('.k-briefpiece__text .k-mention')].map((m) => m.dataset.ref!))];

/** Runs `fn` when focus is not in `el`: now, or a beat after the person leaves it (so what they left has been read first). Returns what cancels it. */
function whenIdle(el: HTMLElement | null, fn: () => void): (() => void) | undefined {
  if (!el?.contains(document.activeElement)) return void fn();
  let t = 0;
  const cancel = () => { clearTimeout(t); el.removeEventListener('focusout', check); };
  const check = () => { clearTimeout(t); t = window.setTimeout(() => { if (!el.contains(document.activeElement)) { cancel(); fn(); } }, 150); };
  el.addEventListener('focusout', check);
  return cancel;
}

/** Errors are one plain sentence: the API's own words are for the logs, not the person. */
const SAVE_FAILED = 'That change didn’t save.';

/** The words of every item of a list of the Brief, as one string to compare. */
const wordsOf = (b: AnyBrief, list: string) => JSON.stringify(((b as unknown as Record<string, unknown[]>)[list] ?? []).map(itemText));

type Registry = Map<string, { bind?: string; plain: string }>;

export type BriefDocProps = {
  /** Key the component by it: one document per project. */
  slug: string;
  /** An app's Brief or a website's: the sentences, the sections and the patches are its own. */
  kind?: 'APP' | 'SITE';
  brief: { data: AnyBrief };
  /** The brief as a previewed answer would leave it (see above): shown only as dashed sentences; null for none. */
  ghost?: AnyBrief | null;
  /** A changed sentence was left and Studio has it. Its mentions (`refsIn`) are what it names. */
  onRead?: (piece: HTMLElement) => void;
  /** The interview's events for words sent to Studio: a question's reply streams into the thread; an edit's patches and `edit.done` end here. */
  onEvents?: (event: InterviewEvent) => void;
  /** A question for Studio ("Ask me about it") goes through the host's interview (one turn at a time with the conversation's); without it, BriefDoc sends it. */
  ask?: (text: string) => Promise<unknown>;
  /**
   * Words written into the brief go through the host the same way: after any turn under way, and not an answer. Resolves how it ended
   * (read-edit.ts): when Studio did not record them (it failed, or found nothing in the words), the page is built again from the server so
   * it does not keep a sentence the brief does not have; when they never reached Studio (`unsent`) the sentence stays on the page, marked as
   * not saved, and is sent again when the browser is online. Without a host, BriefDoc sends them.
   */
  edit?: (text: string) => Promise<EditOutcome>;
  /** A sentence that did not save is given here (the host's composer), so the words the person wrote are not lost with the page that goes back to the server's. */
  keep?: (text: string) => void;
  /** The open question's id: "Ask me about it" waits until it is answered. */
  asking?: string | null;
  /** The brief can't be changed now: shown, not written in. */
  readOnly?: boolean;
  /** The sentence Studio wrote last, as the page is rebuilt with what it changed (the view follows it). */
  onWrote?: (sentence: HTMLElement) => void;
};

export function BriefDoc({ slug, kind = 'APP', brief, ghost = null, onRead, onEvents, ask: host, edit: hostEdit, keep, asking = null, readOnly = false, onWrote }: BriefDocProps) {
  const qc = useQueryClient();
  const m = docModel(kind);
  const patchBrief = usePatchBrief<AnyBrief>(slug);
  const ref = useRef<HTMLElement>(null);
  const latest = useRef(brief.data);      // the Brief as the server has it
  const seen = useRef(brief.data);        // what the page shows: the last build, and the person's own changes since
  const reg = useRef<Registry>(new Map());   // the sentences of the build: which field each is, and its words
  const gone = useRef(new Set<string>()); // the ones already taken out since the build
  const fresh = useRef(0);
  const [run] = useState(serial);   // words sent to Studio go one after another
  const pending = useRef<(() => void) | undefined>(undefined);
  const held = useRef<{ text: string; after: string }[]>([]);   // "Ask me about it" while a question is open
  const [said, setSaid] = useState('');
  const unsentNote = useId();   // the sentence that says what "Not saved yet" means: the unsent text is described by it
  const tried = useRef(0);   // when a sentence last failed to go: a read that answers retries it, but not at every poll
  const unsent = useRef<{ text: string; el: HTMLElement }[]>([]);   // sentences that never reached Studio: they stay where they were written, marked, and go when it is back

  const build = (data: AnyBrief, n: number, ro = readOnly) => {
    const sentences = m.sentences(data, 'technical');
    return { data, ro, html: docHtml(m, data, sentences, ro), reg: new Map(sentences.map((s) => [s.id, { bind: s.bind, plain: plainOf(s.text) }])) as Registry, n };
  };
  const [shown, setShown] = useState(() => build(brief.data, 0));
  useLayoutEffect(() => {   // the page is the build; what it changed from the page before is Studio's, tinted and said once
    const page = reg.current;
    seen.current = shown.data;
    reg.current = new Map([...shown.reg].map(([id, s]) => [id, { ...s }]));
    gone.current.clear();
    if (!shown.n) return;
    const changed = [...shown.reg].filter(([id, s]) => page.get(id)?.plain !== s.plain);
    const els: HTMLElement[] = [];
    for (const [id] of changed) {
      const el = ref.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"] > .k-briefpiece__text`);
      if (!el) continue;
      el.classList.add('is-fresh');
      if (!page.has(id)) { el.classList.add('is-entering'); el.addEventListener('animationend', () => el.classList.remove('is-entering'), { once: true }); }
      els.push(el);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => els.forEach((el) => el.classList.remove('is-fresh'))));   // the tint fades over dur-highlight
    if (changed.length) setSaid(changed.map(([, s]) => s.plain).join(' '));
    if (els.length) onWrote?.(els[els.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page is the build: what it tells of the sentence is told once per build
  }, [shown]);
  useLayoutEffect(() => {   // a previewed answer's sentences, dashed, where they would land (interview-v2's `ghostLine`)
    const root = ref.current;
    if (!root || !ghost) return;
    const have = new Map(m.sentences(shown.data, 'technical').map((x) => [x.id, plainOf(x.text)]));
    const made: HTMLElement[] = [], groups = new Map<string, HTMLElement>();
    const lineOf = (group: string, title: string) => {
      const there = root.querySelector<HTMLElement>(`[data-group="${group}"] [data-brief-lines]`) ?? groups.get(group);
      if (there) return there;
      const section = document.createElement('section');   // a heading shows only with something under it: this group has nothing yet, so the preview brings it, before the next one there is
      section.className = 's-brief-group s-brief-ghost';
      section.setAttribute('aria-hidden', 'true');
      section.innerHTML = `<h3 class="s-brief-h"><span>${esc(title)}</span></h3><div class="s-brief-lines"></div>`;
      const after = m.groups.slice(m.groups.findIndex(([k]) => k === group) + 1).map(([k]) => root.querySelector(`[data-group="${k}"]`)).find(Boolean);
      root.insertBefore(section, after ?? null);
      made.push(section);
      groups.set(group, section.lastElementChild as HTMLElement);
      return section.lastElementChild as HTMLElement;
    };
    for (const x of m.sentences(ghost, 'technical')) {
      const title = m.groups.find(([k]) => k === x.group)?.[1], words = plainOf(x.text);
      if (!title || have.get(x.id) === words) continue;
      const el = document.createElement('div');
      el.className = 'k-briefpiece s-brief-ghost';
      el.dataset.state = 'raw';
      el.dataset.ask = 'now';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `<div class="k-briefpiece__raw"><span class="k-briefpiece__what">${esc(words)}</span></div>`;
      const old = root.querySelector(`[data-line="${CSS.escape(x.id)}"]`);   // the same sentence in other words follows the one it would replace
      if (old) old.after(el); else lineOf(x.group, title).append(el);
      made.push(el);
    }
    return () => made.forEach((el) => el.remove());
  }, [ghost, shown, m]);
  const things = useMemo(() => m.things(shown.data), [shown, m]);
  // one object per build: React 19 sets innerHTML again whenever this prop is a new object, even with the same string
  const inner = useMemo(() => ({ __html: shown.html }), [shown]);
  const rebuild = () => { if (unsent.current.some((u) => u.el.isConnected)) return; const data = latest.current; setShown((s) => build(data, s.n + 1)); };   // a sentence that is not saved yet is not built away
  const later = (fn: () => void) => { pending.current?.(); pending.current = whenIdle(ref.current, fn); };
  useEffect(() => { if (shown.ro !== readOnly) later(rebuild); });   // the project moved in or out of a read-only status

  useEffect(() => () => pending.current?.(), []);
  useEffect(() => {   // the Brief changed: if it is not just the person's own words, build it again once they are not writing
    latest.current = brief.data;
    if (same(brief.data, seen.current)) pending.current?.();
    else later(rebuild);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `later` and `rebuild` only read refs
  }, [brief.data]);

  /* ---- to Studio: one request at a time, in the order the person did things; every failure is one plain sentence ---- */
  // a job that breaks says so once and puts the page back to the server's: the jobs after it still go
  const queue = (job: () => Promise<void>) => run(job, () => { toast.error(SAVE_FAILED); later(rebuild); });
  const ask = (text: string) => queue(async () => {
    if (host) { await host(text); return; }
    try {
      for await (const e of sendAnswer(slug, text)) {
        if (e.type === 'error') toast.error(e.code === 'unsaved' ? BRIEF_UNSAVED : INTERVIEW_READ_FAILED);
        onEvents?.(e);
      }
    } catch (e) {
      toast.error(actionFailed(e, INTERVIEW_READ_FAILED));
    }
    for (const k of [keys.brief(slug), keys.messages(slug), keys.project(slug)]) qc.invalidateQueries({ queryKey: k });
  });
  /**
   * Words written into the brief, read by Studio as a change to it (not an answer: no thread line, the open question stays open). When
   * Studio did not record them, the page is built again from the brief as the server has it, once the person is not writing: the
   * sentence they wrote is not in the brief, and the page does not keep showing it as if it were.
   */
  const edit = (text: string, el?: HTMLElement) => queue(async () => {
    const outcome = hostEdit ? await hostEdit(text) : await readEdit(qc, slug, text, (e) => onEvents?.(e));
    if (outcome === 'recorded') return;
    if (outcome === 'unsent' && el?.isConnected && !text.startsWith('Take out: ')) { hold(text, el); return; }
    const server = qc.getQueryData<{ data: AnyBrief }>(keys.brief(slug))?.data;
    if (server) latest.current = server;
    later(rebuild);
  });
  /** A sentence that did not reach Studio: marked as not saved, kept in storage too (a reload brings it back to the composer), sent again by `resend`. */
  const hold = (text: string, el: HTMLElement) => {
    el.dataset.unsent = '';
    el.querySelector('.k-briefpiece__text')?.setAttribute('aria-describedby', unsentNote);
    unsent.current = [...unsent.current.filter((u) => u.el !== el), { text, el }];
    writeList(unsentKey(slug), unsent.current.map((u) => u.text));
    tried.current = Date.now();
  };
  const release = (el: HTMLElement) => {
    delete el.dataset.unsent;
    el.querySelector('.k-briefpiece__text')?.removeAttribute('aria-describedby');
    unsent.current = unsent.current.filter((u) => u.el !== el);
    writeList(unsentKey(slug), unsent.current.map((u) => u.text));
  };
  const resend = () => {
    tried.current = Date.now();
    const list = unsent.current;
    list.forEach((u) => release(u.el));
    list.forEach((u) => edit(u.text, u.el));   // still no answer: it is held again, once
  };
  const again = useRef(resend);
  useLayoutEffect(() => { again.current = resend; });
  const giving = useRef(keep);
  useLayoutEffect(() => { giving.current = keep; });
  useEffect(() => {
    const online = () => again.current();
    window.addEventListener('online', online);
    // Studio can be down while the browser is online (no `online` event comes), or be back before any read of it failed: a read of it that is answered is
    // "it is back" too, so the sentence goes with the next one (not within RETRY_AFTER of the last try: a read of one part answering is a sign, not a promise)
    const back = qc.getQueryCache().subscribe((e) => {
      if (e.type === 'updated' && e.action.type === 'success' && e.query.queryKey[0] === 'studio' && unsent.current.length && Date.now() - tried.current >= RETRY_AFTER) again.current();
    });
    return () => {
      window.removeEventListener('online', online);
      back();
      for (const u of unsent.current) giving.current?.(u.text);   // the view closes with a sentence unsent: its words go to the composer
      unsent.current = [];
      writeList(unsentKey(slug), []);
    };
  }, [slug, qc]);
  /**
   * Saves `patches` when their turn comes. A failure puts the page back to what the server has and says so in one sentence.
   * `list` is the list a removal took an item out of: the server answers 409 when the words are no longer in it.
   */
  const save = (patches: BriefPatch[], list?: string) => queue(async () => {
    try {
      await patchBrief.mutateAsync({ patches });
    } catch (e) {
      const archived = e instanceof StudioError && e.status === 409 && e.message === PROJECT_ARCHIVED;   // archived in another tab while this one was open: say so, and go read-only now
      if (list && e instanceof StudioError && e.status === 409 && !archived) return conflicted(list);
      toast.error(archived ? PROJECT_ARCHIVED : SAVE_FAILED);
      if (archived) void qc.invalidateQueries({ queryKey: keys.project(slug) });
      for (const p of patches) if ('value' in p && typeof p.value === 'string' && p.value.trim()) keep?.(p.value);   // the sentence as the person left it: the page goes back to the server's, so their words go to the composer
      later(rebuild);
    }
  });
  /**
   * A removal found nothing (409): Studio changed that sentence, or it was already taken out. The page is built again from the
   * Brief as the server has it now. It says so when that is not the list the page shows: if it is (a double submit, or the
   * sentence went first elsewhere) the person got what they asked for, and there is nothing to tell.
   */
  const conflicted = async (list: string) => {
    const key = keys.brief(slug);
    await qc.refetchQueries({ queryKey: key, exact: true });
    const server = qc.getQueryData<{ data: AnyBrief }>(key)?.data;
    if (qc.getQueryState(key)?.status === 'error' || !server) toast.error(SAVE_FAILED);   // the server could not be read: nothing is known
    else if (wordsOf(server, list) !== wordsOf(seen.current, list)) toast.error(REMOVE_CONFLICT);
    if (server) latest.current = server;
    later(rebuild);
  };
  const change = (patches: BriefPatch[]) => {
    try { seen.current = patches.reduce((b, p) => m.apply(b, p), seen.current); } catch { toast.error(SAVE_FAILED); return later(rebuild); }
    save(patches);
  };
  /** After an item came out of a list, the sentences after it are one place up. */
  const shift = (list: string, at: number) => {
    const down = (b: string) => b.replace(new RegExp(`^${list}\\.(\\d+)`), (all, i: string) => (+i > at ? `${list}.${+i - 1}` : all));
    ref.current?.querySelectorAll<HTMLElement>(`[data-bind^="${list}."]`).forEach((p) => { p.dataset.bind = down(p.dataset.bind!); });
    reg.current.forEach((r) => { if (r.bind) r.bind = down(r.bind); });
  };
  /**
   * A bound sentence went. A list item (a rule, an open question) is taken out by one request that names it by its words: the
   * server finds it where it is now, so Studio's changes in the meantime stay and nothing is read first.
   */
  const drop = (bind: string, was: string) => {
    const item = m.items.exec(bind);
    if (!item) return change([{ path: bind, value: '' }]);
    const [, list, at] = item;
    const page = structuredClone(seen.current) as unknown as Record<string, unknown[]>;
    page[list].splice(+at, 1);
    seen.current = page as unknown as AnyBrief;
    shift(list, +at);
    save([{ op: 'remove', path: `${list}.${at}`, match: was }], list);
  };
  /** Sentences of the build that are no longer on the page went (emptied, or joined into the one above). */
  const reconcile = () => {
    const el = ref.current;
    if (!el) return;
    const text = squash(el.textContent ?? '');
    for (const [id, s] of reg.current) {
      if (gone.current.has(id) || el.querySelector(`[data-line="${CSS.escape(id)}"]`)) continue;
      gone.current.add(id);
      if (s.bind) drop(s.bind, s.plain);
      else if (!text.includes(squash(s.plain))) edit(`Take out: ${s.plain}`);   // words that moved into another sentence are not gone
    }
  };

  useKilnWrite(ref, {
    things,
    make: (lines) => piece({ id: `new${++fresh.current}`, text: '' }, m.groups.find(([k]) => k === lines.closest<HTMLElement>('[data-group]')?.dataset.group)?.[1] ?? 'Sentence'),
    leave: (el) => {
      onRead?.(el);
      const bind = el.dataset.bind, words = wordsIn(el);
      if (bind) {
        // an open question's label described its old words: it is made from the new ones until Studio words it again
        const label = /^openQuestions\.(\d+)\.text$/.exec(bind);
        if (words !== valueAt(seen.current, bind)) change([{ path: bind, value: words }, ...(label ? [{ path: `openQuestions.${label[1]}.label`, value: '' }] : [])]);
        const known = reg.current.get(el.dataset.line!);
        if (known) known.plain = words;   // what the server has for it now, to find it by if it goes
      }
      else if (words) { release(el); edit(words, el); }
      reconcile();
    },
    removed: (lines) => {
      const group = lines.closest('.s-brief-group');
      if (group && !lines.children.length && !group.querySelector('.k-lintnote')) group.remove();   // a heading shows only with something under it
      reconcile();
    },
  }, shown.ro ? null : shown.n);

  // the question that was open is answered: what waited for it goes to Studio now
  useEffect(() => {
    const due = held.current.filter((h) => h.after !== asking);
    held.current = held.current.filter((h) => h.after === asking);
    due.forEach((h) => ask(h.text));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ask` only queues
  }, [asking]);

  return (
    <>
      <article
        key={shown.n} ref={ref} className="s-brief-doc" data-readonly={shown.ro ? '' : undefined}
        onClick={(e) => {   // "Ask me about it": now, or after the open question
          const act = (e.target as HTMLElement).closest<HTMLElement>('[data-ask-lint]');
          if (!act || act.getAttribute('aria-disabled') === 'true') return;
          const text = act.closest<HTMLElement>('.k-lintnote')!.dataset.text!;
          if (asking) held.current.push({ text, after: asking }); else ask(text);
          act.setAttribute('aria-disabled', 'true');
          act.setAttribute('data-tip', asking ? 'I’ll ask after this one' : 'Asked in the conversation');
          if (act.classList.contains('k-btn')) window.Kiln.swap(act, `${glyph('check', 'k-i--sm')}Asked`);
          else { act.setAttribute('aria-label', 'Asked'); act.innerHTML = glyph('check'); }
        }}
        dangerouslySetInnerHTML={inner}
      />
      <p className="k-sr" aria-live="polite">{said}</p>
      <p className="k-sr" id={unsentNote} hidden>Not saved yet. It is sent again when Studio is back.</p>   {/* out of the tree and the tab order until a sentence names it by aria-describedby: a hidden element still gives its text to what describes itself with it */}
    </>
  );
}
