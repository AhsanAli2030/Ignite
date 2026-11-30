/**
 * One kit for every website. Besides the ordinary moves, a site can use three heavy parts: film (`cinematic`), depth
 * (`depth`, 3D parallax without WebGL) and live 3D (`webgl`). Studio chooses which ones a site uses from what the
 * organisation needs, and the person's own words always win. This file is the code half of that choice, shared by the
 * interviewer, the API and the web:
 *
 * - kitWords: what a person's words ask for or rule out ("a film of the kitchen", "no 3D", "keep it simple"), clause by
 *   clause. English only: in another language the interviewer's own judgement stands.
 * - hearKit: those words applied to what was heard before, the latest word on each part winning.
 * - kitFit: the usual parts for this kind of organisation (the Premium recipes), when Studio has nothing better; none for a kind no recipe names.
 * - settleKit: the parts a site ends with: Studio's choice, plus what the person asked for, minus what they ruled
 *   out; only what they asked for when they asked for a plain site.
 * - lateAsk: a change asked for after the plan that needs a part the plan was made without.
 *
 * Plain regular expressions with look-aheads only (no look-behinds): this file ships to the browser too.
 */
import { normaliseExperience, type SiteBrief, type Style } from './brief';

/* ---------------------------------------------------------------- names */

/** The parts in the person's words. */
export const PART_LABEL: Record<Style, string> = { cinematic: 'Film', depth: 'Depth', webgl: 'Live 3D' };
/** What each part is for, as a sentence ends: "… film for openings and atmosphere". */
export const PART_ROLE: Record<Style, string> = {
  cinematic: 'film for openings, atmosphere and the moments people should feel',
  depth: 'depth for worlds you scroll into and things that come apart',
  webgl: 'live 3D for the things visitors can turn, zoom and look at closely',
};
/** "Film · Depth", or "" for none. */
export const partsLabel = (parts: readonly Style[]) => normaliseExperience(parts).map((p) => PART_LABEL[p]).join(' · ');
/** "film", "film and depth", "film, depth and live 3D". */
export function partsSentence(parts: readonly Style[]): string {
  const xs = normaliseExperience(parts).map((p) => PART_LABEL[p].toLowerCase().replace('3d', '3D'));
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/* ---------------------------------------------------------------- the words */

/** One thing a person's words said about the kit. `any3d`: a bare "3D", which either 3D part answers. */
export type KitWord =
  | { kind: 'ask' | 'refuse'; part: Style; firm: boolean; any3d?: boolean; text: string }
  | { kind: 'plain' | 'full'; text: string };

/** Text to read: `plain: false` for an option the person picked (Studio wrote its words: only parts count, never "plain"); `negative` for a "what to avoid" field (every part it names is ruled out). */
export type KitUtterance = { text: string; plain?: boolean; negative?: boolean };

const B = '(^|[^\\p{L}\\p{N}])';
const E = '(?=$|[^\\p{L}\\p{N}])';
const D3 = '3-?d';
const rx = (bodies: string[]) => new RegExp(`${B}(${bodies.join('|')})${E}`, 'giu');

/** Words that name something else: a video call, film photography, 3D printing, an in-depth guide. */
const NEVER = rx([
  'video[- ]?(?:calls?|chats?|consultations?|appointments?|conferenc\\w*|meetings?|games?|gaming|production\\w*|producers?|editing|editors?|marketing|agenc(?:y|ies)|studios?|lessons?|courses?|tutorials?|classes|interviews?|doorbells?|surveillance|cameras?|cctv|streaming|tapes?|shops?|stores?|rentals?|content|creators?|assessments?|visits?)',
  'videograph\\w*',
  '(?:youtube|vimeo|tiktok|instagram|facebook)(?: (?:channel|page|account|videos?|reels?|clips?|shorts))?',
  'film[- ]?(?:festivals?|photograph\\w*|cameras?|labs?|schools?|clubs?|stock|rolls?|production\\w*|studios?|makers?|making|crews?|directors?|industry|society|screenings?|nights?|developing|processing|scanning|negatives?|posters?)',
  '(?:cling|window|plastic|protective|tint(?:ed|ing)?|privacy|solar|vinyl|lamination|laminating|wrap) films?',
  'film-?makers?', 'filmmaking', 'square footage', 'security footage', 'cctv footage', 'bodycam footage',
  '(?:fishing|instagram|facebook) reels?',
  'in-?depth', 'depth of (?:experience|knowledge|expertise|field|flavou?r|character|understanding|feeling)',
  '(?:water|pool|tread|snow|sea|dive|diving|sleep) depths?',
  `${D3}[- ]?(?:print\\w*|printers?|printed|scanners?|glasses|cinema|movies?|tv|secure)`,
]);

type Term = { part: Style | 'motion' | 'any3d'; firm: boolean; re: RegExp };
/** In order: what is matched first is masked, so "3D parallax" is never also a bare "3D". */
const TERMS: Term[] = [
  { part: 'depth', firm: true, re: rx([`${D3} parallax`, `parallax ${D3}`, 'parallax (?:depth|layers?)', '(?:sense|feel|feeling|illusion) of depth', 'depth (?:effects?|as you scroll|on scroll|when (?:you )?scroll(?:ing)?|scrolling)', '(?:layered|drawn|illustrated|painted|hand-?drawn) (?:landscapes?|worlds?|scenes?|scenery)', 'dioramas?', '(?:photos?|pictures?|images?) (?:cut|set|split|separated) into (?:layers|planes)']) },
  { part: 'webgl', firm: true, re: rx(['webgl', 'three\\.?js', `(?:real-?time|live|interactive) ${D3}`, `${D3}[- ]?(?:models?|viewers?|configurators?|scenes?|showrooms?|tours?|objects?|renders?|renderings?|scans?|products?|views?|animations?|graphics|walk-?throughs?|worlds?|experiences?|versions?|visuali[sz]ations?)`, '360(?:°| ?-?degrees?| ?views?| ?spins?| ?tours?| ?rotations?)', '(?:product )?configurators?', 'glb', 'gltf']) },
  { part: 'cinematic', firm: true, re: rx(['videos?', 'video-?led', 'footage', 'films?', 'filmed', 'filming', 'showreels?', '(?:video|film|sizzle|brand|highlight|music) reels?', '(?:short|video|film) clips?', 'clips? of', 'drone (?:shots?|footage|videos?)', 'time-?lapses?', 'slow[- ]?motion', 'moving (?:pictures|images|photos)', 'cinemagraphs?']) },
  { part: 'cinematic', firm: false, re: rx(['cinematic', 'cinema-?like', 'filmic', 'movie-?like', 'like (?:a|an) (?:film|movie|trailer)', 'trailers?']) },
  { part: 'depth', firm: false, re: rx(['parallax(?:es)?(?: scroll\\w*| effects?)?']) },
  { part: 'any3d', firm: true, re: rx([D3]) },
  // "no animation", "without effects": a plain site, but only when the "no" is right there (not "no flashy animations")
  { part: 'motion', firm: true, re: rx(['animations?', 'animated', 'effects', 'special effects', 'motion', 'movement', 'moving parts', 'bells and whistles', 'gimmicks', 'scroll(?:ing)? effects', 'transitions']) },
];

/** A plain site, said outright. "Nothing flashy", "a simple website" and "a minimal look" are not plain. */
const PLAIN = rx([
  'keep (?:it|things|the site|the website|everything|it all) (?:very |really |nice and |super |quite )?(?:simple|plain|basic|static|still)',
  'nothing (?:animated|moving|that moves)',
  '(?:just|only) (?:plain )?text', 'text[- ]?only',
  '(?:keep it|make it|completely|totally|fully|purely) static',
  'plain (?:and simple )?(?:site|website|page)',
  // the movement question's own answer: "Completely plain and static" (picked or typed)
  '(?:completely|totally|entirely|purely) plain', 'plain and (?:static|still)', '(?:static|still) and plain',
]);
/** "Go all out": nothing held back, so a plain site said earlier no longer holds. */
const FULL = rx([
  'go all out', 'all the bells and whistles', 'pull out all the stops', 'make it (?:impressive|stunning|spectacular|unforgettable|memorable|wow)',
  '(?:the )?wow (?:factor|effect)', 'the full works', 'as (?:fancy|impressive) as (?:you can|possible)', 'use everything', 'blow (?:them|people|visitors|everyone) away',
]);

/** Words that turn what follows into a refusal (the person's "no"). */
const CUE_1 = new Set(['no', 'not', 'never', 'without', 'avoid', 'avoiding', 'hate', 'hates', 'dislike', 'dislikes', "don't", 'dont', "doesn't", 'doesnt', "won't", 'wont', 'skip', 'none', 'nothing', 'remove', 'removing', 'drop', 'delete', 'less', 'minus', 'exclude', 'excluding', 'cut', 'nor', 'neither', 'zero', 'stop', 'lose', 'ditch', 'scrap']);
const CUE_2 = new Set(['do not', 'does not', 'rather not', 'tired of', 'sick of', 'take out', 'instead of', 'leave out', 'rid of', 'no more', 'not any', 'get rid', 'away from']);
/** Right after a cue, these make it something else: "not too much video", "not only photos", "no more than one". */
const NEUTRAL_AFTER = new Set(['too', 'so', 'that', 'only', 'just', 'sure', 'overly', 'necessarily', 'always', 'than']);
/** Right after a cue, these make it an ask: "don't mind a film". */
const ASK_AFTER = new Set(['mind', 'forget']);
/** Between a cue and a part, these start a new wish: "remove the photos and add a video". Not right after the cue ("don't want video"). */
const RESET = new Set(['add', 'adding', 'with', 'use', 'using', 'include', 'including', 'put', 'show', 'showing', 'make', 'making', 'have', 'having', 'want', 'plus', 'instead', 'rather', 'prefer', 'love', 'like', 'need', 'needs', 'but', 'replace', 'swap']);
/** Between two parts, only these carry a "no" from the first to the second ("no video or 3D"). */
const CONNECT = new Set(['or', 'nor', 'and', 'any', 'no', 'either', 'neither', 'also', 'even', 'the', 'fancy', 'flashy']);
/** After a part, these rule it out: "video isn't needed", "3D, no thanks". */
const AFTER_REFUSE = /^(?:(?:is |are )?(?:not|n't) (?:needed|necessary|wanted|important|required|for us|a priority|our thing)|isn't (?:needed|necessary|wanted|for us)|aren't (?:needed|necessary|wanted|for us)|unnecessary|overkill|no thanks|no thank you|not needed|not necessary|can go|please no)\b/;
/** A "no" that is about one page or one section ("no video on the contact page") is not about the site. */
const SCOPED = /\b(?:on|in|for|at)\s+(?:the|our|my|each|every|that|this|a)?\s*[\p{L}-]+\s+(?:page|pages|section|sections|form|footer|header|menu|bit|part|slide)\b/u;

type Token = { word: string; start: number; end: number; comma?: boolean };
const tokens = (s: string): Token[] => [...s.matchAll(/[\p{L}\p{N}'’-]+|,/gu)].map((m) => ({ word: m[0].replace(/’/g, "'"), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, comma: m[0] === ',' }));

/** The clauses of a text, in order: sentences, and the halves of "x, but y". */
export function kitClauses(text: string): string[] {
  const norm = text.replace(/[‘’]/g, "'").replace(/[‐‑‒–—]/g, '-').replace(/&/g, ' and ');
  return norm.split(/[.!?;\n]+/).flatMap((s) => s.split(/,?\s+\b(?:but|except|though|although|however|whereas)\b\s+/i)).map((s) => s.trim()).filter(Boolean);
}

type Hit = { part: Term['part']; firm: boolean; start: number; end: number; text: string };

/** Every part named in a clause, with the masking order of TERMS. */
function hitsOf(clause: string): Hit[] {
  let work = clause.toLowerCase();
  const mask = (s: number, e: number) => { work = work.slice(0, s) + ' '.repeat(e - s) + work.slice(e); };
  for (const m of work.matchAll(NEVER)) mask((m.index ?? 0) + m[1].length, (m.index ?? 0) + m[0].length);
  const hits: Hit[] = [];
  for (const t of TERMS) {
    t.re.lastIndex = 0;
    for (const m of [...work.matchAll(t.re)]) {
      const s = (m.index ?? 0) + m[1].length;
      const e = (m.index ?? 0) + m[0].length;
      hits.push({ part: t.part, firm: t.firm, start: s, end: e, text: clause.slice(s, e) });
      mask(s, e);
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

/** A hit's reading: asked for, ruled out or neither; `direct` when the "no" is right before it ("no animation", not "no flashy animation"). */
type Pol = { p: 'ask' | 'refuse' | 'none'; direct: boolean };
const FILLER = new Set(['any', 'the', 'more', 'of', 'all', 'much', 'other', 'real']);
/** The verb a "no" governs: "don't want …", "don't use …". */
const CUE_VERB = new Set(['want', 'use', 'need', 'have', 'like', 'include', 'add', 'put', 'show']);

/** Whether a hit is refused, asked for or neither, from the words around it. */
function polarity(clause: string, toks: Token[], hits: Hit[], i: number, decided: Pol[]): Pol {
  const h = hits[i];
  const lower = clause.toLowerCase();
  const before = toks.filter((t) => t.end <= h.start);
  // walk back at most six words to a "no", stopping at a comma or at another part of the kit
  for (let k = before.length - 1, words = 0; k >= 0 && words < 6; k--) {
    const t = before[k];
    if (t.comma) break;
    const prev = hits.slice(0, i).reverse().find((x) => x.end <= h.start && x.start >= t.start);
    if (prev) {
      // another part sits between: the "no" reaches this one only through "or", "and", "no", …
      const j = hits.indexOf(prev);
      const between = toks.filter((x) => x.start >= prev.end && x.end <= h.start);
      if (between.every((x) => CONNECT.has(x.word.toLowerCase()))) return decided[j].p === 'refuse' ? decided[j] : { p: 'ask', direct: false };
      break;
    }
    const w = t.word.toLowerCase();
    const prevWord = k > 0 ? before[k - 1].word.toLowerCase() : '';
    const isCue = CUE_1.has(w) || CUE_2.has(`${prevWord} ${w}`) || (w === 'of' && ['tired', 'sick', 'instead', 'rid'].includes(prevWord)) || (w === 'out' && ['take', 'leave'].includes(prevWord));
    if (isCue) {
      const after = toks.filter((x) => x.start >= t.end && x.end <= h.start).map((x) => x.word.toLowerCase());
      const next = after[0];
      if (next && ASK_AFTER.has(next)) return { p: 'ask', direct: false };
      if (next && (NEUTRAL_AFTER.has(next) || (next === 'more' && after[1] === 'than'))) return { p: 'none', direct: false };
      if (after.slice(1).some((x) => RESET.has(x))) return { p: 'ask', direct: false };
      if (SCOPED.test(lower.slice(h.end))) return { p: 'none', direct: false };
      // "don't want any animation", "don't use effects": the cue's own verb doesn't make it less direct
      return { p: 'refuse', direct: after.slice(after[0] && CUE_VERB.has(after[0]) ? 1 : 0).every((x) => FILLER.has(x)) };
    }
    words++;
  }
  const rest = lower.slice(h.end).replace(/^[\s,:-]+/, '');
  if (AFTER_REFUSE.test(rest)) return { p: 'refuse', direct: true };
  return { p: 'ask', direct: false };
}

/**
 * What a text says about the kit, clause by clause, in order. `firm`: only words that clearly name a part (a late
 * ask: "parallax" or "cinematic" alone can be made with the ordinary moves).
 */
export function kitWords(text: string, opts: { firm?: boolean; plain?: boolean; negative?: boolean } = {}): KitWord[] {
  const out: KitWord[] = [];
  for (const clause of kitClauses(text)) {
    const lower = clause.toLowerCase();
    const hits = hitsOf(clause).filter((h) => !opts.firm || h.firm);
    const toks = tokens(clause);
    const decided: Pol[] = [];
    const words: { at: number; w: KitWord }[] = [];
    hits.forEach((h, i) => {
      const pol: Pol = opts.negative ? { p: h.part === 'motion' ? 'none' : 'refuse', direct: false } : polarity(clause, toks, hits, i, decided);
      decided.push(pol);
      const p = pol.p;
      if (p === 'none') return;
      if (h.part === 'motion') {
        // "no animation", "without effects": a plain site, only when the "no" is right there ("no flashy animations" is taste)
        if (p === 'refuse' && pol.direct && opts.plain !== false && !opts.firm) words.push({ at: h.start, w: { kind: 'plain', text: clause } });
        return;
      }
      if (h.part === 'any3d') {
        // a bare "3D": live 3D, or depth when the clause is about scrolling; ruling it out rules out both
        if (p === 'refuse') for (const part of ['depth', 'webgl'] as const) words.push({ at: h.start, w: { kind: 'refuse', part, firm: true, any3d: true, text: clause } });
        else words.push({ at: h.start, w: { kind: 'ask', part: /scroll|parallax|layer|depth/.test(lower) ? 'depth' : 'webgl', firm: true, any3d: true, text: clause } });
        return;
      }
      words.push({ at: h.start, w: { kind: p, part: h.part, firm: h.firm, text: clause } });
    });
    if (opts.plain !== false && !opts.negative && !opts.firm) {
      PLAIN.lastIndex = 0;
      for (const m of lower.matchAll(PLAIN)) if (!SCOPED.test(lower.slice((m.index ?? 0) + m[0].length))) words.push({ at: (m.index ?? 0) + m[1].length, w: { kind: 'plain', text: clause } });
      FULL.lastIndex = 0;
      for (const m of lower.matchAll(FULL)) if (!/\b(?:no|not|without|don't|never)\s+(?:\w+\s+)?$/.test(lower.slice(0, (m.index ?? 0) + m[1].length))) words.push({ at: (m.index ?? 0) + m[1].length, w: { kind: 'full', text: clause } });
    }
    out.push(...words.sort((a, b) => a.at - b.at).map((x) => x.w));
  }
  return out;
}

/* ---------------------------------------------------------------- what was heard */

export type KitSaid = { text: string; ask: Style[]; refuse: Style[]; plain: boolean };
export type KitHeard = { asked: Style[]; refused: Style[]; plain: boolean; said: KitSaid[] };
/** What was heard, as any reader holds it (the API compiles without strict null checks, so its fields read as optional). */
export type KitHeardLike = { asked?: readonly Style[]; refused?: readonly Style[]; plain?: boolean; said?: readonly { text: string; ask?: readonly Style[]; refuse?: readonly Style[]; plain?: boolean }[] };
const saidOf = (s: NonNullable<KitHeardLike['said']>[number]): KitSaid => ({ text: s.text, ask: normaliseExperience(s.ask ?? []), refuse: normaliseExperience(s.refuse ?? []), plain: !!s.plain });

const MAX_SAID = 8;
const quote = (s: string) => { const t = s.trim().replace(/\s+/g, ' '); return t.length > 140 ? `${t.slice(0, 137).trimEnd()}…` : t; };

/** The words applied in order to what was heard before: the latest word on each part wins. */
export function hearKit<K extends KitHeardLike>(kit: K, utterances: KitUtterance[]): K & KitHeard {
  let asked = normaliseExperience(kit.asked ?? []);
  let refused = normaliseExperience(kit.refused ?? []);
  let plain = !!kit.plain;
  const said = (kit.said ?? []).map(saidOf);
  for (const u of utterances) {
    const words = kitWords(u.text, { plain: u.plain, negative: u.negative });
    const byClause = new Map<string, KitSaid>();
    for (const w of words) {
      const s = byClause.get(w.text) ?? { text: quote(w.text), ask: [], refuse: [], plain: false };
      if (w.kind === 'ask') {
        asked = normaliseExperience([...asked, w.part]);
        refused = refused.filter((x) => x !== w.part);
        s.ask = normaliseExperience([...s.ask, w.part]);
        s.refuse = s.refuse.filter((x) => x !== w.part);
      } else if (w.kind === 'refuse') {
        refused = normaliseExperience([...refused, w.part]);
        asked = asked.filter((x) => x !== w.part);
        s.refuse = normaliseExperience([...s.refuse, w.part]);
        s.ask = s.ask.filter((x) => x !== w.part);
      } else if (w.kind === 'plain') {
        plain = true;
        s.plain = true;
      } else {
        plain = false;
      }
      byClause.set(w.text, s);
    }
    for (const s of byClause.values()) {
      const i = said.findIndex((x) => x.text === s.text);
      if (i >= 0) said.splice(i, 1);
      said.push(s);
    }
  }
  return { ...kit, asked, refused, plain, said: said.slice(-MAX_SAID) };
}

/** The parts a site ends with: Studio's choice and what the person asked for, without what they ruled out. A plain site: only what they asked for. */
export function settleKit(choice: readonly Style[], heard: Pick<KitHeardLike, 'asked' | 'refused' | 'plain'>): Style[] {
  const refused = heard.refused ?? [];
  return normaliseExperience([...(heard.plain ? [] : choice), ...(heard.asked ?? [])]).filter((s) => !refused.includes(s));
}

/** One or two sentences on what the parts are for, when the interviewer wrote none (or the person's words changed the parts). */
export function kitWhy(parts: readonly Style[], heard: Pick<KitHeardLike, 'plain' | 'said'>): string {
  const asked = (heard.said ?? []).filter((s) => s.ask?.length).slice(-2).map((s) => `“${s.text}”`);
  if (!parts.length) return heard.plain ? 'A calm site with no film or 3D, as you asked.' : '';
  // one sentence a part: the roles have commas of their own
  const roles = normaliseExperience(parts).map((p) => `${PART_ROLE[p].charAt(0).toUpperCase()}${PART_ROLE[p].slice(1)}.`);
  return `${roles.join(' ')}${asked.length ? ` As you asked: ${asked.join(', ')}.` : ''}`;
}

/**
 * The person's answers to a round, as text to read: typed words (everything) and picked options (parts only), except an option picked on the question
 * about movement (`dimension` motion): that is the person's own choice of how much the site moves, so "Completely plain and static" makes a plain site
 * (2026-11-27: a law firm picked it and still got depth, because a pick never counted as plain).
 */
export function answerUtterances(questions: { id: string; dimension?: string }[], answers: { id: string; selected?: string[]; other?: string }[], note = ''): KitUtterance[] {
  const out: KitUtterance[] = [];
  for (const q of questions) {
    const a = answers.find((x) => x.id === q.id);
    for (const label of a?.selected ?? []) out.push(q.dimension === 'motion' ? { text: label } : { text: label, plain: false });
    if (a?.other?.trim()) out.push({ text: a.other });
  }
  if (note.trim()) out.push({ text: note });
  return out;
}

/* ---------------------------------------------------------------- the Brief page */

/** The free-text clauses of a brief that say what the person wants, and those that say what to avoid: compared loosely, read as written. */
function briefClauses(b: Pick<SiteBrief, 'site' | 'context' | 'design' | 'content' | 'pages' | 'motion'>): { want: Map<string, string>; avoid: Map<string, string> } {
  const want = [b.site.oneLiner, b.context.goals, b.design.direction, b.content.story, ...b.content.offerings.flatMap((o) => [o.title, o.text]), ...b.pages.flatMap((p) => [p.purpose, ...p.sections]), ...b.motion.ideas];
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const map = (xs: string[]) => new Map(xs.flatMap(kitClauses).map((c) => [norm(c), c] as const).filter(([k]) => k));
  return { want: map(want), avoid: map([b.design.avoid]) };
}

/** What a person added in a Brief save, as text to read: new clauses only, so words already there are never heard twice. */
export function addedUtterances(before: Parameters<typeof briefClauses>[0], after: Parameters<typeof briefClauses>[0]): KitUtterance[] {
  const a = briefClauses(before);
  const b = briefClauses(after);
  return [
    ...[...b.want].filter(([k]) => !a.want.has(k)).map(([, text]) => ({ text })),
    ...[...b.avoid].filter(([k]) => !a.avoid.has(k)).map(([, text]) => ({ text, negative: true })),
  ];
}

/* ---------------------------------------------------------------- the usual parts for this kind of organisation */

export type KitFitKind = 'technical' | 'sober' | 'product' | 'venue' | 'place' | 'studio' | 'cause' | 'default';
export type KitFit = { kind: KitFitKind; parts: Style[]; why: string };

/** The Premium recipes, by kind of organisation. A tie goes to the earlier row (a product beats a studio). */
const FIT: { kind: KitFitKind; parts: Style[]; words: string[]; types: SiteBrief['site']['type'][]; why: string }[] = [
  { kind: 'technical', parts: ['depth', 'webgl'], types: [], why: 'a product that has no physical form: how it works drawn in depth and live 3D',
    words: ['software', 'saas', 'apps?', 'apis?', 'sdks?', 'developer tools?', 'devtools?', 'ai', 'machine learning', 'analytics', 'cloud', 'fintech', 'crypto\\w*', 'blockchain', 'cyber\\w*', 'startups?', 'deep tech', 'robotics', 'semiconductors?', 'quantum'] },
  { kind: 'sober', parts: ['depth'], types: [], why: 'a practice people trust: calm depth, nothing loud',
    words: ['law firm', 'legal', 'solicitors?', 'attorneys?', 'lawyers?', 'barristers?', 'probate', 'clinics?', 'medical', 'doctors?', 'surgery', 'dental', 'dentists?', 'dentistry', 'orthodont\\w*', 'physio\\w*', 'osteopath\\w*', 'chiropract\\w*', 'therap\\w*', 'counsel\\w*', 'psycholog\\w*', 'psychiatr\\w*', 'pharmac\\w*', 'insurance', 'insurers?', 'brokers?', 'accountan\\w*', 'accounting', 'bookkeep\\w*', 'tax', 'audit\\w*', 'financial advi\\w*', 'mortgages?', 'funeral\\w*', 'care homes?', 'vets?', 'veterinar\\w*', 'opticians?', 'optometr\\w*', 'plumb\\w*', 'electricians?', 'roof\\w*', 'locksmiths?', 'cleaning', 'removals?', 'hvac', 'recruitment', 'consultan\\w*', 'compliance'] },
  { kind: 'product', parts: ['cinematic', 'depth', 'webgl'], types: ['product'], why: 'a product people want to hold: film of it in use, how it is made in depth, and the thing itself in live 3D',
    words: ['furniture', 'chairs?', 'sofas?', 'lamps?', 'lighting', 'audio', 'speakers?', 'headphones?', 'hi-?fi', 'turntables?', 'cameras?', 'lens(?:es)?', 'bikes?', 'bicycles?', 'e-?bikes?', 'watches', 'watchmak\\w*', 'wristwatch\\w*', 'knives', 'knife', 'cookware', 'kettles?', 'espresso machines?', 'coffee machines?', 'sneakers?', 'trainers', 'shoes?', 'footwear', 'handbags?', 'luggage', 'eyewear', 'sunglasses', 'jewel\\w*', 'homeware', 'instruments?', 'guitars?', 'synth\\w*', 'scooters?', 'surfboards?', 'skateboards?', 'tents?', 'backpacks?', 'perfumes?', 'fragrances?', 'skincare', 'cosmetics', 'hardware', 'devices?', 'gadgets?', 'electronics', 'robots?', 'products?', 'vehicles?', 'cars?', 'boats?', 'yachts?', 'appliances?', 'toys?', 'gear'] },
  { kind: 'venue', parts: ['cinematic', 'webgl'], types: [], why: 'a place people come to taste and feel: film of the room and the service, the signature thing in live 3D',
    words: ['restaurants?', 'bistros?', 'brasseries?', 'diners?', 'eater(?:y|ies)', 'trattorias?', 'pizzerias?', 'taquerias?', 'tapas', 'bars?', 'pubs?', 'cocktails?', 'taprooms?', 'brewer(?:y|ies)', 'distiller(?:y|ies)', 'bakery', 'bakeries', 'patisseries?', 'caf(?:e|é)s?', 'coffee (?:shops?|houses?|roasters?)', 'roaster(?:y|ies)', 'food trucks?', 'street food', 'supper clubs?', 'nightclubs?', 'venues?', 'theatres?', 'theaters?', 'cinemas?', 'gigs?', 'concerts?', 'catering', 'caterers?', 'delis?', 'delicatessens?', 'ice cream', 'gelato', 'juice bars?', 'tea rooms?', 'chocolatiers?'] },
  { kind: 'place', parts: ['cinematic', 'depth'], types: ['hospitality', 'event', 'education'], why: 'a place people travel to: film of it, and the place as a world you scroll into',
    words: ['hotels?', 'lodges?', 'inns?', 'guest ?houses?', 'b and b', 'bed and breakfast', 'resorts?', 'retreats?', 'hostels?', 'cabins?', 'cottages?', 'glamping', 'camp(?:site|ing|grounds?)s?', 'villas?', 'vineyards?', 'winer(?:y|ies)', 'wine estates?', 'farms?', 'gardens?', 'garden centres?', 'surf\\w*', 'div(?:e|ing) (?:schools?|centres?|centers?)', 'ski\\w*', 'trails?', 'hik\\w*', 'walking tours?', 'tours?', 'travel', 'tourism', 'safaris?', 'islands?', 'spas?', 'wellness', 'yoga', 'pilates', 'salons?', 'barbers?', 'barbershops?', 'schools?', 'universit(?:y|ies)', 'colleges?', 'campus(?:es)?', 'nurser(?:y|ies)', 'churches?', 'mosques?', 'temples?', 'synagogues?', 'festivals?', 'events?', 'weddings?', 'museums?', 'galler(?:y|ies)', 'heritage', 'real estate', 'estate agents?', 'propert(?:y|ies)', '(?:holiday|vacation) (?:lets?|rentals?|homes?)', 'marinas?', 'golf (?:clubs?|courses?)', 'gyms?', 'fitness', 'climbing', 'zoos?', 'aquariums?'] },
  { kind: 'studio', parts: ['cinematic', 'depth'], types: ['portfolio', 'personal'], why: 'work to show: a reel of it on film, and the work in depth as you scroll',
    words: ['studios?', 'agenc(?:y|ies)', 'architect\\w*', 'interior design\\w*', 'interiors', 'photograph\\w*', 'film production', 'production compan(?:y|ies)', 'animation', 'animators?', 'illustrat\\w*', 'designers?', 'makers?', 'craft\\w*', 'artists?', 'artisans?', 'portfolio', 'atelier', 'workshops?', 'potter\\w*', 'ceramic\\w*', 'woodwork\\w*', 'joiner\\w*', 'carpent\\w*', 'tailor\\w*', 'musicians?', 'bands?', 'djs?', 'singers?', 'composers?', 'creative\\w*', 'branding'] },
  { kind: 'cause', parts: ['cinematic', 'depth'], types: ['nonprofit'], why: 'a cause to feel: the people and the work on film, the story in depth',
    words: ['charit(?:y|ies)', 'non-?profits?', 'not-for-profit', 'foundations?', 'ngos?', 'campaigns?', 'communit(?:y|ies)', 'co-?ops?', 'cooperatives?', 'trusts?', 'volunteer\\w*', 'conservation', 'rewilding', 'appeals?', 'causes?', 'movements?', 'unions?', 'associations?', 'societ(?:y|ies)'] },
];
const FIT_RE = FIT.map((f) => rx(f.words));
/**
 * A kind of organisation none of the recipes name gets no heavy part by rule (2026-11-30: every unmatched site came out with film and depth):
 * it gets what the person's words ask for (`hearKit`, the interviewer's `experience`), else the plain kit, whose pieces its asks choose.
 */
const DEFAULT_FIT: KitFit = { kind: 'default', parts: [], why: 'the plain kit, with the pieces that do what the person asked for' };

/** How often a kind's words appear in a text (each place counts once). */
const countIn = (re: RegExp, text: string) => { re.lastIndex = 0; return [...text.toLowerCase().matchAll(re)].length; };

/**
 * The usual parts for this kind of organisation: its industry counts twice, its one-liner, its offerings and `extra`
 * (the person's description, while the brief is still empty) once. No parts for a kind none of the recipes name.
 */
export function kitFit(b: Pick<SiteBrief, 'site' | 'context' | 'content'>, extra = ''): KitFit {
  const others = [b.site.oneLiner, ...b.content.offerings.map((o) => o.title), extra].join(' \n ');
  const scored = FIT.map((f, i) => ({ f, score: countIn(FIT_RE[i], b.context.industry) * 2 + countIn(FIT_RE[i], others) }));
  const best = scored.reduce((a, x) => (x.score > a.score ? x : a), { f: FIT[0], score: 0 });
  if (best.score > 0) return { kind: best.f.kind, parts: [...best.f.parts], why: best.f.why };
  const byType = FIT.find((f) => f.types.includes(b.site.type));
  return byType ? { kind: byType.kind, parts: [...byType.parts], why: byType.why } : { ...DEFAULT_FIT, parts: [...DEFAULT_FIT.parts] };
}

/* ---------------------------------------------------------------- after the plan */

const EXAMPLE: Record<Style, string> = {
  cinematic: 'a short film to open the home page',
  depth: 'a world in depth as you scroll',
  webgl: 'our product in 3D, to turn and zoom',
};

/**
 * A change asked for after the plan (a Plan edit, a Preview change) that needs a part the site was planned without.
 * Firm words only ("parallax" or "more cinematic" can be made with the ordinary moves), and a bare "3D" is answered by
 * either 3D part. Null when nothing is missing.
 */
export function lateAsk(request: string, have: readonly Style[], stage: 'plan' | 'built' = 'plan'): { missing: Style[]; message: string } | null {
  // the Plan page's "On Home → hero:" is where the ask goes, not what it says
  const text = request.replace(/^\s*on\s+.+?\s*→\s*[\w-]+\s*:\s*/i, '');
  const missing = new Set<Style>();
  for (const w of kitWords(text, { firm: true })) {
    if (w.kind !== 'ask') continue;
    if (w.any3d) { if (!have.includes('depth') && !have.includes('webgl')) missing.add('webgl'); }
    else if (!have.includes(w.part)) missing.add(w.part);
  }
  const parts = normaliseExperience([...missing]);
  if (!parts.length) return null;
  const names = parts.some((p) => p === 'webgl') && parts.length === 1 && /\b3-?d\b/i.test(text) && !/webgl|three/i.test(text) ? '3D' : partsSentence(parts);
  const it = parts.length > 1 ? 'them' : 'it';
  const example = EXAMPLE[parts[0]];
  return {
    missing: parts,
    message: stage === 'built'
      ? `This site was built without ${names}. To add ${it}, say so on the Brief (in Motion, for example “${example}”) and approve the new version: Studio then plans and builds the site again with ${it}.`
      : `This plan was made without ${names}. To add ${it}, say so on the Brief (in Motion, for example “${example}”) and approve it: Studio then plans the site again with ${it}.`,
  };
}
