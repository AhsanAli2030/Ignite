/**
 * The interview's film of a website (2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md): what the Brief view's
 * canvas plays while Studio reads, asks and writes a website's Brief, in words anyone reads, in four scenes:
 *   1. the site (`intro`): its name, the person's own words for it, its one line as Studio understood it, who it is for, its field and kind, and the
 *      one thing a visitor should do, drawn as the site's main button;
 *   2. the pages (`pages`): a small browser window per page, home first, its title and address, what it is for, its sections as bars, the forms on it;
 *   3. what visitors do (`visitors`): the main action, each form with its fields and where its messages go, how to reach the organisation;
 *   4. how it feels (`feel`): the voice, the motion, the kit's heavy parts (film, depth, live 3D) and what each is for, the look's wishes, and once the
 *      background design has landed (`brief.prepared`), its colours, its type and where it came from (a saved design and its score, or a new one).
 * The scenes are laid out by theater/site-film-world.ts, drawn by theater/site-film-nodes.tsx and played by ./site-stage.ts (`siteActsOf`).
 * Pure, no React, no DOM; memoised per Brief and idea.
 */
import { assignForms, normaliseExperience, PART_LABEL, PART_ROLE, siteBriefSchema, type SiteBrief, type SitePalette, type Style } from 'studio-shared';
import { ideaOf, listOf, titleOf, understood } from './film';

/**
 * The site: `idea` the person's own words (the conversation's first, never the Brief's), `line` Studio's one line, `kind` the site's type in words, `action`
 * the main button's words and `goal` what it is for.
 */
export type SiteFilmIntro = { name: string; idea: string; line: string; audience: string; industry: string; kind: string; action: string; goal: string };
/** A page: its sections as the Brief says them (a few words each), the forms placed on it (their titles), whether it is the home page. */
export type SiteFilmPage = { key: string; title: string; path: string; purpose: string; sections: string[]; forms: string[]; home: boolean };
/**
 * A form: its fields' labels, where its messages go ('' until an address is known: then the account's email), the page it sits on (`page`, its key) and
 * that page's title (`where`, '' for none).
 */
export type SiteFilmForm = { key: string; title: string; purpose: string; fields: string[]; sendTo: string; page: string | null; where: string };
/** How to reach the organisation, as far as the Brief knows it (each '' until known; `socials` the networks' names). */
export type SiteFilmContact = { email: string; phone: string; address: string; hours: string; socials: string[] };
export type SiteFilmVisitors = { action: string; goal: string; forms: SiteFilmForm[]; contact: SiteFilmContact };
/**
 * A heavy part of the kit the site uses, in words: its name (`label`, "Film"), what it is for as a sentence ends it (`role`, studio-shared `PART_ROLE`:
 * "film for openings, atmosphere and …") and the same as the film's chip says it (`does`: "For openings, atmosphere and …").
 */
export type SiteFilmPart = { part: Style; label: string; role: string; does: string };
/**
 * The design made in the background, once it has landed: its light palette, its two faces (font catalog keys), its buttons' shape, where it came from
 * (`source`: a saved design reused, `name` and `score` its own; else a new one, `name` and `idea` its family's), and whether Settings asked for saved looks
 * only when it was made (`savedOnly`: with no saved design reused, none could be used, and Studio designed a new one).
 */
export type SiteFilmLook = {
  palette: SitePalette; heading: string; body: string; summary: string; character: string;
  source: 'saved' | 'new'; name: string; score: number | null; idea: string; key: string; savedOnly: boolean;
  buttons: 'square' | 'rounded' | 'pill'; radius: number;
};
/**
 * How it feels: its voice (and what it avoids), its motion (`motion` the level, `moves` the person's own ideas for it), its imagery, the look's wishes
 * (`direction`, `fromPerson` when they are the person's words), the kit's heavy parts (`kit`, why them, `plain` a plain site asked for, `decided` Studio has
 * chosen them), the design once it has landed (`look`), and whether Studio is designing it now (`designing`: a LOOK job runs; the stage says so, from the
 * project's jobs).
 */
export type SiteFilmFeel = {
  voice: string; avoid: string; motion: 'calm' | 'lively' | 'bold'; moves: string[]; imagery: string; direction: string; fromPerson: boolean;
  kit: SiteFilmPart[]; why: string; plain: boolean; decided: boolean; look: SiteFilmLook | null; designing: boolean;
};
export type SiteFilm = { intro: SiteFilmIntro; pages: SiteFilmPage[]; visitors: SiteFilmVisitors; feel: SiteFilmFeel };

