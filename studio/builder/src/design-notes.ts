/**
 * Design notes for a build's page writers: where the header, footer, account control or home page they just put
 * repeats another Studio app (C1–C3, H1) or reaches for the house clichés (H2). Notes come back in the tool's reply
 * once the piece passes the generator (so a writer's second put never races a fixer); the writer puts the piece again
 * with them addressed — at most twice per piece — before `done`. A build drawn with the v2 seed (look.json v ≥ 2) also
 * may not use the one-node default header and footer (C0): every app composes its own from the chrome blocks.
 *
 * Old apps (a v1 look.json, or none) get no notes: a Preview change to them is never forced to redo its chrome.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { accountProps, seedIdsOf, type SeedIds } from './design-seed.ts';
import { accountSig, chromeSig, cliches, frameSig, headingOf, homeTokens, otherStructures, structureIssues, structureOf, type Issue, type OtherStructure } from './distinct.ts';
import { WIDGETS } from '../../../tools/modctl/src/app/views/widgets.ts';
import { handRolledRail, offsetMain } from '../../../tools/modctl/src/app/views/chrome-lint.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Json = any;

/** Rounds of notes a piece gets before it is accepted as it is. */
const ROUNDS = 2;
/** Times `done` is refused for open notes before the writer may stop anyway (its turns are limited). */
const DONE_REFUSALS = 2;
const PARTS = 'accountMenu' in WIDGETS;

export type LookArt = { idea: string; language: string; pages: { dashboard: string; list: string; record: string; form: string }; signature: { name: string; use: string }[] };
export type LookFile = { v?: number; seedIds?: SeedIds; seed?: Record<string, string>; fromPerson?: boolean; art?: LookArt } | null;

export class DesignNotes {
  readonly on: boolean;
  private readonly ids: SeedIds;
  private readonly others: OtherStructure[];
  private readonly open = new Map<string, { writer: string; notes: string[] }>();
  private readonly rounds = new Map<string, number>();
  private readonly refused = new Map<string, number>();

  constructor(
    root: string,
    slug: string,
    look: LookFile,
    private readonly log: (line: string) => void = () => {},
    /** the person's own words about the look (brief.design.direction when they described it): what they asked for is never a habit */
    private readonly theirWords = '',
  ) {
    this.on = PARTS && (look?.v ?? 1) >= 2;
    this.ids = look?.seedIds ?? (look?.seed ? seedIdsOf(look.seed) : {});
    this.others = this.on ? otherStructures(root, slug, 12) : [];
  }

  /** C0: the default header and footer, refused in an app that composes its own. */
  refuseChrome(chrome: unknown): string | null {
    if (!this.on) return null;
    if (/"el":\s*"site(Header|Footer)"/.test(JSON.stringify(chrome))) {
      return 'this app composes its own header and footer from the chrome blocks (headerBar, sideBar, brand, navLinks, accountMenu, mobileNav, themeToggle, bell, footerLinks, socialLinks, smallPrint), arranged as its direction says — siteHeader and siteFooter look the same in every app that uses them';
    }
    // a side rail drawn by hand cuts its labels off, lies over the page and leaves its footer under it
    const rail = handRolledIn(chrome) ?? offsetMain((chrome as { main?: unknown } | null)?.main);
    if (rail) {
      return `${rail}: side navigation is the \`sideBar\` block (variant open, rail or toggle) as a top-level node of the header — the compiler sets the page beside it, it hides its words while collapsed instead of cutting them off, and it opens opaque and on top on hover and keyboard focus. Put the phone's links in a mobileNav in a bar shown below md, and give main no offset`;
    }
    return null;
  }

  /** C1–C3 for an area's header and footer: only the public site's arrangement is compared with other apps. */
  chrome(writer: string, surface: string, chrome: Json, area: { access: unknown; layout?: string }, design: Json, views: Json): string[] {
    if (!this.on) return [];
    const els = design?.elements;
    const isPublic = area.access === 'public';
    const customer = area.layout !== 'console';
    const signedIn = !isPublic && (area.layout === 'console' || area.layout === 'account');
    const own = {
      header: isPublic ? chromeSig(chrome?.header ?? [], els, views) || undefined : undefined,
      footer: isPublic ? chromeSig(chrome?.footer ?? [], els, views) || undefined : undefined,
      account: customer ? accountSig(chrome?.header ?? [], els, views) || undefined : undefined,
      // a signed-in area's frame is compared too: the inside of an app is where people spend their day
      frame: signedIn ? { layout: area.layout!, id: frameSig(chrome) } : undefined,
    };
    const issues = structureIssues(own, isPublic || signedIn ? this.others : [], customer && this.ids.account ? accountProps(this.ids.account) : undefined);
    return this.note(writer, `chrome:${surface}`, issues);
  }

