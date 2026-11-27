/**
 * The site map, page by page, in parallel: once the screens agent's frame passes (every page, area, menu and landing
 * page, checked against the generator), mappers — several at once, a couple of pages each, the landing and home pages
 * first — map each page's sections: what each is for, the record and the fields it shows, the moves and actions it
 * offers, the pages it leads to. Every map is checked against the data model, the workflows and the frame the moment it
 * lands (map_page), streamed to the Screens tab, and handed to the page's writer in the Build. As the website Plan's
 * composers do for a site's sections, so writers implement a decided page instead of inventing one from a sentence.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { COMPONENTS, componentEls, type Brief, type ComponentSpec, type PageMapSection, type RawEntity, type RawWorkflow, type ScreenPage, type ScreensPlan } from 'studio-shared';
import { abort, def, reply, run, zodWhy, type Agent } from './agent.ts';
import { effort, model } from './models.ts';
import { compactEntities, compactWorkflows } from './context.ts';
import { log } from './events.ts';
import { elementDigest, usesProblems } from './pack.ts';
import { SCREEN_ELEMENTS, ScreensSchema, screenKinds } from './screens-file.ts';
import { appIndustryNotes } from './site/industry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Mappers at once (STUDIO_MAPPERS, 1–16): the pages are spread evenly over them, so most apps map in one wave. */
const MAPPERS = Math.min(16, Math.max(1, Number(process.env.STUDIO_MAPPERS) || 10));
const FIRST = new Set(['home', 'dashboard']);
const BUILT_IN = new Set(['id', 'state', 'createdAt', 'updatedAt', 'createdById', 'updatedById']);

const MapSchema = (ScreensSchema.in.shape.pages.element as unknown as z.ZodObject<{ map: z.ZodOptional<z.ZodTypeAny> }>).shape.map.unwrap();
export type PageMap = { sections: PageMapSection[] };

/** The moves and actions a page may offer: "workflow.action" (or the action alone) and procedure names. */
function actionsOf(workflows: RawWorkflow[]): Set<string> {
  const out = new Set<string>();
  for (const w of workflows) {
    for (const t of w.transitions ?? []) { out.add(t.action); if (w.name) out.add(`${w.name}.${t.action}`); }
    for (const p of w.procedures ?? []) out.add(p.name);
  }
  return out;
}

/**
 * Everything wrong with a page's map, in the words the mapper fixes it from (empty: it fits). `usable`: the kit elements this
 * app can use (pack.ts usableElements); a section's `uses` names only those, never a chrome block. `screen`: the page is the
 * brief's board or calendar screen (screens-file.ts screenKinds), built with that element.
 */
export function mapProblems(page: ScreenPage, map: PageMap, plan: ScreensPlan, entities: RawEntity[], workflows: RawWorkflow[], o: { usable?: (el: string) => boolean; screen?: { kind: string; title: string } } = {}): string[] {
  const usable = o.usable ?? (() => true);
  const out: string[] = [];
  const ids = new Set<string>();
  const actions = actionsOf(workflows);
  const pages = new Set(plan.pages.map((p) => p.id));
  const staff = plan.surfaces[page.surface]?.layout === 'console';
  // what the person asked for on this page is fine on it, wherever it is (before-and-after photos on a staff page)
  const allow = (page.components ?? []).flatMap((id) => componentEls(id));
  for (const s of map.sections) out.push(...usesProblems(s.id, s.uses ?? [], usable, { staff, allow }));
  // a component the person asked for on this page, delivered by an element: the section that does it names the element
  for (const id of page.components ?? []) {
    const c = (COMPONENTS as Record<string, ComponentSpec>)[id];
    if (!c || c.via !== 'element') continue;
    const els = componentEls(id);
    if (!map.sections.some((s) => s.uses?.some((u) => els.includes(u)))) out.push(`the page holds "${id}" (${c.label}): name ${els.map((e) => `"${e}"`).join(' or ')} in the "uses" of the section that does it`);
  }
  // the brief's board or calendar screen is that element (unless the person asked for another one on it, which is then its own)
  const want = (o.screen ? SCREEN_ELEMENTS[o.screen.kind] ?? [] : []).filter(usable);
  const placed = (page.components ?? []).some((id) => (COMPONENTS as Record<string, ComponentSpec>)[id]?.via === 'element');
  if (o.screen && want.length && !placed && !map.sections.some((s) => s.uses?.some((u) => want.includes(u)))) out.push(`the page is the brief's "${o.screen.title}" screen, a ${o.screen.kind}: build the section that shows it with ${want.map((e) => `"${e}"`).join(' or ')} (its "uses")`);
  for (const s of map.sections) {
    if (ids.has(s.id)) out.push(`two sections are called "${s.id}"`);
    ids.add(s.id);
    if (s.shows) {
      const e = entities.find((x) => x.model === s.shows!.entity);
      if (!e) out.push(`"${s.id}" shows ${s.shows.entity}, which isn't a record (the records: ${entities.map((x) => x.model).join(', ')})`);
      else {
        for (const f of s.shows.fields) {
          const [head, sub] = f.split('.');
          const field = e.fields[head];
          if (!field && !BUILT_IN.has(head)) out.push(`"${s.id}" shows ${e.model}.${head}, which isn't a field of it (its fields: ${Object.keys(e.fields).join(', ')})`);
          else if (sub && !(field && typeof field === 'object' && 'relation' in field)) out.push(`"${s.id}" shows ${f}: only a link reads through to another record`);
          else if (sub && field && typeof field === 'object' && 'relation' in field) {
            const to = entities.find((x) => x.model === (field as { relation: string }).relation);
            if (to && !to.fields[sub] && !BUILT_IN.has(sub)) out.push(`"${s.id}" shows ${f}: ${to.model} has no field "${sub}"`);
          }
        }
      }
    }
    for (const a of s.actions ?? []) if (!actions.has(a)) out.push(`"${s.id}" offers "${a}", which isn't a move or an action of this app (they are: ${[...actions].filter((x) => !x.includes('.')).slice(0, 30).join(', ')})`);
    for (const l of s.links ?? []) if (!pages.has(l)) out.push(`"${s.id}" leads to "${l}", which isn't a page of the site map`);
  }
  return out;
}

