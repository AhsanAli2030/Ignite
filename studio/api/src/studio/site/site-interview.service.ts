import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Message as MessageRow, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { applyPick, streamQuestion, type AnswerPick } from '../interview-ask';
import { InterviewError, saveTurn } from '../interview-error';
import { REPO, SITE_INTERVIEWER_ENTRY, claudeChildEnv, claudeProblem } from '../paths';
import { killGroup, spawnGroup } from '../proc';
import { ProjectsService } from '../projects.service';
import { INTERVIEW_TURN_LIMIT_MS, SITE_DIMENSIONS, cleanAsk, patchOfEvent, readEffects, siteCoverage, siteStageOf, type BriefPatch, type InterviewEvent, type ModelSpend, type SiteDimensionKey } from '../shared';
import { UsageService } from '../usage.service';
import { SiteService } from './site.service';

const DIMENSION_KEYS = new Set<string>(SITE_DIMENSIONS.map((d) => d.key));

/** The website interview's fixed opening, for when Claude can't answer in time. */
export const SITE_FIRST_QUESTION = {
  text: 'What is the name of the organisation this site is for, and what is the one thing a visitor should do on it?',
  dimension: 'purpose',
  suggestions: ['Get in touch', 'Book a visit', 'Decide for me'],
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

type Asked = { question: string; dimension: SiteDimensionKey; suggestions: string[]; label: string; about: string };
type Hooks = { ask?: (asked: Asked, patches: BriefPatch[]) => Promise<void>; effects?: (raw: unknown) => Promise<void> };

/** One turn of a website's interview: the same stream as an app's, run by the site interviewer over the site Brief. */
@Injectable()
export class SiteInterviewService {
  private readonly log = new Logger('SiteInterview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly sites: SiteService, private readonly usage: UsageService) {}

  /** How long a run may take before it is stopped (a field so a test can shorten it). */
  private readonly limitMs = INTERVIEW_TURN_LIMIT_MS;

  ready() {
    return claudeProblem() === null;
  }

  /**
   * One run of the site interviewer on `input` (`args`: the mode it is started in), as the app's (`InterviewService.run`, which says what
   * `hooks` are): its patches and coverage go to `emit` as they come, its usage is recorded under `label`, and what it learned is
   * returned. Nothing is saved here, except through `hooks`. `again`: what the person is told to do if the run takes too long (it is
   * stopped after `limitMs`).
   */
  private async run(project: ProjectRow, input: object, args: string[], label: string, again: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal, hooks: Hooks = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-site-turn-'));
    const file = path.join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input));

    const got = { patches: [] as BriefPatch[], asked: null as Asked | null, failure: null as string | null, stderr: [] as string[], aborted: false, kept: false, hookFailed: null as unknown };
    let chain: Promise<void> = Promise.resolve();
    const inOrder = (hook: () => Promise<void>) => { chain = chain.then(hook).catch((e) => { got.hookFailed ??= e; stop(); }); };
    const run = spawnGroup('bun', [SITE_INTERVIEWER_ENTRY, '--input', file, ...args], {
      cwd: REPO,
      env: claudeChildEnv(),
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        const patch = e.type === 'brief.patch' ? patchOfEvent(e) : null;
        if (patch) {
          got.patches.push(patch);
          emit({ type: 'brief.patch', ...patch });
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'ask' && typeof e.question === 'string' && !got.asked) {
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as SiteDimensionKey) : 'purpose';
          const asked: Asked = { question: e.question, dimension, suggestions: Array.isArray(e.suggestions) ? (e.suggestions as string[]).slice(0, 4) : [], ...cleanAsk(e) };
          got.asked = asked;
          const written = [...got.patches];
          if (hooks.ask && !signal?.aborted) inOrder(async () => { await hooks.ask!(asked, written); got.kept = true; });   // an answer cancelled before its question is asked asks nothing
        } else if (e.type === 'effects' && hooks.effects) {
          const raw = e.effects;
          inOrder(() => hooks.effects!(raw));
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
    const onAbort = () => { if (!got.kept) stop(); };   // the question is saved: let the run finish writing its previews
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    const timer = setTimeout(() => { got.failure ??= `The interviewer took too long. ${again}`; stop(); }, this.limitMs);
    try {
      await run.done;
      await chain;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      rmSync(dir, { recursive: true, force: true });
    }
    if (got.hookFailed) throw got.hookFailed;
    got.aborted = !!signal?.aborted;
    return got;
  }

  /** One turn, as the app's (`InterviewService.turn`): the question is saved and streamed the moment the interviewer asks it, its previews follow, a picked suggestion's effects go in first. */
  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal, pick?: AnswerPick | null) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    const picked = await applyPick(this.prisma, rows, pick ?? null, (patches) => this.sites.writeBrief(project, { patches }), emit, (why) => this.log.warn(`a picked suggestion's effects did not apply for ${project.slug}: ${why}`));
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.sites.briefData(cur, project.slug);

    const questions = rows.filter((m) => m.role === 'STUDIO').length;
    const label = questions ? `Interview · answer ${questions}` : 'Interview · opening question';
    const transcript = rows.slice(0, -1).map((m) => ({ role: m.role, text: m.text, dimension: m.dimension }));
    let msg: MessageRow | null = null;
    const got = await this.run(project, { brief, version: cur.version, transcript, answer, ...(picked ? { picked } : {}) }, [], label, 'Send your answer again.', emit, signal, {
      ask: async (asked, patches) => {
        if (patches.length) await saveTurn(() => this.sites.writeBrief(project, { patches }), (why) => this.log.warn(`could not save the interview's patches for ${project.slug}: ${why}`));
        msg = await this.say(project, asked.question, asked.dimension, asked.suggestions, { label: asked.label, about: asked.about }, emit);
      },
      effects: async (raw) => {
        const effects = msg && readEffects(raw, (msg.suggestions as string[]).length);
        if (!msg || !effects?.some(Boolean)) return;
        await this.projects.setEffects(msg.id, effects);
        emit({ type: 'question.effects', id: msg.id, effects });
      },
    });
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
    return this.say(project, FALLBACK[dimension], dimension, [], { label: '', about: '' }, emit);
  }

  /** Streams the question, keeps it as a message and says it is done: the same event as an app's, naming a site dimension (the page only reads the words). */
  private async say(project: ProjectRow, text: string, dimension: SiteDimensionKey, suggestions: string[], onMap: { label: string; about: string }, emit: (e: InterviewEvent) => void) {
    await streamQuestion(emit, text);
    const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text, dimension, suggestions, ...onMap });
    emit({ type: 'question.done', id: msg.id, dimension, suggestions, ...onMap } as unknown as InterviewEvent);
    return msg;
  }

  /** An edit the person wrote into a website's brief, read as an app's is (`InterviewService.edit`): no message, no question, `edit.done` at the end. */
  async edit(project: ProjectRow, text: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.sites.briefData(cur, project.slug);

    const last = rows[rows.length - 1];
    const transcript = rows.map((m) => ({ role: m.role, text: m.text, dimension: m.dimension }));
    const input = { brief, version: cur.version, transcript, edit: text, open: last?.role === 'STUDIO' ? last.text : null };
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
