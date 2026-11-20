import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Project as ProjectRow } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { readStop } from './jobs/stop-reason';
import { DATA, SPECS } from './paths';
import { readSitePlan, siteSpecDir } from './site/site-disk';
import { readSpecModel } from './spec-disk';
import { REQUEST_LIMIT, resolveApp } from './target-app';
import { NOTES_MAX, askLabel, briefSchema, kebab, mapFromBrief, mapFromPlan, noteSchema, pascal, siteBriefSchema, targetSchema, type Brief, type MapNode, type Note, type Resolved, type ResolvedFile, type SiteBrief, type SitePlan, type Target } from './shared';

/** `shot` and `found` are the API's to set, never a sender's. */
const own = ({ shot, found, ...t }: Target): Target => t;

/** Why a target or a note failed its schema, for the log: where (the schema's keys and list positions, never what the sender wrote) and the schema's own message. */
const why = (i?: { path: PropertyKey[]; message: string }) => `${i?.path.map(String).join('.') || 'the whole'}: ${i?.message}`;

/**
 * A request's `target` (what the person pointed at), checked with `targetSchema`: undefined when none was sent or it is not a target
 * (dropped with a warning, and the request goes on: pointing never fails a request).
 */
export function readTarget(raw: unknown, warn: (m: string) => void): Target | undefined {
  if (raw === undefined || raw === null) return undefined;
  const t = targetSchema.safeParse(raw);
  if (!t.success) warn(`dropped a target that is not one: ${why(t.error.issues[0])}`);
  return t.success ? own(t.data) : undefined;
}

/**
 * A request's `notes`, each one checked alone with `noteSchema`: one that is not a note is dropped with a warning, the rest go on in order, at most `NOTES_MAX`.
 * Only the first `NOTES_MAX * 4` entries are looked at, so a body of thousands cannot flood the log.
 */
export function readNotes(raw: unknown, warn: (m: string) => void): Note[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, NOTES_MAX * 4).flatMap((x) => {
    const n = noteSchema.safeParse(x);
    if (!n.success) warn(`dropped a note that is not one: ${why(n.error.issues[0])}`);
    return n.success ? [{ ...n.data, target: own(n.data.target) }] : [];
  }).slice(0, NOTES_MAX);
}

/** A job's stored notes (a JSON column: an array when there are any). */
export const storedNotes = (v: unknown): Note[] => (Array.isArray(v) ? (v as Note[]) : []);

/** What a request pointed at, in a word, for the history a later change is told: the target's label, else how many notes. */
export function pointedLabel(j: { target?: unknown; notes?: unknown }): string | undefined {
  const n = storedNotes(j.notes).length;
  return (j.target as Target | null)?.label || (n ? `${n} note${n === 1 ? '' : 's'}` : undefined);
}

/* ---------- Studio's own pieces: a target, resolved against the project as it stands ---------- */

/** Everything a piece can be found in, read once: the brief, the plan (an app's on disk with its model, a website's), and the project's runs. */
export type Sources = {
  kind: 'APP' | 'SITE';
  slug: string;
  brief: Brief | SiteBrief | null;
  model: ReturnType<typeof readSpecModel>;
  sitePlan: SitePlan | null;
  /** A website's plan file as it is on disk, parsed and nothing more: its revision is of this, not of the schema-parsed `sitePlan` (a missing one: not known). */
  sitePlanRaw?: unknown;
  /** An app's manifest, as it is on disk (parsed and nothing more): its revision is of this, and a mark is found in its `frontend`. */
  manifest: unknown | null;
  jobs: { id: string; kind: string; status: string; phase: string | null; error: string | null; stop?: unknown }[];
};

