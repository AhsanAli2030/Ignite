/**
 * What is on stage at one moment: the scene, where the camera looks, the caption, the site map's phase, whether the
 * page cards have grown into frames, the page in close-up, the launch step, and the scene rail. Pure: given the run as
 * it stood at `t` and the schedule, it always answers the same — so a reload, a replay and the live page agree.
 */
import { machineOf, workflowKey, type Brief } from 'studio-shared';
import { erdDoc } from '@/components/studio/spec/erd-model';
import { happyPath, machineMoves } from '@/components/studio/spec/workflow-model';
import type { BuildState } from '@/components/studio/build/build-state';
import type { SpecState } from '@/lib/studio/spec-state';
import type { Drafts, Frame, LaunchStep, Milestones, RailStatus, RunEnd, SceneKey, Schedule, Sizes } from './types';

/* ---------- sizes ---------- */

/** The run's sizes, from the data model as it stands and the Brief's demo rows. */
export function sizesOf(spec: SpecState, brief: Brief | null, sample?: Record<string, Record<string, unknown>[]> | null): Sizes {
  const doc = erdDoc({ ...spec, live: false }, { showBase: true });
  const tables = doc.tables.filter((t) => t.table.layer !== 'base').map((t) => t.table.id);
  const relations = doc.relations.map((r) => ({ id: r.id, from: r.from, to: r.to }));
  const flows = spec.wfOrder.map((k) => spec.workflows[k]).filter(Boolean);
  const machines = flows
    .filter((w) => w.kind === 'stateMachine')
    .map((w) => {
      const mm = machineOf(w);
      if (!mm) return null;
      const path = happyPath(mm);
      // the states along the way through first, then the rest, in the machine's own order
      const along = [mm.initial, ...path.map((t) => t.to)];
      const states = [...new Set([...along, ...mm.states])].filter((x) => mm.states.includes(x));
      return { key: workflowKey(w), states, moves: machineMoves(mm).map((_, i) => `e${i}`), path: along };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.states.length + b.moves.length - (a.states.length + a.moves.length));
  const other = flows.filter((w) => w.kind !== 'stateMachine').map((w) => w.label ?? workflowKey(w));
  const seed = brief?.demo.seed;
  const counts = seed?.counts ?? spec.seed?.counts ?? {};
  const rowsOf = (m: string) => ((seed?.catalog?.[m] as unknown[] | undefined) ?? sample?.[m] ?? []);
  const featured = Object.entries(counts)
    .filter(([model]) => rowsOf(model).length)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([model]) => ({ model, rows: Math.min(4, rowsOf(model).length) }));
  const people = (seed?.logins.length ? seed.logins : spec.seed?.demo ?? []).map((u) => u.email);
  return { tables, relations, machines, other, art: !!spec.look?.art, featured, people };
}

/* ---------- the frame ---------- */

export type DirectorInput = {
  /** ms since the Approve */
  t: number;
  spec: SpecState;
  build: BuildState | null;
  drafts: Drafts;
  m: Milestones;
  name: string;
  end: RunEnd;
};

