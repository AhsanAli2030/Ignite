import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Message as MessageRow, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { applyPick, askedOf, detailOf, hookChain, noteOf, questionHooks, sayAsked, thoughtOf, transcriptOf, writingEvent, type Asked as AskedOf, type Hooks } from '../interview-ask';
import { InterviewError, saveTurn } from '../interview-error';
import { REPO, SITE_INTERVIEWER_ENTRY, claudeChildEnv, claudeProblem } from '../paths';
import { killGroup, spawnGroup } from '../proc';
import { ProjectsService } from '../projects.service';
import { SettingsService } from '../settings.service';
import { INTERVIEW_TURN_LIMIT_MS, SITE_DIMENSIONS, patchOfEvent, siteCoverage, siteStageOf, type AnswerPick, type BriefPatch, type InterviewEvent, type ModelSpend, type SiteDimensionKey, type Target } from '../shared';
import { resolvePiece, withSources } from '../target';
import { UsageService } from '../usage.service';
import { SiteService } from './site.service';

const DIMENSION_KEYS = new Set<string>(SITE_DIMENSIONS.map((d) => d.key));

/** The website interview's fixed opening, for when Claude can't answer in time. It asks for a name, so it is stored as `words`: the page draws the composer, with the answers to start from. */
export const SITE_FIRST_QUESTION = {
  text: 'What is the name of the organisation this site is for, and what is the one thing a visitor should do on it?',
  dimension: 'purpose',
  suggestions: ['Get in touch', 'Book a visit', 'Decide for me'],
  control: { kind: 'words' as const },
};

/** A question for a dimension, when the model wrote none (a safety net). */
const FALLBACK: Record<SiteDimensionKey, string> = {
  purpose: SITE_FIRST_QUESTION.text,
  audience: 'Who arrives on the site, and what are they hoping to find in the first ten seconds?',
  pages: 'Besides the home page, which pages do people need — about, services, work, prices, contact?',
  content: 'What do you offer, in your own words: the things people come to you for?',
  contact: 'When someone fills in the form, which email address should it go to?',
  look: 'Do you have a logo or photographs to add, or a look in mind: colours, a site you admire, a mood?',
  motion: 'How should the site move: calm and still like a book, gently lively, or bold and playful when you touch it?',
  voice: 'How should it sound when it talks to people: warm and plain, formal and precise, or playful?',
};

type Asked = AskedOf<SiteDimensionKey>;

/**
 * An interviewer's change to a website's brief, as it may be saved: never the person's uploads or the old style flag, and of the kit
 * record only its reason (what the person's words asked for is code's to hear: `SiteService.settleKit`). Null to drop it.
 */
export function sitePatch(p: BriefPatch): BriefPatch | null {
  const top = p.path.split('.')[0];
  if (top === 'cinematic' || top === 'assets') return null;
  if (p.path === 'kit') {
    const why = 'value' in p ? (p.value as { why?: unknown } | null)?.why : undefined;
    return typeof why === 'string' ? { path: 'kit.why', value: why } : null;
  }
  if (top === 'kit' && p.path !== 'kit.why') return null;
  return p;
}

/** One turn of a website's interview: the same stream as an app's, run by the site interviewer over the site Brief. */
@Injectable()
export class SiteInterviewService {
  private readonly log = new Logger('SiteInterview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly sites: SiteService, private readonly usage: UsageService, private readonly settings: SettingsService) {}

  /** How long a run may take before it is stopped (a field so a test can shorten it). */
  private readonly limitMs = INTERVIEW_TURN_LIMIT_MS;

  ready() {
    return claudeProblem(true) === null;
  }

  /**
   * One run of the site interviewer on `input` (`args`: the mode it is started in), as the app's (`InterviewService.run`, which says what
   * `hooks` are): its patches and coverage go to `emit` as they come, its usage is recorded under `label`, and what it learned is
   * returned. Nothing is saved here, except through `hooks`. `again`: what the person is told to do if the run takes too long (it is
   * stopped after `limitMs`).
   */
  private async run(project: ProjectRow, input: object, args: string[], label: string, again: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal, hooks: Hooks<Asked> = {}) {
    const chosen = await this.settings.interviewEnv();   // the model and effort chosen in Settings, when it has any
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-site-turn-'));
    const file = path.join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input));