/** The order pages are mapped in: where people land and the homes first, then each area as it is listed. */
function ordered(plan: ScreensPlan): ScreenPage[] {
  const landing = new Set(Object.values(plan.auth?.landing ?? {}));
  const first = plan.pages.filter((p) => landing.has(p.id) || FIRST.has(p.kind) || p.custom);
  return [...first, ...plan.pages.filter((p) => !first.includes(p))];
}

/** A page of the frame in one line; `screen`: it is the brief's board or calendar screen. */
const frameLine = (p: ScreenPage, screen?: { kind: string }) => `- \`${p.id}\` ${p.path} · ${p.surface}${p.roles ? ` · ${p.roles}` : ''} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}${p.components?.length ? ` · holds: ${p.components.join(', ')}` : ''}${screen ? ` · the brief's ${screen.kind}` : ''}`;

/**
 * Every mapper's system prompt: how to map, then this app — its brief, what systems of its kind usually lead with, its data
 * model and workflows, the kit elements it can use by job, and the site map's frame.
 */
export function mapperSystem(o: { brief: Brief; plan: ScreensPlan; entities: RawEntity[]; workflows: RawWorkflow[]; usable?: (el: string) => boolean }): string {
  const notes = appIndustryNotes(o.brief.context.industry, o.brief.app.oneLiner);
  const kinds = screenKinds(o.plan, o.brief.screens);
  return `${readFileSync(path.join(HERE, '..', 'prompt', 'spec-map.md'), 'utf8').replace(/^<!--.*?-->\n/, '')}\n\n---\n\n<brief_app>${JSON.stringify({ app: o.brief.app, roles: o.brief.roles, rules: o.brief.rules })}</brief_app>${notes ? `\n\n${notes}` : ''}\n\n<data_model>\n${JSON.stringify(compactEntities(o.entities))}\n</data_model>\n\n<workflows>\n${JSON.stringify(compactWorkflows(o.workflows))}\n</workflows>\n\n<elements>\n${elementDigest(o.usable)}\n</elements>\n\n<site_map>\n${o.plan.pages.map((p) => frameLine(p, kinds.get(p.id))).join('\n')}\n</site_map>`;
}

/**
 * Maps every page of the plan, several mappers at once; `onMap` hears each page's map the moment it passes. Pages
 * still unmapped after their mapper get one more mapper each; a page left after that keeps its one-line `about`.
 */
