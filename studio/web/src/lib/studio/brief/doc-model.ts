/**
 * What the brief document (components/studio/brief/brief-doc.tsx) needs to know about the kind of project it writes: an app's Brief
 * or a website's. The sections and their order, the name and the one line, every sentence, what `@` offers, the lint notes and
 * where they sit, how a patch applies, and which sentences are items of a list (taking one out takes the item out of the Brief).
 * Pure.
 */
import { applyPatch, applySitePatch, lint, siteLint, type Brief, type BriefPatch, type LintItem, type SiteBrief } from 'studio-shared';
import type { Detail } from '@/lib/studio/detail';
import { briefSentences, briefThings, GROUPS, type DocSentence } from './sentences';
import { siteSentences, siteThings, SITE_GROUPS } from './site-sentences';

export type AnyBrief = Brief | SiteBrief;

export type DocModel = {
  groups: readonly (readonly [string, string])[];
  /** The name (the heading) and the field it is. */
  name: (b: AnyBrief) => { text: string; bind: string };
  /** The one line under the name: the field it is. */
  oneLiner: string;
  sentences: (b: AnyBrief, detail: Detail) => DocSentence[];
  things: (b: AnyBrief) => KilnThing[];
  lint: (b: AnyBrief) => LintItem[];
  /** The section a lint finding is shown under, by the finding's own section name. */
  lintGroup: Record<string, string>;
  apply: (b: AnyBrief, patch: BriefPatch) => AnyBrief;
  /** The bound sentences that are items of a list: `<list>.<index>`. */
  items: RegExp;
};

export const APP_DOC: DocModel = {
  groups: GROUPS,
  name: (b) => ({ text: (b as Brief).app.name, bind: 'app.name' }),
  oneLiner: 'app.oneLiner',
  sentences: (b, d) => briefSentences(b as Brief, d),
  things: (b) => briefThings(b as Brief),
  lint: (b) => lint(b as Brief),
  // `Modules`: the areas the app is told in (studio-shared `moduleProblems`), advice under How it works
  lintGroup: { Roles: 'people', Records: 'people', Lifecycles: 'how', Modules: 'how', Screens: 'screens', 'Demo data': 'people' },
  apply: (b, p) => applyPatch(b as Brief, p),
  items: /^(rules|notifications|openQuestions)\.(\d+)/,
};

export const SITE_DOC: DocModel = {
  groups: SITE_GROUPS,
  name: (b) => ({ text: (b as SiteBrief).site.name, bind: 'site.name' }),
  oneLiner: 'site.oneLiner',
  sentences: (b, d) => siteSentences(b as SiteBrief, d),
  things: (b) => siteThings(b as SiteBrief),
  lint: (b) => siteLint(b as SiteBrief),
  lintGroup: { Overview: 'visitors', Pages: 'pages', 'Contact & forms': 'contact', Images: 'look' },
  apply: (b, p) => applySitePatch(b as SiteBrief, p),
  items: /^(openQuestions)\.(\d+)/,
};

export const docModel = (kind: 'APP' | 'SITE'): DocModel => (kind === 'SITE' ? SITE_DOC : APP_DOC);