const prop = (o: unknown, k: string): unknown => (o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? (o as Record<string, unknown>)[k] : undefined);
/** A place in the brief, by its dot path (`rules.2.text`). */
const get = (o: unknown, p: string): unknown => p.split('.').reduce(prop, o);
const fold = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().toLowerCase() : '');
/** The words are the piece's when one side holds the other: the pick cut them at 200, and a map card holds more than the name. */
const says = (said: unknown, text: string | undefined) => {
  const a = fold(said), b = fold(text);
  return !!a && !!b && (a.includes(b) || b.includes(a));
};
/** The item of a list the words are about: at `i` while its words are `text`, else the first whose words are (a position moves when an earlier item goes); -1 when none. */
const itemAt = (items: unknown, i: number, text: string | undefined, said: (x: any) => unknown[]): number => {
  if (!Array.isArray(items)) return -1;
  const is = (x: unknown) => x !== undefined && said(x).some((w) => says(w, text));
  return is(items[i]) ? i : items.findIndex(is);
};

const bare = (s: string) => s.trim().replace(/[\s.!?]+$/, '');
/** The sentences whose id is a position (`rule-2`): the brief's list, and the words each item shows (what the Brief writes of it; case is not compared). */
const LISTS = new Map<string, [list: string, said: (x: any) => string[]]>([
  ['open', ['openQuestions', (q) => [q.label?.trim() || askLabel(q.text), q.text]]],   // the map shows its label, the Brief its question
  ['rule', ['rules', (r) => [r.text]]],
  ['report', ['reports', (r) => [`${r.title} report${r.measures ? `: ${bare(r.measures)}` : ''}.`]]],
  ['notify', ['notifications', (n) => [`${/^when\b/i.test(n.when) ? bare(n.when) : `when ${bare(n.when)}`}, tell ${bare(n.to)}.`]]],
]);
/** The sentences that name a whole part of the brief, by id. */
const NAMED = {
  APP: { roles: 'roles', keeps: 'records', look: 'design' },
  SITE: { audience: 'site.audience', action: 'site.primaryAction', voice: 'voice', seo: 'seo', offerings: 'content.offerings', people: 'content.people', places: 'content.places', proof: 'content.proof', faqs: 'content.faqs', reach: 'contact', socials: 'contact.socials', look: 'design', style: 'design', motion: 'motion' },
};

/** A sentence of the brief: where it is, and what is there; undefined when it names nothing the brief has. `bind`: its field, when it is one. */
function line(src: Sources, id: string, bind: string | undefined, text: string | undefined): { path: string; value: unknown } | undefined {
  const b = src.brief;
  const at = (p: string) => (get(b, p) === undefined ? undefined : { path: p, value: get(b, p) });
  if (bind) {
    const m = /^(.+?)\.(\d+)\.(.+)$/.exec(bind);   // `rules.2.text` is a place in a list: believed only while the words there are the ones that were shown
    if (!m) return at(bind);
    const i = itemAt(get(b, m[1]), Number(m[2]), text, (x) => [get(x, m[3])]);
    return i < 0 ? undefined : at(`${m[1]}.${i}.${m[3]}`);
  }
  const named = prop(NAMED[src.kind], id);
  if (typeof named === 'string') return at(named);
  const [, head, key] = /^([a-z]+)-(.+)$/.exec(id) ?? [];
  const list = head ? LISTS.get(head) : undefined;
  if (list) {
    const i = itemAt(get(b, list[0]), Number(key), text, list[1]);
    return i < 0 ? undefined : at(`${list[0]}.${i}`);
  }
  const by = (l: string, f: (x: any) => boolean) => {
    const i = (get(b, l) as any[] | undefined)?.findIndex(f) ?? -1;
    return i < 0 ? undefined : at(`${l}.${i}`);
  };
  if (src.kind === 'APP') return head === 'role' ? by('roles', (r) => r.key === key) : head === 'flow' ? by('lifecycles', (l) => l.record === key) : head === 'screen' ? by('screens', (s) => kebab(s.key) === key) : undefined;
  return head === 'page' ? by('pages', (p) => p.key === key) : head === 'form' ? by('contact.forms', (f) => f.key === key) : undefined;
}

/** A record of an app by key: the brief's, with its model entity and the fields the plan has. */
function record(src: Sources, key: string | undefined) {
  const r = (src.brief as Brief).records.find((x) => x.key === key);
  const entity = r && src.model?.entities?.find((e: { model: string }) => e.model === pascal(r.label) || e.model === pascal(r.key));
  return r && { ...r, ...(entity ? { entity: { model: entity.model, fields: entity.fields } } : {}) };
}