/** The site's type in words, for its chips. */
export const SITE_KIND: Record<string, string> = {
  business: 'Business', education: 'School or course', portfolio: 'Portfolio', hospitality: 'Restaurant, café or venue', event: 'Event',
  product: 'Product', nonprofit: 'Charity or cause', personal: 'Personal', other: 'Website',
};
/** The site's motion in words: its name, and what a visitor sees. */
export const SITE_MOTION: Record<SiteFilmFeel['motion'], [string, string]> = {
  calm: ['Calm', 'Things settle gently into place as you scroll'],
  lively: ['Lively', 'Sections glide in and pictures drift as you scroll'],
  bold: ['Bold', 'Big, confident moves that catch the eye'],
};
/** The site's pictures in words. */
export const SITE_IMAGERY: Record<string, string> = { photography: 'Photographs', illustration: 'Illustrations', abstract: 'Abstract shapes', typographic: 'Type alone, no pictures' };

const NO_INTRO: SiteFilmIntro = { name: '', idea: '', line: '', audience: '', industry: '', kind: '', action: '', goal: '' };
/** Nothing of the film (a site with no Brief yet; a film played again from nothing starts from it: ./site-stage.ts `siteFilmless`). */
export const EMPTY_SITE_FILM: SiteFilm = {
  intro: NO_INTRO, pages: [], visitors: { action: '', goal: '', forms: [], contact: { email: '', phone: '', address: '', hours: '', socials: [] } },
  feel: { voice: '', avoid: '', motion: 'lively', moves: [], imagery: '', direction: '', fromPerson: false, kit: [], why: '', plain: false, decided: false, look: null, designing: false },
};

/** The longest a site's name is drawn (a sentence written for a name is cut at a word: film.ts `titleOf`). */
const NAME_MAX = 80;
const one = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * A Brief as the film reads it: one stored before some of its parts existed (no `kit`, no `prepared`, no forms: a site interviewed earlier) is read through
 * the schema, its missing parts their defaults; a Brief the schema cannot read is drawn as far as it goes.
 */
function readable(b: SiteBrief): SiteBrief {
  if (b.site && b.pages && b.contact?.forms && b.content?.places && b.voice && b.design && b.motion && b.kit) return b;
  return siteBriefSchema.safeParse(b).data ?? b;
}

function introOf(b: SiteBrief, idea: string): SiteFilmIntro {
  const s = b.site;
  return {
    name: titleOf(one(s?.name) || 'Your site', NAME_MAX), idea: ideaOf(idea), line: one(s?.oneLiner), audience: one(s?.audience), industry: one(b.context?.industry),
    kind: SITE_KIND[s?.type ?? ''] ?? 'Website', action: one(s?.primaryAction?.label), goal: one(s?.primaryAction?.goal),
  };
}

/** The pages, home first (the address "/"), the rest in the Brief's order; each with the forms placed on it (studio-shared `assignForms`, as the build places them). */
function pagesOf(b: SiteBrief, placed: Record<string, string>): SiteFilmPage[] {
  const pages = (b.pages ?? []).map((p) => ({
    key: p.key, title: one(p.title), path: p.path, purpose: one(p.purpose), sections: (p.sections ?? []).map(one).filter(Boolean), home: p.path === '/',
    forms: (b.contact?.forms ?? []).filter((f) => placed[f.key] === p.key).map((f) => one(f.title)),
  }));
  return [...pages.filter((p) => p.home), ...pages.filter((p) => !p.home)];
}

function visitorsOf(b: SiteBrief, placed: Record<string, string>): SiteFilmVisitors {
  const places = b.content?.places ?? [], c = b.contact;
  const title = (k: string | undefined) => one(b.pages?.find((p) => p.key === k)?.title);
  return {
    action: one(b.site?.primaryAction?.label), goal: one(b.site?.primaryAction?.goal),
    forms: (c?.forms ?? []).map((f) => ({
      key: f.key, title: one(f.title), purpose: one(f.purpose), fields: (f.fields ?? []).map((x) => one(x.label)).filter(Boolean), sendTo: one(f.sendTo),
      page: placed[f.key] ?? null, where: title(placed[f.key]),
    })),
    contact: {
      email: one(c?.email), phone: one(c?.phone), address: one(c?.address) || one(places.map((p) => p.address).find((a) => one(a))),
      hours: one(places.map((p) => p.hours ?? '').find((h) => one(h))), socials: (c?.socials ?? []).map((s) => one(s.network)).filter(Boolean),
    },
  };
}

function lookOf(b: SiteBrief): SiteFilmLook | null {
  const p = b.prepared;
  if (!p?.look?.palette?.light || !p.look.type) return null;
  return {
    palette: p.look.palette.light, heading: p.look.type.heading, body: p.look.type.body, summary: one(p.look.summary), character: one(p.look.character),
    source: p.library ? 'saved' : 'new', name: one(p.library?.name ?? p.family?.name), score: p.library?.score ?? null, idea: one(p.family?.idea), key: p.key,
    savedOnly: !!p.savedOnly, buttons: p.look.shape?.buttons ?? 'rounded', radius: p.look.shape?.radius ?? 8,
  };
}