export async function mapSite(o: {
  brief: Brief; plan: ScreensPlan; entities: RawEntity[]; workflows: RawWorkflow[];
  onMap: (id: string, map: PageMap) => void; onProgress?: (mapped: number, total: number) => void;
  /** each mapper's progress, for the agents on the Build page; `pages`: its pages by id, in the order it maps them */
  onLane?: (lane: { id: string; label: string; state: 'working' | 'done' | 'failed'; text: string; pages: string[] }) => void;
  /** the pages a writer designs (the rest are built straight from the plan, and need no map) */
  only?: (p: ScreenPage) => boolean;
  /** the kit elements this app can use (pack.ts usableElements, from the manifest and the plan): the digest, and what `uses` may name */
  usable?: (el: string) => boolean;
}): Promise<number> {
  const mapped = new Set<string>();
  const all = ordered(o.plan).filter((p) => !o.only || o.only(p));
  const usable = o.usable ?? (() => true);
  // one prompt for every mapper: written once to the cache, read by the rest
  const system = mapperSystem({ ...o, usable });
  // the brief's board and calendar screens, by page: built with that element
  const kinds = screenKinds(o.plan, o.brief.screens);
  const mapper = (pages: ScreenPage[], n: string): Promise<void> => {
    const mine = new Set(pages.map((p) => p.id));
    const laneId = `map-${n}`;
    const label = n.startsWith('again-') ? `Site map · again ${n.slice(6)}` : `Site map ${n}`;
    const names = pages.map((p) => p.title.replace(/\{[^}]*\}/g, '').trim() || p.id);
    const ids = pages.map((p) => p.id);
    o.onLane?.({ id: laneId, label, state: 'working', text: `Mapping ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`, pages: ids });
    const finish = () => {
      const got = pages.filter((p) => mapped.has(p.id)).length;
      o.onLane?.({ id: laneId, label, state: got ? 'done' : 'failed', text: got === pages.length ? `${got} page${got === 1 ? '' : 's'} mapped` : `${got} of ${pages.length} mapped`, pages: ids });
    };
    const agent: Agent = {
      name: `mapper ${n}`, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: pages.length * 2 + 4, system,
      tools: [
        def(tool(
          'map_page',
          'Map one page: { id, sections: [{ id, title, intent, shows?: { entity, fields, filter? }, actions?, links?, uses? }] } in the order they appear. uses: the kit elements the section is built with (names from <elements>, at most 4), for a section whose job one of them does; a plain list, record or form has none. Returns what to fix, or ok.',
          { id: z.string(), sections: z.array(z.record(z.string(), z.unknown())) },
          async ({ id, sections }) => {
            if (!mine.has(id)) return reply(`"${id}" isn't one of your pages (${[...mine].join(', ')}).`, true);
            const page = o.plan.pages.find((p) => p.id === id)!;
            const r = MapSchema.safeParse({ sections });
            if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}. Fix exactly that and map it again.`, true);
            const map = r.data as PageMap;
            const problems = mapProblems(page, map, o.plan, o.entities, o.workflows, { usable, screen: kinds.get(id) });
            if (problems.length) return reply(`Not yet:\n${problems.slice(0, 15).map((x) => `- ${x}`).join('\n')}\nFix exactly these and map it again.`, true);
            mapped.add(id);
            o.onMap(id, map);
            o.onProgress?.(mapped.size, all.length);
            const left = [...mine].filter((x) => !mapped.has(x));
            return reply(left.length ? { ok: true, left } : 'ok — all your pages are mapped; stop here.');
          },
        )),
      ],
      endAfter: () => [...mine].every((x) => mapped.has(x)),
    };
    const task = `Map these pages, each with one map_page call (several calls in one message are fine):\n${pages.map((p) => frameLine(p, kinds.get(p.id))).join('\n')}`;
    return run(agent, task, `map-${n}`).then(() => undefined).catch((e) => { if (!abort.signal.aborted) log(`mapper ${n}: ${(e as Error).message}`); }).finally(finish);
  };
  const pool = async (groups: ScreenPage[][], tag: string) => {
    const queue = [...groups.entries()];
    await Promise.all(Array.from({ length: Math.min(MAPPERS, groups.length) }, async () => {
      for (let g = queue.shift(); g && !abort.signal.aborted; g = queue.shift()) await mapper(g[1], `${tag}${g[0] + 1}`);
    }));
  };
  // as many mappers as there are pages, up to MAPPERS: the pages spread evenly, the landing and home pages in the first
  const per = Math.max(1, Math.ceil(all.length / Math.min(MAPPERS, Math.max(1, all.length))));
  const groups: ScreenPage[][] = [];
  for (let i = 0; i < all.length; i += per) groups.push(all.slice(i, i + per));
  await pool(groups, '');
  const left = all.filter((p) => !mapped.has(p.id));
  if (left.length && !abort.signal.aborted) {
    log(`site map: ${left.length} page(s) unmapped after their mapper — one more each: ${left.map((p) => p.id).join(', ')}`);
    await pool(left.map((p) => [p]), 'again-');
  }
  return mapped.size;
}