/** A page of an app by the id the person saw: the plan's page, else the brief's screen (the Brief's ids are the screens' keys in kebab case); with its node on the map. */
function appPage(src: Sources, id: string): { node?: MapNode; data: unknown; rec?: string } | null {
  const b = src.brief as Brief, screens = src.model?.screens;
  const plan = screens?.auth?.landing && Array.isArray(screens.pages) ? { ...screens, pages: screens.pages.filter((x) => x && typeof x === 'object') } : null;   // a screens.json with no pages or no auth is not a plan: the brief's screen stands in, as when there is none; a page that is not an object is not a page
  const p = plan?.pages.find((x) => x.id === id), s = b.screens.find((x) => kebab(x.key) === id);
  if (!p && !s) return null;
  const node = (plan && p ? mapFromPlan(b, plan, src.model) : mapFromBrief(b)).nodes.find((n) => n.id === id);
  const entity = p && b.records.find((r) => pascal(r.label) === p.entity || pascal(r.key) === p.entity)?.key;
  const key = entity ?? node?.secs.find((x) => x.uses.length)?.uses[0], rec = record(src, key);
  return { node, rec: key, data: { ...(p ?? { id, title: s.title, path: `/${id}`, kind: s.kind, roles: s.roles, about: s.purpose }), ...(rec ? { record: rec } : {}) } };
}

/** A page of a website by key: the plan's, else the brief's. */
function sitePage(src: Sources, key: string) {
  const p = src.sitePlan?.pages.find((x) => x.key === key);
  if (p) return { key, path: p.path, title: p.title, seo: p.seo, sections: p.sections.map(({ id, kind, heading, intent }) => ({ id, kind, heading, intent })) };
  return (src.brief as SiteBrief).pages.find((x) => x.key === key);
}
const siteForm = (src: Sources, key: string) => (src.sitePlan?.forms ?? (src.brief as SiteBrief).contact.forms).find((f) => f.key === key);

const ASKING_WHY = 'This is the question Studio is asking now; it is not in the brief yet.';
const PART_WHY = 'The plan holds this page and no separate piece for this part: the part is drawn from the page’s kind and shows the records named. Make the change on the page.';

type Out = (kind: Resolved['kind'], data: unknown, exact?: boolean, why?: string) => Resolved;

/** `sec:<node>/<sid>` of an app: the Plan's step or action of a page, or a part of the page's sketch (a map pick's `s1`). The plan has no sections, so a part is the page plus the sketch's part. */
function appSection(src: Sources, ref: string, out: Out): Resolved | null {
  const slash = ref.indexOf('/'), page = slash < 0 ? null : appPage(src, ref.slice(0, slash)), sid = ref.slice(slash + 1);
  if (!page) return null;
  const step = /^step:(.+)$/.exec(sid), act = /^act:([^:]+):(.+)$/.exec(sid);
  if (step) {   // a transition of the workflow of the page's record (the zoom draws that one: the first record its sections name, else the page's own); action names repeat across records
    const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
    const machines = (src.model?.workflows ?? []).filter((w: any) => w.kind === 'stateMachine');
    const subjects = [page.node?.secs.find((x) => x.uses.length)?.uses[0], page.rec].filter(Boolean).map(norm);
    const own = subjects.map((k) => machines.find((w: any) => norm(w.subject ?? '') === k)).find(Boolean);   // a page with no workflow of its own falls back to the first that has the action
    const t = (own ? [own] : machines).flatMap((w: any) => (w.transitions ?? []).map((x: object) => ({ workflow: w.name ?? w.subject, ...x }))).find((x: any) => x.action === step[1]);
    return t ? out('part', { page: page.data, step: t }) : null;
  }
  const sec = page.node?.secs.find((s) => s.id === (act ? act[1] : sid));
  if (!sec) return null;
  const records = sec.uses.flatMap((k) => (src.brief as Brief).records.filter((r) => r.key === k).map(({ key, label }) => ({ key, label })));
  return out('part', { page: page.data, part: { id: sec.id, kind: sec.kind, label: sec.label?.[0], tip: sec.tip[0], records }, ...(act ? { action: act[2] } : {}) }, false, PART_WHY);
}

