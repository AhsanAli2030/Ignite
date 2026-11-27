/**
 * A website's Brief on the Brief view's canvas (2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md): the stage the canvas
 * draws (`siteStageOf`: the website's film, lib/studio/brief/site-film.ts, in four scenes laid out by theater/site-film-world.ts), and the canvas pieces a
 * question of the interview is about (`siteAnswerTargets`: where its answer flies). The acts that play a change (`siteActsOf`) are brief/stage.ts's `actsOf`
 * when the stage is a website's.
 *
 * CONTRACT (shared by the interview lane and the film lane): the exports' names and signatures below stay as they are.
 */
import type { SiteBrief } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';
import { emptySpec } from '@/lib/studio/spec-state';
import type { RegionKey } from '../theater/types';
import type { CameraAim } from '@/components/studio/theater/canvas';
import type { SiteScene } from '../theater/site-film-world';
import { EMPTY_SITE_FILM, feelShown, feelSig, hasVisitorsCard, siteChips, siteFilmOf, siteFormSig, siteIntroParts, siteIntroSig, sitePageSig, siteSays, visitorsSig, withDesigning, type SiteFilm, type SiteFilmIntro } from './site-film';
import { PACE, holdFor, posterBeat, type Act, type Cue, type Stage } from './stage';

/** The regions a website's film draws, in the order it plays them: the site, its pages, what visitors do, how it feels. */
export const SITE_FILM: RegionKey[] = ['intro', 'sitepages', 'visitors', 'feel'];

/**
 * What the canvas draws of a website's Brief `b` (`jobs`: the project's): its film. `idea`: the person's own words for the site (the conversation's first),
 * quoted on the site's card until Studio's line is its own. Nothing of an app's (`brief` null, `spec` empty).
 */
export function siteStageOf(b: SiteBrief, jobs: Job[] | undefined, idea?: string | null): Stage {
  // (while a LOOK job makes the design, how it feels says so)
  const designing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const film = withDesigning(siteFilmOf(b, idea ?? ''), designing);
  return { spec: emptySpec(), brief: null, drafted: null, built: [], name: film.intro.name, sample: null, regions: SITE_FILM, site: film };
}

/**
 * The canvas pieces (their `data-key`s, the first drawn wins) a question of a website's round is about, for its answer to fly to: `about` a page
 * (`page:<key>`) its card; `about` a form (`rec:<form key>`) the visitors' scene's form; else by the question's dimension: the pages for `pages`, what
 * visitors do for `contact` (the facts Studio asks among them), how it feels for `look`, `motion` and `voice`, the site's card for the rest.
 */
export function siteAnswerTargets(b: SiteBrief, q: { about?: string; dimension?: string }): string[] {
  const about = q.about ?? '';
  const at = about.indexOf(':'), kind = about.slice(0, at), id = about.slice(at + 1);
  if (kind === 'page' && b.pages.some((p) => p.key === id)) return [`spage:${id}`, 'region:sitepages'];
  if (kind === 'rec' && b.contact.forms.some((f) => f.key === id)) return [`sform:${id}`, 'region:visitors'];
  switch (q.dimension) {
    case 'pages': case 'content': return ['region:sitepages'];
    case 'contact': return ['visitors', 'region:visitors'];
    case 'look': case 'motion': case 'voice': return ['feel', 'region:feel'];
    default: return ['intro'];
  }
}

/** The film's piece a mention ref names: a page its card (`page:<key>` → `spage:<key>`), a form its row in what visitors do (`rec:<key>` → `sform:<key>`). */
export function siteKeyOfRef(ref: string): string | null {
  const at = ref.indexOf(':'), kind = ref.slice(0, at), id = ref.slice(at + 1);
  if (!id) return null;
  return kind === 'page' ? `spage:${id}` : kind === 'rec' ? `sform:${id}` : null;
}

/**
 * Every piece a website's film draws, by its key, with what it shows (a change to that is a change the Brief view heats): the poster, each page card, what
 * visitors do and each form on it, how it feels. The keys are the nodes' `data-key`s (theater/site-film-nodes.tsx).
 */
export function siteCanvasPieces(f: SiteFilm): Map<string, string> {
  return new Map<string, string>([
    ['intro', siteIntroSig(f.intro)],
    ...f.pages.map((p): [string, string] => [`spage:${p.key}`, sitePageSig(p)]),
    ...(hasVisitorsCard(f.visitors) ? [['visitors', visitorsSig(f.visitors)] as [string, string]] : []),
    ...f.visitors.forms.map((x): [string, string] => [`sform:${x.key}`, siteFormSig(x)]),
    ...(feelShown(f.feel) ? [['feel', `${feelSig(f.feel)}${f.feel.look?.key ?? ''}`] as [string, string]] : []),
  ]);
}