/** The scenes in the order they play: the workflows first, as the interview decided them first (one-canvas design §3.10). */
const RAIL: { scene: SceneKey; label: string }[] = [
  { scene: 'workflows', label: 'Workflows' },
  { scene: 'data', label: 'Data model' },
  { scene: 'look', label: 'Look' },
  { scene: 'demo', label: 'Demo data' },
  { scene: 'sitemap', label: 'Site map' },
  { scene: 'pages', label: 'Pages' },
  { scene: 'launch', label: 'Launch' },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** When the live scenes take the stage. */
export function liveTimes(sc: Schedule, m: Milestones): { sitemap: number; pages: number | null; launch: number | null } {
  const sitemap = sc.performedEnd;
  const frameShown = m.frame === null ? null : Math.max(sitemap, m.frame);
  const pages = m.firstWriter === null || frameShown === null ? null : Math.max(sitemap + 2000, Math.min(Math.max(frameShown + 8000, m.firstWriter), m.firstWriter + 10000));
  const ready = m.allPagesReady ?? m.done ?? m.stopped;
  const launch = ready === null ? null : Math.max(ready, (pages ?? sitemap) + 4000);
  return { sitemap, pages, launch };
}

export function direct(i: DirectorInput, sc: Schedule): Frame {
  const { t, spec, build, drafts, m, name, end } = i;
  const live = liveTimes(sc, m);
  const cut = sc.beats.find((b) => b.mode === 'cut-in' && t >= b.start && t < b.end);
  const beat = cut ?? [...sc.beats].reverse().find((b) => t >= b.start && b.mode !== 'cut-in' && t < sc.performedEnd);

  // the scene: a cut-in, a performed (or waited-on) beat, else the live scenes in order
  let scene: SceneKey;
  // waiting on a performed scene's data while the planner is already drafting the site map: show that, live
  if (beat?.mode === 'live' && beat.scene !== 'intro' && (drafts.screens ?? []).filter((p) => p && typeof p === 'object' && p.id && p.surface).length > 2) scene = 'sitemap';
  else if (beat) scene = beat.scene;
  else if (live.launch !== null && t >= live.launch) scene = 'launch';
  else if (live.pages !== null && t >= live.pages) scene = 'pages';
  else scene = 'sitemap';
  if (end.kind === 'ready' && end.at !== null && t >= end.at) scene = 'launch';
  if (end.kind === 'stopped' && end.at !== null && t >= end.at && !beat) scene = 'launch';

  const pages = (spec.screens?.pages ?? []).length;
  const areas = Object.keys(spec.screens?.surfaces ?? {}).length;
  const drafted = (drafts.screens ?? []).filter((p) => p && typeof p === 'object' && p.id && p.surface && p.path && p.title).length;
  const mapped = Object.keys(m.mapAt).length;
  const mapping = spec.agents.filter((a) => a.id.startsWith('map-') && a.state === 'working').length;
  // how many pages the mappers will map ("Mapping pages — 7 of 20 mapped"); routine pages are built from the plan
  const progress = /(\d+) of (\d+)/.exec(spec.lanes.screens.text ?? '');
  const target = progress ? Number(progress[2]) : null;
  const phase: Frame['map']['phase'] = m.frame === null ? (drafted ? 'drafting' : 'waiting')
    : mapped === 0 && !mapping ? 'frame'
    : (target !== null ? mapped >= target : !mapping) ? 'mapped' : 'mapping';

  const bPages = build?.pages ?? [];
  const ready = bPages.filter((p) => p.state === 'ready').length;
  const writers = (build?.agents ?? []).filter((a) => /^w\d+$/.test(a.id) && a.state === 'working').length;

  // the launch: the build's own stage, then ready or stopped
  const launch: LaunchStep = end.kind === 'ready' && end.at !== null && t >= end.at ? 'ready'
    : end.kind === 'stopped' && end.at !== null && t >= end.at ? 'stopped'
    : build?.stage === 'launch' ? 'starting' : build?.stage === 'assemble' ? 'assembling' : build?.stage === 'review' ? 'checking' : 'joining';

  // the close-up: a page just photographed holds it for 2.5 s; else every 4 s the next page being written
  const shots = Object.entries(m.shotAt).filter(([, at]) => t - at < 2500).sort((a, b) => b[1] - a[1]);
  const active = bPages.filter((p) => p.state === 'writing' || p.state === 'checking' || p.state === 'fixing' || (drafts.pages[p.id] && p.state !== 'ready')).map((p) => p.id);
  const pagesFocus = shots[0]?.[0] ?? (active.length ? active[Math.floor(t / 4000) % active.length] : null);

  // the camera (`zoom: 'region'` with a `focus`: the region where it can be read whole, else the piece being made in it; canvas.tsx `targetOf`)
  const reveal = sc.reveal;
  let camera: Frame['camera'];
  switch (scene) {
    case 'intro': camera = { region: 'workflows', zoom: 'region' }; break;
    case 'data': {
      const shown = reveal.data.tables.filter((x) => x.at <= t);
      const last = shown[shown.length - 1];
      const early = reveal.data.tables.length <= 8 && last && shown.length <= 3 && t < reveal.data.baseAt;
      camera = early ? { region: 'data', focus: last.id, zoom: 'item' } : { region: 'data', ...(last ? { focus: last.id } : {}), zoom: 'region' };
      break;
    }
    case 'workflows': {
      // a few machines: the camera visits each; many: it holds the region while they draw (no hopping, where the region can be read whole)
      const now = [...reveal.flows.machines].reverse().find((x) => x.at <= t) ?? reveal.flows.machines[0];
      // …and once every machine is drawn, a wide shot of them all, the sign-ups and actions beside them
      camera = now && reveal.flows.machines.length <= 3 && t < reveal.flows.otherAt ? { region: 'workflows', focus: now.key, zoom: 'item' }
        : { region: 'workflows', ...(now && t < reveal.flows.otherAt ? { focus: now.key } : {}), zoom: 'region' };
      break;
    }
    case 'look': camera = { region: 'look', zoom: 'region' }; break;
    case 'demo': camera = { region: 'demo', zoom: 'region' }; break;
    case 'sitemap': camera = { region: 'pages', zoom: 'region' }; break;
    case 'pages': camera = { region: 'pages', zoom: 'region' }; break;
    case 'launch': {
      const home = bPages.find((p) => p.path === '/') ?? bPages[0];
      // over: the wall of pages, at a size that can be read (the whole world is Overview's, the person's to ask for)
      camera = launch === 'ready' || launch === 'stopped' ? { region: 'pages', zoom: 'region' } : home ? { region: 'pages', focus: home.id, zoom: 'item' } : { region: 'pages', zoom: 'region' };
      break;
    }
  }

  // the caption
  const tables = sc.reveal.data.tables.length;
  const links = sc.reveal.data.relations.length;
  const machines = spec.wfOrder.map((k) => spec.workflows[k]).filter((w) => w?.kind === 'stateMachine');
  const subjects = [...new Set(machines.map((w) => lower(w.label ?? w.subject ?? workflowKey(w)).replace(/ (lifecycle|flow)$/, '')))];
  const waiting = beat?.mode === 'live';
  const caption = ((): Frame['caption'] => {
    switch (scene) {
      case 'intro': return { title: `Building ${name}`, line: t > 8000 ? 'Starting…' : 'Approved. The workflows first, from your brief.' };
      case 'data': return { title: 'The data model', line: waiting ? 'Compiling the tables from your brief…' : `${plural(tables, 'table')} and ${plural(links, 'link')}, compiled from your brief` };
      case 'workflows': return { title: 'The workflows', line: waiting ? 'Writing how each record moves…' : machines.length ? `${plural(machines.length, 'workflow')}: how ${listed(subjects.slice(0, 3).map((x) => `the ${x}`))} move${subjects.length > 1 ? '' : 's'}` : 'How people sign up and act' };
      case 'look': return { title: 'The look', line: waiting ? 'Studio is finishing the look from your brief' : spec.direction?.source?.kind === 'reused' ? `${name}'s colours and type: a saved design, made its own` : `${name}'s colours and type, designed for your brief` };
      case 'demo': return { title: 'The demo data', line: waiting ? 'Making the demo rows from your brief…' : spec.seed ? `${spec.seed.rows} demo rows and ${plural(spec.seed.users, 'person', 'people')} you can sign in as, made from your brief` : 'Rows from your brief, made without AI' };
      case 'sitemap': return {
        title: 'The site map',
        line: phase === 'waiting' ? 'Planning every page, the areas and the way around them'
          : phase === 'drafting' ? `${plural(drafted, 'page')} planned so far…`
          : `${plural(pages, 'page')} in ${plural(areas, 'area')}${mapping ? ` · ${plural(mapping, 'mapper')} at work` : phase === 'mapped' ? ', every one mapped' : ''}`,
      };
      case 'pages': return { title: 'The pages', line: `${ready} of ${bPages.length || pages} pages ready${writers ? ` · ${plural(writers, 'writer')} at work` : ''}` };
      case 'launch': return {
        title: launch === 'ready' ? `${name} is live` : launch === 'stopped' ? 'The build stopped' : 'Launch',
        line: launch === 'ready' ? 'Every page written, checked and running with its demo data'
          : launch === 'stopped' ? (ready ? `${ready} of ${bPages.length} pages written and checked are kept` : 'It stopped before any page was finished')
          : launch === 'starting' ? `Starting ${name}`
          : launch === 'assembling' ? `Generating ${name}: its API, screens and database`
          : `Checking every page, then starting ${name}`,
      };
    }
  })();

  // the rail
  const sceneOrder: SceneKey[] = RAIL.map((r) => r.scene);
  const at = sceneOrder.indexOf(scene === 'intro' ? 'workflows' : scene);
  const doneBy: Record<SceneKey, boolean> = {
    intro: true,
    data: m.schemaDone !== null && !!sc.beats.find((b) => b.scene === 'data' && b.mode !== 'live' && b.end <= t),
    workflows: (!machines.length && !spec.wfOrder.length) || (m.workflowsDone !== null && !!sc.beats.find((b) => b.scene === 'workflows' && b.mode !== 'live' && b.end <= t)),
    look: m.look !== null && !!sc.beats.find((b) => b.scene === 'look' && b.mode !== 'live' && b.end <= t),
    demo: m.seedMade !== null && !!sc.beats.find((b) => b.scene === 'demo' && b.mode !== 'live' && b.end <= t),
    sitemap: (m.frame !== null && phase === 'mapped' && t >= live.sitemap) || (end.kind === 'ready' && end.at !== null && t >= end.at),
    pages: m.allPagesReady !== null || end.kind === 'ready',
    launch: end.kind === 'ready' && end.at !== null && t >= end.at,
  };
  const text: Record<SceneKey, string> = {
    intro: '',
    data: plural(tables, 'table'),
    workflows: machines.length ? plural(machines.length, 'flow') : spec.wfOrder.length ? plural(spec.wfOrder.length, 'flow') : '—',
    look: m.look !== null ? (spec.look?.design.fonts.headingFamily ?? 'Set') : 'Designing',
    demo: spec.seed ? `${spec.seed.rows} rows` : '—',
    sitemap: pages ? `${pages} pages${mapped ? ` · ${mapped} mapped` : ''}` : phase === 'drafting' ? `${drafted} so far` : '—',
    pages: bPages.length ? `${ready} / ${bPages.length}` : '—',
    launch: launch === 'ready' ? 'Live' : launch === 'stopped' ? 'Stopped' : launch === 'joining' ? '—' : 'Checking',
  };
  const rail = RAIL.map(({ scene: k, label }, idx): Frame['rail'][number] => {
    let status: RailStatus;
    if (doneBy[k]) status = 'done';
    else if (end.kind === 'stopped' && end.at !== null && t >= end.at) status = idx <= at ? 'failed' : 'upcoming';
    else if (k === scene || (scene === 'intro' && k === 'workflows')) status = k === 'sitemap' || k === 'pages' || k === 'launch' ? 'live' : waiting ? 'waiting' : 'playing';
    else if (idx < at) status = 'waiting';
    else status = 'upcoming';
    return { scene: k, label, status, text: text[k] };
  });

  const over = end.kind !== 'running' && end.at !== null && t >= end.at;
  return {
    scene,
    camera,
    caption,
    map: { phase },
    grown: scene === 'pages' || scene === 'launch' || (live.pages !== null && t >= live.pages),
    pagesFocus,
    launch,
    rail,
    hz: over ? 0 : t < sc.performedEnd || cut ? 10 : 2,
    canSkip: !sc.skipped && t < sc.performedEnd,
    accent: t >= sc.reveal.look.accentAt || (sc.skipped && m.look !== null),
  };
}