/** `sec:<page>/<id>` of a website: the plan's section, and its file once the site is built. */
function siteSection(src: Sources, ref: string, out: Out): Resolved | null {
  const slash = ref.indexOf('/'), key = ref.slice(0, slash), id = ref.slice(slash + 1);
  const page = slash < 0 ? undefined : src.sitePlan?.pages.find((p) => p.key === key), section = page?.sections.find((s) => s.id === id);
  if (!page || !section) return null;
  const built = src.jobs.some((j) => j.kind === 'BUILD' && j.status === 'PASSED');
  return out('section', { page: { key, path: page.path, title: page.title }, section, ...(built ? { file: `src/sections/${key}/${id}.tsx` } : {}) });
}

/**
 * The piece of the brief or the plan a target names, or null when it is not there. The ids are the ones the screen gave the piece (`mapFromBrief`,
 * `mapFromPlan` and `mapFromSite` build the map the person saw; a sentence's id is `briefSentences`'); a position (`rule-2`, `note:q-1`, an indexed `bind`)
 * is believed only while the words there are `target.text`, else the words are looked for among its siblings. Targets inside a built app (`surface: 'app'`) are `resolveApp`'s (target-app.ts).
 */
export function resolvePiece(src: Sources, t: Target): Resolved | null {
  if (t.surface !== 'studio' || !t.piece) return null;
  const at = t.piece.indexOf(':'), kind = t.piece.slice(0, at), id = t.piece.slice(at + 1);
  const out: Out = (k, data, exact = true, why) => ({ label: t.label, kind: k, exact, data, ...(t.text ? { text: t.text } : {}), ...(why ? { why } : {}) });
  if (kind === 'job') {   // a failed or stopped run of this project
    const j = src.jobs.find((x) => x.id === id && (x.status === 'FAILED' || x.status === 'CANCELLED'));
    return j ? out('run', { kind: j.kind, status: j.status, phase: j.phase, error: j.error, ...(j.stop ? { stop: j.stop } : {}) }) : null;
  }
  if (!src.brief) return null;
  const app = src.kind === 'APP';
  const page = (key: string) => (app ? appPage(src, key)?.data : sitePage(src, key));
  const rec = (key: string) => (app ? record(src, key) : siteForm(src, key));
  const of = (k: Resolved['kind'], data: unknown) => (data ? out(k, data) : null);
  const sentence = (l: ReturnType<typeof line>) => (l ? of(l.path.startsWith('openQuestions') ? 'question' : 'sentence', l) : null);
  switch (kind) {
    case 'node': return of('page', page(id));
    case 'sec': return app ? appSection(src, id, out) : siteSection(src, id, out);
    case 'rec': return of('record', rec(id));
    case 'note': {
      if (!id.startsWith('q-')) return null;
      // `q-open`, the question being asked, has no place in the list: its words are looked for, and when they are not in the brief the pick's own words are the question
      return sentence(line(src, `open-${id.slice(2)}`, undefined, t.text)) ?? (id === 'q-open' && t.text?.trim() ? out('question', { text: t.text, asking: true }, false, ASKING_WHY) : null);
    }
    case 'line': return sentence(line(src, id, t.bind, t.text));
    case 'ref': {   // a mention: `page:<key>`, `role:<key>`, `rec:<key>`; `new:` names nothing yet
      const [what, ...k] = id.split(':'), key = k.join(':');
      return of('mention', what === 'page' ? page(key) : what === 'rec' ? rec(key) : what === 'role' && app ? line(src, `role-${key}`, undefined, undefined) : undefined);
    }
  }
  return null;
}