/** What a part of the kit is for, as the film's chip says it: "film for openings, …" → "For openings, …". */
const doesOf = (role: string) => { const at = role.indexOf(' for '); return at < 0 ? role : `For ${role.slice(at + 5)}`; };

function feelOf(b: SiteBrief): SiteFilmFeel {
  const parts = normaliseExperience(b.experience);
  const level = b.motion?.level;
  return {
    voice: one(b.voice?.tone), avoid: one(b.voice?.avoid), motion: level === 'calm' || level === 'bold' ? level : 'lively', moves: (b.motion?.ideas ?? []).map(one).filter(Boolean).slice(0, 3),
    imagery: b.design?.imagery ?? '', direction: one(b.design?.direction), fromPerson: !!b.design?.fromPerson,
    kit: parts.map((part) => ({ part, label: PART_LABEL[part], role: PART_ROLE[part], does: doesOf(PART_ROLE[part]) })),
    why: one(b.kit?.why), plain: !!b.kit?.plain, decided: !!b.kit?.decided || parts.length > 0, look: lookOf(b), designing: false,
  };
}

const memo = new WeakMap<SiteBrief, Map<string, SiteFilm>>();

/** The film of a website's Brief. `idea`: the person's own words for the site (the conversation's first). Kept per Brief and idea. */
export function siteFilmOf(stored: SiteBrief, idea = ''): SiteFilm {
  let m = memo.get(stored);
  if (!m) { m = new Map(); memo.set(stored, m); }
  const hit = m.get(idea);
  if (hit) return hit;
  const b = readable(stored), placed = b.pages?.length ? assignForms(b) : {};
  const film: SiteFilm = { intro: introOf(b, idea), pages: pagesOf(b, placed), visitors: visitorsOf(b, placed), feel: feelOf(b) };
  if (m.size > 8) m.clear();
  m.set(idea, film);
  return film;
}

const designs = new WeakMap<SiteFilm, SiteFilm>();
/** The film with Studio designing its look now (or not): kept per film, so a stage made again from the same pays once. */
export function withDesigning(f: SiteFilm, on: boolean): SiteFilm {
  if (f.feel.designing === on) return f;
  let out = designs.get(f);
  if (!out) designs.set(f, (out = { ...f, feel: { ...f.feel, designing: on } }));
  return out;
}

/* ---------- what each scene shows ---------- */

/** The site's chips by their place (who it is for 0, its field 1, its kind 2: `intro:chip:<i>` keeps its number), the ones it has; its kind once Studio has read the idea. */
export function siteChips(i: SiteFilmIntro): { i: number; field: 'audience' | 'industry' | 'kind'; text: string }[] {
  const kind = understood(i) ? i.kind : '';
  return ([['audience', i.audience], ['industry', i.industry], ['kind', kind]] as const).flatMap(([field, text], n) => (text ? [{ i: n, field, text }] : []));
}
/**
 * The parts of the site's poster it has, by the keys they are revealed by, in the order they come in (theater/poster.tsx: an app's poster's parts, ./film.ts
 * `introParts`): its name, its brand (the band washing into the site's own colours and faces, once its design has landed: `look`), the person's idea, Studio's
 * line (once it is its own), each fact, the main action.
 */
export const siteIntroParts = (i: SiteFilmIntro, look = false): string[] => [
  ...(i.name ? ['intro:name'] : []), ...(i.name && look ? ['intro:brand'] : []), ...(i.idea ? ['intro:idea'] : []), ...(understood(i) ? ['intro:line'] : []),
  ...siteChips(i).map((c) => `intro:chip:${c.i}`), ...(i.action ? ['intro:action'] : []),
];
/** What visitors do has a card of its own (the main button, how to reach the organisation): once either is known. */
export const hasVisitorsCard = (v: SiteFilmVisitors) => !!v.action || contactRows(v.contact).length > 0;
/** How to reach the organisation, a row each it has: its kind (the icon), its words. */
export function contactRows(c: SiteFilmContact): { kind: 'phone' | 'email' | 'address' | 'hours' | 'socials'; text: string }[] {
  return [
    ...(c.phone ? [{ kind: 'phone' as const, text: c.phone }] : []), ...(c.email ? [{ kind: 'email' as const, text: c.email }] : []),
    ...(c.address ? [{ kind: 'address' as const, text: c.address }] : []), ...(c.hours ? [{ kind: 'hours' as const, text: c.hours }] : []),
    ...(c.socials.length ? [{ kind: 'socials' as const, text: c.socials.join(' · ') }] : []),
  ];
}
/** Where a form's messages go, in words. */
export const sendsTo = (f: Pick<SiteFilmForm, 'sendTo'>) => (f.sendTo ? `Messages go to ${f.sendTo}` : 'Messages go to your account’s email');
/** The words of how it feels are written (its voice, the look's wishes or the kit chosen): until then its scene shows only the design, once that has landed. */
export const feelWritten = (f: SiteFilmFeel) => !!f.voice || !!f.direction || f.decided;
/** How it feels has a scene: its words are written, or the design has landed. */
export const feelShown = (f: SiteFilmFeel) => feelWritten(f) || !!f.look;
/** A score as the film says it: "8/10", "8.5/10". */
const scoreWords = (n: number) => `${Math.round(n * 10) / 10}/10`;
/**
 * Where the design came from, in words: "Reusing the saved design “Harbour” · 8/10"; with Settings asking for saved looks only and none that fits, that
 * Studio designed a new one; else "A new design: <its family's idea>".
 */
