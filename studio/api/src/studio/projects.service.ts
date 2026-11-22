import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Prisma, type BuildJob, type Brief as BriefRow, type Message as MessageRow, type Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GEN, GEN_SITES, NAMER_ENTRY, REPO, SITE_SPECS, SPECS, claudeChildEnv, claudeProblem } from './paths';
import { parsePatches, refuseChange, writeBrief } from './brief-write';
import { InterviewRuns } from './interview-runs';
import { seededLogins, type Login } from './logins';
import { PictureCache } from './pictures';
import { PreviewService, previewHost } from './preview.service';
import { killGroup, spawnGroup } from './proc';
import { DEPTHS, PROJECT_ARCHIVED, applyPatch, briefReady, briefSchema, coverage, emptyBrief, emptySiteBrief, lint, questionsLeft, readAskDetails, readAskLead, readEffects, readInterview, siteBriefSchema, siteCoverage, siteReady, type AnswerEffects, type AskControl, type Brief, type BriefPatch, type ModelSpend, type TilePicture } from './shared';
import { UsageService } from './usage.service';

/** Deep, quiet tones for a project's mark; picked from the slug so a project keeps its colour. */
const ACCENTS = ['#4F46E5', '#1F7A6D', '#B4532A', '#2E5E4E', '#C2410C', '#7A2E2E', '#2D4A6B', '#6B4E9B', '#8A5A12', '#3F6212'];
const accentFor = (slug: string) => ACCENTS[[...slug].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % ACCENTS.length];