    const got = { patches: [] as BriefPatch[], asked: null as Asked | null, failure: null as string | null, stderr: [] as string[], aborted: false };
    const queued = hookChain(hooks, () => stop(), signal, (why) => this.log.warn(`interview for ${project.slug}: ${why}`));
    const run = spawnGroup('bun', [SITE_INTERVIEWER_ENTRY, '--input', file, ...args], {
      cwd: REPO,
      env: { ...claudeChildEnv(true), ...chosen },
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        const raw = e.type === 'brief.patch' ? patchOfEvent(e) : null;
        const patch = raw && sitePatch(raw);
        if (patch) {
          got.patches.push(patch);
          const note = noteOf(e.note);
          emit({ type: 'brief.patch', ...patch, ...(note ? { note } : {}) });
        } else if (e.type === 'thinking') {
          const text = queued.kept ? undefined : thoughtOf(e.text);   // once the question is said the page has no thought line to put it on
          if (text) emit({ type: 'interview.thinking', text });
        } else if (e.type === 'writing') {
          const writing = queued.kept ? undefined : writingEvent(e);   // nor is anything written once the question is said
          if (writing) emit(writing);
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'ask' && typeof e.question === 'string' && !got.asked) {
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as SiteDimensionKey) : 'purpose';
          const asked = askedOf(e, e.question, dimension);
          got.asked = asked;
          queued.ask(asked, [...got.patches]);
        } else if (e.type === 'effects') {
          queued.effects(e.effects);
        } else if (e.type === 'error' && typeof e.message === 'string') {
          got.failure = e.message;
        } else if (e.type === 'usage') {
          if (Array.isArray(e.spend)) {
            void this.usage
              .record({ projectId: project.id, stage: 'INTERVIEW', label, turns: Number(e.turns) || 0 }, e.spend as ModelSpend[])
              .catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
          }
        }
      },
      onErrLine: (line) => { got.stderr.push(line); if (got.stderr.length > 30) got.stderr.shift(); },
    });

    const stop = () => void killGroup(run.child.pid, 1000);
    signal?.addEventListener('abort', queued.onAbort, { once: true });
    if (signal?.aborted) queued.onAbort();
    const timer = setTimeout(() => { got.failure ??= `The interviewer took too long. ${again}`; stop(); }, this.limitMs);
    try {
      await run.done;
      await queued.settle();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', queued.onAbort);
      rmSync(dir, { recursive: true, force: true });
    }
    got.aborted = !!signal?.aborted;
    return got;
  }

  /** One turn, as the app's (`InterviewService.turn`): the question is saved and sent the moment the interviewer asks it, its lead streamed first, its previews follow, a picked suggestion's effects go in first. */
  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal, pick?: AnswerPick | null) {
    const problem = claudeProblem(true);
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    // the second line of the suggestion the answer is, when it is one as written (a pick, or the same words typed): the question is the message just before the answer
    const answerDetail = detailOf(rows[rows.map((m) => m.role).lastIndexOf('PERSON') - 1], answer);
    const picked = await applyPick(this.prisma, rows, pick ?? null, (patches) => this.sites.writeBrief(project, { patches }), emit, (why) => this.log.warn(`a picked suggestion's effects did not apply for ${project.slug}: ${why}`));
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.sites.briefData(cur, project.slug);

    const questions = rows.filter((m) => m.role === 'STUDIO').length;
    const label = questions ? `Interview · answer ${questions}` : 'Interview · opening question';
    const transcript = transcriptOf(rows.slice(0, -1));
    const asking = questionHooks<Asked, MessageRow>({
      write: (patches) => this.sites.writeBrief(project, { patches }),
      say: (asked, save) => this.say(project, asked, emit, save),
      setEffects: (id, effects) => this.projects.setEffects(id, effects),
      emit,
      log: (why) => this.log.warn(`${why} (${project.slug})`),
    });
    const got = await this.run(project, { brief, version: cur.version, transcript, answer, ...(answerDetail ? { answerDetail } : {}), ...(picked ? { picked } : {}) }, [], label, 'Send your answer again.', emit, signal, asking.hooks);
    const msg = asking.message;
    if (msg) return msg;   // the turn stands from the question on
    if (got.aborted) throw new InterviewError('The answer was cancelled.');

    let latest = brief;
    if (got.patches.length) {
      const saved = await saveTurn(() => this.sites.writeBrief(project, { patches: got.patches }), (why) => this.log.warn(`could not save the interview's patches for ${project.slug}: ${why}`));
      latest = this.sites.briefData(saved, project.slug);
    }
    if (got.failure) throw new InterviewError(got.failure);
    if (got.stderr.length) this.log.warn(`site interviewer for ${project.slug} ended without a question: ${got.stderr.slice(-3).join(' | ')}`);
    const dimension = siteStageOf(latest).focus ?? siteCoverage(latest).weakest ?? 'purpose';
    return this.say(project, { question: FALLBACK[dimension], lead: [], dimension, suggestions: [], details: null, label: '', about: '', control: { kind: 'words' } }, emit);
  }

  /** Streams the lead, keeps the question with its pieces as a message and says it is done: the same event as an app's, naming a site dimension (the page only reads the words). */
  private say(project: ProjectRow, asked: Asked, emit: (e: InterviewEvent) => void, save?: () => Promise<unknown>) {
    return sayAsked((m) => this.projects.addMessage(project.id, m), asked, emit, save);
  }

  /** An edit the person wrote into a website's brief, read as an app's is (`InterviewService.edit`): no message, no question, `edit.done` at the end. */
  async edit(project: ProjectRow, text: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal, target?: Target) {
    const problem = claudeProblem(true);
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.sites.briefData(cur, project.slug);

    const last = rows[rows.length - 1];
    const transcript = transcriptOf(rows);
    // what the person pointed at, as the brief and the plan have it now (a target that is not found, or cannot be read, is left out)
    const about = target ? await withSources(this.prisma, project, (m) => this.log.warn(m), null, (src) => resolvePiece(src, target)) : null;
    const input = { brief, version: cur.version, transcript, edit: text, open: last?.role === 'STUDIO' ? last.text : null, ...(about ? { target: about } : {}) };
    const got = await this.run(project, input, ['--mode', 'edit'], 'Interview · brief edit', 'Try the change again.', emit, signal);
    if (got.aborted) throw new InterviewError('The change was cancelled.');

    if (got.patches.length) {
      await saveTurn(() => this.sites.writeBrief(project, { patches: got.patches }), (why) => this.log.warn(`could not save the edit's patches for ${project.slug}: ${why}`));
    } else {
      if (got.failure) throw new InterviewError(got.failure);
      if (got.stderr.length) this.log.warn(`site interviewer for ${project.slug} read an edit and recorded nothing: ${got.stderr.slice(-3).join(' | ')}`);
    }
    emit({ type: 'edit.done', applied: got.patches.length });
  }
}