/** One target: inside the app, `resolveApp`'s (never null); a piece of Studio's own screen, `resolvePiece`'s. */
const resolveOne = (src: Sources, t: Target, budget?: { left: number }): Resolved | null => (t.surface === 'app' ? resolveApp(src, t, budget) : resolvePiece(src, t));
/** Found: a piece of Studio's screen is when it is there; a target inside the app only when it is exact. */
const foundIn = (src: Sources, t: Target): boolean => {
  const r = resolveOne(src, t);
  return !!r && (t.surface !== 'app' || r.exact);
};

/** What a request pointed at, resolved to what the runner reads (`target.json`): the target and the notes (`n` is the place in the list, from 1), each as `resolveOne` has it. */
export function resolveAll(src: Sources, target?: Target, notes: Note[] = []): ResolvedFile {
  const budget = { left: REQUEST_LIMIT };   // the pieces of the whole request come to at most this: the target's first, then each note's in order
  const about = target && resolveOne(src, target, budget);
  const named = notes.flatMap((n, i) => {
    const a = resolveOne(src, n.target, budget);
    return a ? [{ n: i + 1, text: n.text, about: a }] : [];
  });
  return { ...(about ? { target: about } : {}), ...(named.length ? { notes: named } : {}) };
}

/** The target and each note's target with `found` set (a piece of Studio's screen: it is there; inside the app: it is `exact`): what a job stores, and the thread shows. */
export const foundOn = (src: Sources, target?: Target, notes?: Note[]) => ({
  target: target && { ...target, found: foundIn(src, target) },
  notes: notes?.map((n) => ({ ...n, target: { ...n.target, found: foundIn(src, n.target) } })),
});

/** `--target <file>` for a runner: the job's target and notes resolved against the project now (the plan may have changed while the job waited), written to `<dir>/target.json`; no args when there is nothing to say. */
export function targetArgs(src: Sources, dir: string, target?: Target | null, notes: Note[] = []): string[] {
  const file = resolveAll(src, target ?? undefined, notes);
  if (!file.target && !file.notes) return [];
  const out = path.join(dir, 'target.json');
  writeFileSync(out, JSON.stringify(file, null, 2));
  return ['--target', out];
}

/* ---------- reading the project ---------- */

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** The project's brief, plan and runs as they are now. A run that failed or was stopped brings its `stop.json`. */
export async function loadSources(prisma: PrismaService, project: Pick<ProjectRow, 'id' | 'kind' | 'slug'>): Promise<Sources> {
  const kind = project.kind === 'SITE' ? 'SITE' : 'APP';
  const [row, jobs] = await Promise.all([
    prisma.brief.findFirst({ where: { projectId: project.id }, orderBy: { version: 'desc' } }),
    prisma.buildJob.findMany({ where: { projectId: project.id }, orderBy: { number: 'desc' }, select: { id: true, kind: true, status: true, phase: true, error: true } }),
  ]);
  const parsed = !row ? null : kind === 'SITE' ? siteBriefSchema.safeParse(row.data) : briefSchema.safeParse(row.data);
  return {
    kind, slug: project.slug, brief: parsed?.success ? parsed.data : null,
    model: kind === 'APP' ? readSpecModel(project.slug) : null,
    sitePlan: kind === 'SITE' ? readSitePlan(project.slug) : null,
    sitePlanRaw: kind === 'SITE' ? readJson(path.join(siteSpecDir(project.slug), 'plan.json')) : null,
    manifest: kind === 'APP' ? readJson(path.join(SPECS, project.slug, `${project.slug}.manifest.json`)) : null,
    jobs: jobs.map((j) => (j.status === 'FAILED' || j.status === 'CANCELLED' ? { ...j, stop: readStop(path.join(DATA, 'jobs', j.id)) } : j)),
  };
}

/** Runs `use` on the project's sources. A read or a resolve that goes wrong is warned and gives `fallback`: pointing never fails a request or a run. */
export async function withSources<T>(prisma: PrismaService, project: Pick<ProjectRow, 'id' | 'kind' | 'slug'>, warn: (m: string) => void, fallback: T, use: (src: Sources) => T): Promise<T> {
  try {
    return use(await loadSources(prisma, project));
  } catch (e) {
    warn(`could not resolve what was pointed at (${project.slug}): ${(e as Error).message}`);
    return fallback;
  }
}