/* ---------- the film's acts: what plays when the Brief changes ---------- */

const FLY = PACE.fly[0], CARD = PACE.card, ENTER = 1400;

/** Nothing of the website drawn but, at most, its poster: no page, nothing of what visitors do, nothing of how it feels. */
const onlyPoster = (f: SiteFilm) => !f.pages.length && !hasVisitorsCard(f.visitors) && !f.visitors.forms.length && !feelShown(f.feel);
/** A website's stage draws nothing yet: not even its poster. */
export const siteBlank = (f: SiteFilm) => !f.intro.name && onlyPoster(f);
/** A website's stage is only its idea (a new project's name and line): its poster plays at once, from nothing. */
export const siteIdeaOnly = (f: SiteFilm) => !!f.intro.name && onlyPoster(f);
/** From `a` to `b` only the poster changed: it plays as soon as it lands, never waiting for the rest of the Brief. */
export function siteIntroOnly(a: SiteFilm, b: SiteFilm): boolean {
  const x = siteCanvasPieces(a), y = siteCanvasPieces(b);
  return x.get('intro') !== y.get('intro') && [...y].every(([k, v]) => k === 'intro' || x.get(k) === v) && x.size === y.size;
}
/** The same stage with nothing of the film drawn: what a film played from the start starts from. */
export const siteFilmless = (s: Stage): Stage => ({ ...s, site: EMPTY_SITE_FILM });

/** What each part of the poster says (theater/poster.tsx plays a website's poster as it plays an app's: ./stage.ts `posterBeat`). */
const posterWords = (i: SiteFilmIntro) => (k: string) =>
  k === 'intro:name' ? [i.name] : k === 'intro:idea' ? [i.idea] : k === 'intro:line' ? [i.line] : k === 'intro:action' ? [i.action, i.goal]
  : k.startsWith('intro:chip:') ? siteChips(i).filter((c) => `intro:chip:${c.i}` === k).map((c) => c.text) : [];

/**
 * The change from `prev` to `next` on a website's film, as one act in the film's order (the camera on each scene in turn): the poster (the parts it gained),
 * then the pages (each new card after the last, its sections rising inside it), what visitors do (its card, then each new form), how it feels, and the design
 * when it has just landed (its colours, its type, where it came from). A piece that was drawn and changed is shown where it is (the camera goes to it, and
 * the character says so); one that is new comes in on its own clock. None when nothing the film draws changed.
 */