export function lookFrom(l: SiteFilmLook): string {
  if (l.source === 'saved') return `Reusing the saved design “${l.name || 'Untitled'}”${l.score !== null ? ` · ${scoreWords(l.score)}` : ''}`;
  if (l.savedOnly) return 'Settings allow saved looks only, but no saved design fits this site, so Studio designed a new one';
  const idea = l.idea || l.name;
  return idea ? `A new design: ${idea}` : 'A new design, made for this site';
}

/* ---------- what plays: a change to one of these is a change the film plays ---------- */

/** A line as it is told: trimmed, with no full stop (or other closing mark) at its end, so a line that only gained one does not play again. */
const told = (s: string) => s.replace(/[\s.,;:…!?]+$/u, '').trim();
/** The poster: its words, as told (not the person's idea: it is theirs; its kind once Studio has read the idea, as the poster shows it). */
export const siteIntroSig = (i: SiteFilmIntro) => JSON.stringify([i.name, i.line, i.audience, i.industry, understood(i) ? i.kind : '', i.action].map(told));
export const sitePageSig = (p: SiteFilmPage) => JSON.stringify([p.title, p.path, told(p.purpose), p.sections.map(told), p.forms]);
/** What visitors do: its own card (the main button, what it is for, how to reach the organisation); each form plays on its own (`siteFormSig`). */
export const visitorsSig = (v: SiteFilmVisitors) => JSON.stringify([v.action, told(v.goal), contactRows(v.contact)]);
export const siteFormSig = (f: SiteFilmForm) => JSON.stringify([f.title, told(f.purpose), f.fields, f.sendTo, f.page]);
/** How it feels, in words (the design's arrival plays on its own: ./site-stage.ts; whether Studio is designing it now follows silently). */
export const feelSig = (f: SiteFilmFeel) => JSON.stringify([
  told(f.voice), told(f.avoid), feelWritten(f) ? f.motion : '', f.moves, f.kit.map((k) => k.part), f.plain, f.decided, told(f.why), told(f.direction), f.imagery,
]);

/** What the character says, at most this long (else something shorter). */
const SAY_MAX = 40;
const fit = (s: string, short: string) => (s && s.length <= SAY_MAX ? s : short);
/** What the character says (at most 40 characters, else a count): "Meet Harbour Hearth", "4 pages: Home, Menu, …", "Book a table", "Film and depth". */
export const siteSays = {
  intro: (i: SiteFilmIntro) => fit(`Meet ${i.name}`, 'Meet your site'),
  pages: (ps: SiteFilmPage[]) => (!ps.length ? '' : ps.length === 1 ? fit(`One page: ${ps[0].title}`, 'One page') : fit(`${ps.length} pages: ${ps.map((p) => p.title).join(', ')}`, `${ps.length} pages`)),
  visitors: (v: SiteFilmVisitors) => fit(v.action || (v.forms[0]?.title ?? ''), 'What visitors do'),
  feel: (f: SiteFilmFeel) => (f.kit.length ? fit(listOf(f.kit.map((k) => k.label)), 'How it feels') : fit(f.voice, 'How it feels')),
  /** The design's arrival: where it came from. */
  look: (l: SiteFilmLook) => (l.source === 'saved' ? fit(`Reusing “${l.name}”`, 'A saved design') : l.savedOnly ? 'No saved design fits: a new one' : 'A new design'),
  /** The poster washing into the site's colours. */
  wash: 'In its own colours',
  changed: 'Changed here',
  renamed: (name: string) => fit(`Now called ${name}`, 'A new name'),
  /** What came into a scene drawn before: its names ("New: Gallery"), else how many ("A new page", "2 new forms"). */
  added: (labels: string[], kind: 'page' | 'form') => fit(`New: ${labels.join(', ')}`, labels.length === 1 ? `A new ${kind}` : `${labels.length} new ${kind}s`),
};