const STOP = new Set(['to', 'for', 'of', 'and', 'with', 'that', 'which', 'the', 'a', 'an', 'in', 'on', 'by', 'from', 'where', 'who', 'so']);
// how people start a request, which is never the name: "Hi!", "I wanted…", "We need…", "Can you build me…"
const GREETING = /^(?:hi|hey|hello)\b[\s,!.]*/i;
const GENERIC = new Set(['app', 'application', 'website', 'site', 'platform', 'system', 'portal', 'tool', 'software']);
const FILLER = new Set(['manage', 'track', 'run', 'handle', 'book', 'organise', 'organize', 'sell', 'help', 'our', 'my', 'their', 'your']);
const OPENER = /^(?:(?:i|we)(?:'d|\s+would)?\s+(?:really\s+)?(?:want(?:ed)?|need(?:ed)?|like|love|wish)\s+(?:to\s+)?(?:build|create|make|have|get|design|develop)?\s*|(?:please\s+)?(?:can|could)\s+you\s+|(?:please\s+)?(?:build|create|make|design|develop)\s+(?:me|us)?\s*)/i;

/** An archived project is read-only on the server too: every route that writes to a project (answers, brief edits, uploads, changes, jobs) asks first. 409 "This project is archived." */
export function assertWritable(p: { archived: boolean }): void {
  if (p.archived) throw new ConflictException(PROJECT_ARCHIVED);
}

/** The name when the namer can't answer: "I wanted a healthcare application to monitor patients" → "Healthcare Application". */
export function nameFromLine(line: string): string {
  let lead = line.trim().replace(GREETING, '').split(/[.,;:!?—–(\n]/)[0].trim();
  for (let prev = ''; prev !== lead; ) { prev = lead; lead = lead.replace(OPENER, '').trim(); }
  let words = lead.split(/\s+/).filter(Boolean);
  while (words.length && STOP.has(words[0].toLowerCase())) words.shift();
  // "an app to manage our gym classes": a bare "app" says nothing, the rest of the line does
  if (words.length > 2 && GENERIC.has(words[0].toLowerCase()) && STOP.has(words[1].toLowerCase())) {
    words = words.slice(2);
    while (words.length && (FILLER.has(words[0].toLowerCase()) || STOP.has(words[0].toLowerCase()))) words.shift();
  }
  const out: string[] = [];
  for (const w of words) {
    if (out.length && STOP.has(w.toLowerCase())) break;
    out.push(w.replace(/[^\p{L}\p{N}'&-]/gu, ''));
    if (out.length === 3) break;
  }
  const name = out.filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return name || 'Untitled';
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export type ProjectView = {
  id: string; slug: string; name: string; oneLiner: string | null; status: string; kind: 'APP' | 'SITE'; coverage: number; briefVersion: number;
  /** The newest build: `id` and `startedAt` let the lead's tile follow its stream and tick its clock without asking for the jobs. */
  lastBuild: { id: string; number: number; status: string; startedAt: string | null; endedAt: string | null } | null;
  /** The latest Spec job: the one the Build view draws being planned. `endedAt` tells a plan on its way to its build from one that waits for its approval (web `shown`). */
  spec: { jobId: string; number: number; status: string; approvedAt: string | null; editing: boolean; endedAt: string | null } | null;
  /** A change from the Preview is being applied to the running app. */
  changing: boolean;
  /** Tab gates: the interview is complete enough to review; the brief as it is now (its latest version) is approved; a spec is approved. */
  briefReady: boolean;
  briefApproved: boolean;
  specApproved: boolean;
  preview: { webUrl: string; awake: boolean; logins: { label: string; email: string; password: string }[] } | null;
  /** API path of the app's screenshot (cache-busted by its version), or null when there is none yet. */
  thumb: string | null;
  /** True while Studio is writing the interview's opening question or reading an answer. */
  thinking: boolean;
  /** A website started from a URL, and its latest Explore job. Null on one started with the interview. */
  source: { url: string } | null;
  explore: { jobId: string; status: string } | null;
  /** What the AI has spent on the project so far (API-equivalent USD), from the interview on. */
  costUsd: number;
  accent: string; createdAt: string; updatedAt: string;
  /** What the project's tile on Home draws (studio-shared `tilePicture`); on the list only. Null when it will not draw: the tile draws its sketch. */
  picture?: TilePicture | null;
};

/** The opening question when Claude can't write one: about the business, not the software. It is open-ended, so it is stored as `words`: the page draws the composer, with the answers to start from. */
export const FIRST_QUESTION = {
  text: 'Tell me a little about the business behind this: who runs it, roughly how big is it, and how is this handled today?',
  dimension: 'purpose',
  suggestions: ['A small team, on spreadsheets and email today', 'A growing business, outgrowing our current tool', 'I’m building it for a client'],
  control: { kind: 'words' as const },
};

@Injectable()
export class ProjectsService implements OnModuleInit {
  private readonly log = new Logger('Projects');
  /** Each project's tile picture, drawn again only when its brief or plan files change. */
  private readonly pictures = new PictureCache(undefined, (slug, e) => this.log.warn(`no tile picture for "${slug}": ${e instanceof Error ? e.message.slice(0, 200) : e}`));

  constructor(private readonly prisma: PrismaService, private readonly preview: PreviewService, private readonly usage: UsageService, private readonly runs: InterviewRuns) {}

  /**
   * Projects created before slugs became one word (the generator's app name) can never pass
   * app:check; give each a free one-word slug. Idempotent: valid slugs are left alone.
   */
  async onModuleInit() {
    const rows = await this.prisma.project.findMany({ select: { id: true, slug: true, name: true } });
    for (const r of rows.filter((x) => !/^[a-z][a-z0-9]*$/.test(x.slug))) {
      const slug = await this.freeSlug(r.slug.replace(/-/g, ''));
      await this.prisma.project.update({ where: { id: r.id }, data: { slug } });
      this.log.log(`renamed project slug "${r.slug}" → "${slug}" (the generator needs one lowercase word)`);
    }
  }

  /* ---------- access ---------- */

  private visible(user: AuthUser): Prisma.ProjectWhereInput {
    return user.role === 'ADMIN' ? {} : { ownerId: user.id };
  }

  async find(user: AuthUser, slug: string): Promise<ProjectRow> {
    const p = await this.prisma.project.findFirst({ where: { slug, ...this.visible(user) } });
    if (!p) throw new NotFoundException('No such project');
    return p;
  }

  /* ---------- views ---------- */

  async latestBrief(projectId: string) {
    return this.prisma.brief.findFirst({ where: { projectId }, orderBy: { version: 'desc' } });
  }

  /** The logins of a generated app: its seeded people; an older app that still has `frontend.auth.demoAccounts` keeps showing those. */
  logins(slug: string): Login[] {
    const seeded = seededLogins(slug);
    if (seeded.length) return seeded;
    try {
      const m = JSON.parse(readFileSync(path.join(SPECS, slug, `${slug}.manifest.json`), 'utf8'));
      const list = m?.frontend?.auth?.demoAccounts;
      return Array.isArray(list)
        ? list.filter((a) => a?.email && a?.password).map((a) => ({ label: String(a.label ?? a.email), email: String(a.email), password: String(a.password) }))
        : [];
    } catch {
      return [];
    }
  }

  async view(p: ProjectRow, cache?: { jobs?: BuildJob[]; brief?: BriefRow | null; costUsd?: number }): Promise<ProjectView> {
    const jobs = cache?.jobs ?? (await this.prisma.buildJob.findMany({ where: { projectId: p.id }, orderBy: { number: 'desc' } }));
    const brief = cache?.brief !== undefined ? cache.brief : await this.latestBrief(p.id);
    const builds = jobs.filter((j) => j.kind === 'BUILD');
    const specs = jobs.filter((j) => j.kind === 'SPEC');
    const last = builds[0];
    const lastSpec = specs[0];
    // the look designed for the Brief says nothing about where the project is
    const newest = jobs.find((j) => j.kind !== 'LOOK');
    const active = (j?: BuildJob) => !!j && (j.status === 'RUNNING' || j.status === 'QUEUED');
    const passed = builds.find((j) => j.status === 'PASSED');
    // Awake means the app answers on its port, not just that a build once passed.
    const awake = !!passed && (this.preview.isRunning(p.slug) || (await this.preview.reachable(passed.webPort)));
    // the latest version, as the page and the mock have it: a brief changed after its approval is a new version, waiting to be approved in turn.
    // (Any version approved once was the rule here: the page then drew the brief as approved and offered nothing to approve, and the project
    // was stuck in drafting under the plan of the version before.)
    const briefApproved = !!brief?.approvedAt;
    const explores = jobs.filter((j) => j.kind === 'EXPLORE');
    const sourceUrl = p.kind === 'SITE' ? (brief?.data as { source?: { url?: string } } | undefined)?.source?.url ?? null : null;
    // a site that has been explored opens its Brief even with gaps: that page is where they get filled in
    const explored = !!sourceUrl && explores.some((j) => j.status === 'PASSED') && !explores.some(active);
    const briefReady = briefApproved || (sourceUrl ? explored : !!brief && (p.kind === 'SITE' ? this.siteBriefReady(brief) : this.appBriefReady(brief)));
    // the newest job says where the project is: a spec run (and its review) or a build (and its preview)
    const status = p.archived ? 'ARCHIVED'
      : explores.some(active) ? 'EXPLORING'
      : builds.some(active) ? 'BUILDING'
      : specs.some(active) ? 'SPECCING'
      : sourceUrl && newest?.kind === 'EXPLORE' && newest.status !== 'PASSED' ? 'EXPLORE_FAILED'
      : newest?.kind === 'SPEC' && newest.briefVersion === brief?.version ? (newest.status === 'PASSED' ? 'SPEC_READY' : 'SPEC_FAILED')
      : last?.status === 'PASSED' && last.briefVersion === brief?.version ? (awake ? 'LIVE' : 'STOPPED')
      : last?.status === 'FAILED' && last.briefVersion === brief?.version ? 'FAILED'
      : brief?.approvedAt ? 'READY' : 'DRAFTING';
    // A running app without Studio's own screenshot gets one in the background.
    if (passed && awake && !this.preview.hasSnap(p.slug)) void this.preview.snap(p.slug, passed.webPort);
    const thumb = passed ? this.preview.thumb(p.slug) : null;
    const run = this.runs.live(p.id);
    return {
      id: p.id, slug: p.slug, name: p.name, oneLiner: p.oneLiner, status, kind: p.kind,
      coverage: this.coverageOf(p.kind, brief), briefVersion: brief?.version ?? 1,
      lastBuild: last ? { id: last.id, number: last.number, status: last.status, startedAt: iso(last.startedAt), endedAt: iso(last.endedAt) } : null,
      changing: jobs.some((j) => j.kind === 'CHANGE' && active(j)),
      spec: lastSpec ? { jobId: lastSpec.id, number: lastSpec.number, status: lastSpec.status, approvedAt: iso(lastSpec.approvedAt), editing: !!lastSpec.prompt, endedAt: iso(lastSpec.endedAt) } : null,
      // older projects were built before the Spec stage: their build stands for an approved spec
      briefReady, briefApproved, specApproved: specs.some((j) => j.approvedAt) || builds.length > 0,
      preview: passed ? { webUrl: `http://${previewHost()}:${passed.webPort}`, awake, logins: p.kind === 'SITE' ? [] : this.logins(p.slug) } : null,
      thumb: thumb ? `/studio/projects/${p.slug}/thumb?v=${thumb.version}` : null,
      thinking: run === 'opening' || run === 'turn',   // an edit is read quietly: it asks nothing
      source: sourceUrl ? { url: sourceUrl } : null,
      explore: sourceUrl && explores[0] ? { jobId: explores[0].id, status: explores[0].status } : null,
      costUsd: cache?.costUsd ?? (await this.usage.totals([p.id])).get(p.id) ?? 0,
      accent: accentFor(p.slug), createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
    };
  }

  /** The working brief is open for review and not approved yet (the view's `briefReady`, without the jobs): when its look is worth making ahead of Approve. */
  async briefOpen(p: ProjectRow) {
    const brief = await this.latestBrief(p.id);
    return !!brief && !brief.approvedAt && (p.kind === 'SITE' ? this.siteBriefReady(brief) : this.appBriefReady(brief));
  }

  private appBriefReady(row: BriefRow) {
    return briefReady(this.briefData(row));
  }

  /** The score always comes from the brief as it is now, so it can't go stale when the scoring changes. */
  private coverageOf(kind: string, brief: { coverage: number; data: unknown } | null) {
    if (!brief) return 0;
    if (kind !== 'SITE') {
      const parsed = briefSchema.safeParse(brief.data);
      return parsed.success ? coverage(parsed.data).total : brief.coverage;
    }
    const parsed = siteBriefSchema.safeParse(brief.data);
    return parsed.success ? siteCoverage(parsed.data).total : brief.coverage;
  }

  private siteBriefReady(row: BriefRow) {
    const parsed = siteBriefSchema.safeParse(row.data);
    // The Brief page is where a missing address gets filled in, so it can't wait for one. Approving still does.
    return parsed.success && siteReady(parsed.data);
  }

  async list(user: AuthUser): Promise<ProjectView[]> {
    const rows = await this.prisma.project.findMany({ where: this.visible(user), orderBy: { updatedAt: 'desc' } });
    const spent = await this.usage.totals(rows.map((p) => p.id));
    return Promise.all(rows.map(async (p) => {
      const brief = await this.latestBrief(p.id);
      const v = await this.view(p, { brief, costUsd: spent.get(p.id) ?? 0 });
      return { ...v, picture: this.pictures.of(p, brief, v.status, !!v.lastBuild) };
    }));
  }

  async get(user: AuthUser, slug: string) {
    const p = await this.find(user, slug);
    this.preview.touch(slug);
    return this.view(p);
  }

  touch(projectId: string) {
    return this.prisma.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  }

  /* ---------- create / patch ---------- */

  /**
   * A slug free in the database and on disk (specs/ and gen-projects/ may hold hand-made apps). It is
   * also the generated app's name, and the generator wants one lowercase word (app.name must match
   * /^[a-z][a-z0-9]*$/ and equal the spec folder), so no hyphens.
   */
  private async freeSlug(name: string) {
    let base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 32);
    if (!/^[a-z]/.test(base)) base = `app${base}`;
    const taken = async (s: string) => [SPECS, GEN, SITE_SPECS, GEN_SITES].some((root) => existsSync(path.join(root, s))) || !!(await this.prisma.project.findUnique({ where: { slug: s } }));
    if (!(await taken(base))) return base;
    for (let i = 1; i < 100; i++) {
      const s = i === 1 ? `${base}studio` : `${base}studio${i}`;
      if (!(await taken(s))) return s;
    }
    throw new BadRequestException('Could not find a free name for this project');
  }

  /** A product name for the idea, from the namer (about 3 s); null when Claude can't answer in time. */
  private suggestName(line: string, kind: 'APP' | 'SITE' = 'APP'): Promise<{ name: string; spend: ModelSpend[] } | null> {
    if (claudeProblem()) return Promise.resolve(null);
    return new Promise((resolve) => {
      let name: string | null = null;
      let spend: ModelSpend[] = [];
      const run = spawnGroup('bun', [NAMER_ENTRY, '--line', line, ...(kind === 'SITE' ? ['--kind', 'site'] : [])], {
        cwd: REPO,
        env: claudeChildEnv(),
        onLine: (l) => {
          try {
            const e = JSON.parse(l) as { type?: string; name?: unknown; spend?: unknown };
            if (e.type === 'name' && typeof e.name === 'string') name = e.name;
            if (e.type === 'usage' && Array.isArray(e.spend)) spend = e.spend as ModelSpend[];
          } catch { /* not an event */ }
        },
      });
      const timer = setTimeout(() => void killGroup(run.child.pid, 500), 12_000);
      run.done.then(
        () => { clearTimeout(timer); resolve(name ? { name, spend } : null); },
        () => { clearTimeout(timer); resolve(null); },
      );
    });
  }

  async create(user: AuthUser, line: string, depth?: unknown, kind: 'APP' | 'SITE' = 'APP'): Promise<ProjectRow> {
    const text = line.trim();
    if (text.length < 8) throw new BadRequestException('Say a little more about what you want to build');
    // a real name, not the first words of the request ("I wanted …" is not "Wanted")
    const named = await this.suggestName(text, kind);
    const name = named?.name ?? nameFromLine(text);
    const slug = await this.freeSlug(name);
    if (kind === 'SITE') return this.createSite(user, text, name, slug, depth, named?.spend ?? []);
    const brief = emptyBrief();
    brief.app.name = name;
    brief.app.slug = slug;
    brief.app.oneLiner = text;
    // A depth picked on the home page is the person's call; without one the Interviewer infers it.
    if (DEPTHS.includes(depth as (typeof DEPTHS)[number])) {
      brief.context.depth = depth as (typeof DEPTHS)[number];
      brief.context.depthLocked = true;
    }
    const project = await this.prisma.project.create({
      data: {
        slug, name, oneLiner: text, ownerId: user.id,
        briefs: { create: { version: 1, data: brief as unknown as Prisma.InputJsonValue, coverage: coverage(brief).total } },
        messages: { create: { role: 'PERSON', text } },
      },
    });
    if (named?.spend.length) await this.usage.record({ projectId: project.id, stage: 'INTERVIEW', label: 'Naming the project' }, named.spend).catch(() => undefined);
    return project;
  }

  /**
   * A website from a URL: named from its hostname (the explore save sets the real name), its brief empty until the
   * Explore job fills it. The permission is the person's own tick, checked by the caller.
   */
  async createFromUrl(user: AuthUser, url: URL, request: string, depth: unknown): Promise<ProjectRow> {
    const words = url.hostname.toLowerCase().replace(/^www\./, '').split('.')[0].split(/[-_]/).filter(Boolean);
    const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled site';
    const line = request || url.toString();
    // two projects started from one host at once can both find the same name free: the second just takes the next
    for (let attempt = 0; ; attempt++) {
      const slug = await this.freeSlug(name);
      const brief = emptySiteBrief();
      brief.site.name = name;
      brief.site.slug = slug;
      brief.source = { url: url.toString(), request, permission: { by: user.id, at: new Date().toISOString() }, design: 'follow', changes: [], exploredAt: '', skipped: [] };
      if (DEPTHS.includes(depth as (typeof DEPTHS)[number])) {
        brief.context.depth = depth as (typeof DEPTHS)[number];
        brief.context.depthLocked = true;
      }
      try {
        return await this.prisma.project.create({
          data: {
            slug, name, oneLiner: line, ownerId: user.id, kind: 'SITE',
            briefs: { create: { version: 1, data: brief as unknown as Prisma.InputJsonValue, coverage: siteCoverage(brief).total } },
            messages: { create: { role: 'PERSON', text: line } },
          },
        });
      } catch (e) {
        if (attempt >= 3 || (e as { code?: string }).code !== 'P2002') throw e;
      }
    }
  }

  /** A website's project: its brief is a site Brief, written by the site interview. */
  private async createSite(user: AuthUser, text: string, name: string, slug: string, depth: unknown, spend: ModelSpend[]) {
    const brief = emptySiteBrief();
    brief.site.name = name;
    brief.site.slug = slug;
    brief.site.oneLiner = text;
    if (DEPTHS.includes(depth as (typeof DEPTHS)[number])) {
      brief.context.depth = depth as (typeof DEPTHS)[number];
      brief.context.depthLocked = true;
    }
    const project = await this.prisma.project.create({
      data: {
        slug, name, oneLiner: text, ownerId: user.id, kind: 'SITE',
        briefs: { create: { version: 1, data: brief as unknown as Prisma.InputJsonValue, coverage: siteCoverage(brief).total } },
        messages: { create: { role: 'PERSON', text } },
      },
    });
    if (spend.length) await this.usage.record({ projectId: project.id, stage: 'INTERVIEW', label: 'Naming the project' }, spend).catch(() => undefined);
    return project;
  }

  async patch(user: AuthUser, slug: string, body: { name?: unknown; archived?: unknown }) {
    const p = await this.find(user, slug);
    const data: Prisma.ProjectUpdateInput = {};
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 120);
    if (typeof body.archived === 'boolean') data.archived = body.archived;
    return this.view(await this.prisma.project.update({ where: { id: p.id }, data }));
  }

  /* ---------- messages ---------- */

  messageView(m: MessageRow) {
    const suggestions = Array.isArray(m.suggestions) ? (m.suggestions as string[]) : [];
    const effects = readEffects(m.effects, suggestions.length);
    return {
      id: m.id, role: m.role, text: m.text, dimension: m.dimension ?? null,
      suggestions,
      label: m.label ?? null, about: m.about ?? null,
      /** The lines Studio said before the question and each suggestion's second line; null when there are none (or the stored value is not a list of them). */
      lead: readAskLead(m.lead), details: readAskDetails(m.details, suggestions.length),
      /** How the question is answered and the words of it that it is about: there only when it has them (a message from before controls has no control). */
      ...(m.control != null ? { control: m.control } : {}), ...(m.focus ? { focus: m.focus } : {}),
      /** What each suggestion would do to the brief (item 5), by index; null when the interviewer has written none (yet). */
      effects: effects?.some(Boolean) ? effects : null,
      createdAt: m.createdAt.toISOString(),
    };
  }

  async messages(user: AuthUser, slug: string) {
    const p = await this.find(user, slug);
    const rows = await this.prisma.message.findMany({ where: { projectId: p.id }, orderBy: { createdAt: 'asc' } });
    return rows.map((m) => this.messageView(m));
  }

  /**
   * Records the person's answer. If the last message is an answer that never got a question back (a
   * turn that failed), it is replaced rather than repeated, so a retry doesn't leave duplicates.
   */
  async answer(projectId: string, text: string) {
    const last = await this.prisma.message.findFirst({ where: { projectId }, orderBy: { createdAt: 'desc' } });
    const count = await this.prisma.message.count({ where: { projectId } });
    // The project's very first message is its one-liner: never overwrite it.
    if (last?.role === 'PERSON' && count > 1) {
      const row = await this.prisma.message.update({ where: { id: last.id }, data: { text } });
      await this.touch(projectId);
      return row;
    }
    return this.addMessage(projectId, { role: 'PERSON', text });
  }

  async addMessage(projectId: string, m: { role: 'STUDIO' | 'PERSON' | 'SYSTEM'; text: string; dimension?: string | null; suggestions?: string[]; label?: string; about?: string; lead?: string[]; details?: (string | null)[] | null; control?: AskControl; focus?: string }) {
    const row = await this.prisma.message.create({
      data: {
        projectId, role: m.role, text: m.text, dimension: m.dimension ?? null, suggestions: (m.suggestions ?? []) as Prisma.InputJsonValue, label: m.label || null, about: m.about || null,
        lead: m.lead?.length ? (m.lead as Prisma.InputJsonValue) : undefined, details: m.details ? (m.details as Prisma.InputJsonValue) : undefined,
        control: m.control ? (m.control as Prisma.InputJsonValue) : undefined, focus: m.focus || undefined,
      },
    });
    await this.touch(projectId);
    return row;
  }

  /** Keeps what each of a question's suggestions would do to the brief (the interviewer's `preview_answers`). */
  async setEffects(messageId: string, effects: AnswerEffects) {
    await this.prisma.message.update({ where: { id: messageId }, data: { effects: effects as unknown as Prisma.InputJsonValue } });
  }

  /* ---------- briefs ---------- */

  briefData(row: BriefRow): Brief {
    return briefSchema.parse(row.data);
  }

  briefVersionView(row: BriefRow) {
    return { version: row.version, data: this.briefData(row), coverage: row.coverage, approvedAt: iso(row.approvedAt), createdAt: row.createdAt.toISOString() };
  }

  /** Where the interview stands (studio-shared `readInterview`): the answers given and the topics asked about, from one read of the project's messages. */
  async interviewed(projectId: string) {
    return readInterview(await this.prisma.message.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' }, select: { role: true, dimension: true } }));
  }

  async briefView(user: AuthUser, slug: string, version?: number) {
    const p = await this.find(user, slug);
    const all = await this.prisma.brief.findMany({ where: { projectId: p.id }, orderBy: { version: 'asc' } });
    if (!all.length) throw new NotFoundException('This project has no brief');
    const cur = (version && all.find((v) => v.version === version)) || all[all.length - 1];
    const data = this.briefData(cur);
    return {
      ...this.briefVersionView(cur),
      detail: coverage(data),
      lint: lint(data),
      /** The questions the interview has left: null once the version is approved (it is not being interviewed any more). */
      left: cur.approvedAt ? null : questionsLeft(data, (await this.interviewed(p.id)).answered),
      versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: iso(v.approvedAt), createdAt: v.createdAt.toISOString() })),
    };
  }

  /**
   * The project's name and one-liner are copies of what its brief says. The brief is written by now, so a copy that fails is no failed write (the caller would take
   * the brief for unwritten and write it again): it is logged, and the next write copies them again.
   */
  async copyNames(project: ProjectRow, data: { name: string; oneLiner: string | null }) {
    try {
      await this.prisma.project.update({ where: { id: project.id }, data });
    } catch (e) {
      this.log.warn(`the brief of ${project.slug} is written, but its name and one-liner were not copied to the project: ${(e as Error).message}`);
    }
  }

  /**
   * Edit the working Brief: the latest version while unapproved, or a new version after approval.
   * `patches` are applied in order (each validated) to the latest Brief; `data` replaces the whole Brief.
   */
  async writeBrief(project: ProjectRow, change: { patches: BriefPatch[] } | { data: unknown }) {
    const { row, next } = await writeBrief(this.prisma, project.id, (cur) => {
      let next: Brief;
      try {
        next = 'patches' in change ? change.patches.reduce(applyPatch, this.briefData(cur)) : briefSchema.parse(change.data);
      } catch (e) {
        refuseChange(e);
      }
      return { next, json: next as unknown as Prisma.InputJsonValue, coverage: coverage(next).total };
    });
    await this.copyNames(project, { name: next.app.name?.trim() || project.name, oneLiner: next.app.oneLiner?.trim() || project.oneLiner });
    return row;
  }

  async patchBrief(user: AuthUser, slug: string, body: { patches?: unknown; data?: unknown }) {
    const p = await this.find(user, slug);
    if (body.patches !== undefined) {
      await this.writeBrief(p, { patches: parsePatches(body.patches) });
    } else if (body.data !== undefined) {
      await this.writeBrief(p, { data: body.data });
    } else {
      throw new BadRequestException('Send patches or data');
    }
    return this.briefView(user, slug);
  }
}