  /**
   * H1 for the home page and a staff dashboard (against other apps' own), H4 for a first screen headed "Today …" like the last
   * apps' (unless the person asked for it), and H2 (the house clichés) for it and the public content pages.
   */
  page(writer: string, page: Json, isHome: boolean, views: Json, isDashboard = false): string[] {
    if (!this.on || !page?.view) return [];
    const issues: Issue[] = [];
    if (isHome) issues.push(...structureIssues({ home: homeTokens(page.view, views) }, this.others));
    if (isDashboard) {
      issues.push(...structureIssues({ dashboard: homeTokens(page.view, views) }, this.others));
      const heading = headingOf(page, views);
      const today = this.others.filter((o) => (o.structure.headings ?? []).some((h) => /^today\b/i.test(h)));
      if (/^today\b/i.test(heading) && today.length >= 2 && !/\btoday\b/i.test(this.theirWords)) {
        issues.push({ rule: 'H4', text: `the heading “${heading}” opens with “Today”, as the first screens of ${today.length} of the last ${this.others.length} apps do (${today.slice(0, 3).map((o) => o.slug).join(', ')}${today.length > 3 ? ' …' : ''}): head this page in this business's own words — give its pageHeader a title of its own` });
      }
    }
    issues.push(...cliches(page.view, views).map((text) => ({ rule: 'H2', text: `${text} — say it in this business's own words and shape` })));
    return this.note(writer, `page:${page.id}`, issues);
  }

  private note(writer: string, key: string, issues: Issue[]): string[] {
    const n = this.rounds.get(key) ?? 0;
    if (!issues.length || n >= ROUNDS) {
      this.open.delete(key);
      return [];
    }
    this.rounds.set(key, n + 1);
    const notes = issues.slice(0, 4).map((i) => `${i.rule}: ${i.text}`);
    this.open.set(key, { writer, notes });
    for (const x of notes) this.log(`distinct ${key}: ${x}`);
    return [...notes, `put it again with these changed (round ${n + 1} of ${ROUNDS})`];
  }

  /** Why `done` must wait (pieces with open notes), or null; after DONE_REFUSALS refusals the writer may stop. */
  holdDone(writer: string): string | null {
    const open = [...this.open].filter(([, o]) => o.writer === writer).map(([k]) => k);
    if (!open.length) return null;
    const r = (this.refused.get(writer) ?? 0) + 1;
    this.refused.set(writer, r);
    if (r > DONE_REFUSALS) return null;
    return `${open.join(', ')} still ${open.length === 1 ? 'has' : 'have'} design notes: put ${open.length === 1 ? 'it' : 'them'} again with the notes addressed, then call done`;
  }

  /** Notes given, by piece: for the record and the bench. */
  get given(): Record<string, number> {
    return Object.fromEntries(this.rounds);
  }
}

/** The finished app's structure (and the notes it took) beside its direction, so later builds steer away from it. */
export function recordStructure(specDir: string, manifest: Json, given: Record<string, number>): void {
  const file = path.join(specDir, 'look.json');
  if (!existsSync(file)) return;
  let was: Record<string, unknown>;
  try {
    was = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  const s = structureOf(manifest);
  const fingerprint = s ? { surface: s.surface, header: s.header, footer: s.footer, account: s.account, home: s.home, dashboard: s.dashboard } : undefined;
  const distinct = { ...((was.distinct as Record<string, unknown>) ?? {}), designNotes: given };
  writeFileSync(file, `${JSON.stringify({ ...was, ...(fingerprint ? { fingerprint } : {}), distinct }, null, 2)}\n`);
}

/** The first hand-rolled rail in a chrome's markup (outside any sideBar), as words, or null. */
function handRolledIn(n: unknown): string | null {
  if (Array.isArray(n)) {
    for (const x of n) {
      const r = handRolledIn(x);
      if (r) return r;
    }
    return null;
  }
  if (!n || typeof n !== 'object') return null;
  const o = n as Json;
  if (o.el === 'sideBar') return null;
  const own = handRolledRail(o.class);
  if (own) return `a ${o.el ?? 'node'} drawn as a side rail (${own})`;
  for (const v of Object.values(o)) {
    if (v && typeof v === 'object') {
      const r = handRolledIn(v);
      if (r) return r;
    }
  }
  return null;
}