export function siteActsOf(prev: Stage, next: Stage): Act[] {
  const A = prev.site ?? EMPTY_SITE_FILM, B = next.site;
  if (!B) return [];
  const a = siteCanvasPieces(A), b = siteCanvasPieces(B);
  const lookCame = !!B.feel.look && B.feel.look.key !== A.feel.look?.key;
  if (!lookCame && b.size === a.size && [...b].every(([k, v]) => a.get(k) === v)) return [];
  const r: Record<string, number> = {}, aims: [number, CameraAim][] = [], cues: Cue[] = [];
  let own: CameraAim | null = null;
  const aimAt = (t: number, to: CameraAim) => { if (!own) { own = to; return 0; } aims.push([t, to]); return aims.length; };
  const empty = siteBlank(A);
  const startOf = (t: number, n: number) => (n === 0 ? (empty ? 300 : FLY) : t + FLY);
  const cue = (at: number, key: string, scene: SiteScene, aim: number, say?: string) => cues.push({ at, key, ...(say && say.length <= 40 ? { say } : {}), scene, aim });
  let at = 0;

  // 1. the poster: what it gained, a part after another in the app poster's order and rhythm (all of it the first time; its brand only with it, or when the
  // design has just landed: then the camera comes back to it at the end, below); words only rewritten are drawn in place, said where they are
  if (B.intro.name) {
    const had = a.has('intro') && A.intro.name ? new Set(siteIntroParts(A.intro, !!A.feel.look)) : null;
    const parts = siteIntroParts(B.intro, !!B.feel.look).filter((k) => !had?.has(k) && (k !== 'intro:brand' || !had));
    const changed = !!had && a.get('intro') !== b.get('intro');
    if (parts.length || changed) {
      const n = aimAt(at, { region: 'intro' }), s = startOf(at, n);
      const { end, hold } = posterBeat(posterWords(B.intro), parts, !had, s, r);
      const renamed = !!had && A.intro.name !== B.intro.name;
      cue(s + 250, 'intro', 'intro', n, !had ? siteSays.intro(B.intro) : renamed ? siteSays.renamed(B.intro.name) : siteSays.changed);
      at = parts.length ? end + hold : s + 600 + holdFor([B.intro.name, B.intro.line || B.intro.idea, B.intro.action].filter(Boolean)) / 2;
    }
  }
  // 2. the pages: each new one a card after the last, home first; one that changed shown where it is
  const fresh = B.pages.filter((p) => !a.has(`spage:${p.key}`)), moved = B.pages.filter((p) => a.has(`spage:${p.key}`) && a.get(`spage:${p.key}`) !== b.get(`spage:${p.key}`));
  if (fresh.length || moved.length) {
    const n = aimAt(at, { region: 'sitepages' }), s = startOf(at, n);
    if (!A.pages.length) r['region:sitepages'] = s - 200;
    fresh.forEach((p, i) => { r[`spage:${p.key}`] = s + 300 + CARD * i; });
    const first = fresh[0] ?? moved[0];
    cue(s + 450, `spage:${first.key}`, 'sitepages', n, fresh.length && !A.pages.length ? siteSays.pages(B.pages) : fresh.length ? siteSays.added(fresh.map((p) => p.title), 'page') : siteSays.changed);
    at = s + 300 + CARD * Math.max(0, fresh.length - 1) + Math.min(PACE.holdMax, holdFor((fresh.length ? fresh : moved).flatMap((p) => [p.title, p.purpose, ...p.sections])) / Math.max(1, Math.min(3, fresh.length || 1)));
  }
  // 3. what visitors do: its card, then each new form
  const card = hasVisitorsCard(B.visitors) && (!a.has('visitors') || a.get('visitors') !== b.get('visitors'));
  const forms = B.visitors.forms.filter((f) => !a.has(`sform:${f.key}`) || a.get(`sform:${f.key}`) !== b.get(`sform:${f.key}`));
  if (card || forms.length) {
    const n = aimAt(at, { region: 'visitors' }), s = startOf(at, n);
    if (!a.has('visitors') && !A.visitors.forms.length) r['region:visitors'] = s - 200;
    let t = s + 300;
    if (card && !a.has('visitors')) { r.visitors = t; t += CARD; }
    forms.filter((f) => !a.has(`sform:${f.key}`)).forEach((f) => { r[`sform:${f.key}`] = t; t += CARD; });
    const key = card ? 'visitors' : `sform:${forms[0].key}`;
    const isNew = card ? !a.has('visitors') : !a.has(`sform:${forms[0].key}`);
    cue(s + 450, key, 'visitors', n, isNew ? siteSays.visitors(B.visitors) : siteSays.changed);
    at = t + Math.min(PACE.holdMax, holdFor([B.visitors.action, B.visitors.goal, ...forms.flatMap((f) => [f.title, ...f.fields])]) / 2);
  }
  // 4. how it feels, and the design when it has just landed
  const feelNew = feelShown(B.feel) && !a.has('feel');
  const feelChanged = feelShown(B.feel) && a.has('feel') && feelSig(A.feel) !== feelSig(B.feel);
  if (feelNew || feelChanged || lookCame) {
    const n = aimAt(at, feelNew ? { region: 'feel' } : { key: 'feel' }), s = startOf(at, n);
    if (feelNew) { r['region:feel'] = s - 200; r.feel = s + 300; }
    if (lookCame) r['feel:look'] = s + (feelNew ? 1500 : 400);
    cue(s + 450, 'feel', 'feel', n, lookCame && !feelNew ? siteSays.look(B.feel.look!) : feelNew ? siteSays.feel(B.feel) : siteSays.changed);
    if (lookCame && feelNew) cue(s + 1700, 'feel', 'feel', n, siteSays.look(B.feel.look!));
    at = s + (lookCame ? 1500 + 2400 : 300) + Math.min(PACE.holdMax, holdFor([B.feel.voice, B.feel.direction, ...B.feel.kit.map((k) => k.does)]) / 2);
    // the poster wears the site's own colours from here: the camera goes back to it a moment when the design has just landed, and its band washes in there
    // (`intro:brand`; a poster played whole here has washed in already, after its name)
    if (lookCame && B.intro.name && r['intro:brand'] === undefined) {
      aimAt(at, { region: 'intro' });
      r['intro:brand'] = at + FLY;
      cues.push({ at: at + FLY, key: 'intro', say: siteSays.wash, scene: 'intro', aim: aims.length });
      at += FLY + 2200;
    }
  }
  if (!own) return [];
  return [{ stage: next, aim: own, reveal: r, aims, ms: Math.max(at, Math.max(0, ...Object.values(r)) + ENTER) + 400, cues }];
}
