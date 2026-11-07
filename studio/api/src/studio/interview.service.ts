import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InterviewError, saveTurn } from './interview-error';
import { INTERVIEWER_ENTRY, REPO, claudeChildEnv, claudeProblem } from './paths';
import { killGroup, spawnGroup } from './proc';
import { FIRST_QUESTION, ProjectsService } from './projects.service';
import { DIMENSIONS, INTERVIEW_TURN_LIMIT_MS, cleanAsk, coverage, patchOfEvent, stageOf, type BriefPatch, type DimensionKey, type InterviewEvent, type ModelSpend } from './shared';
import { UsageService } from './usage.service';

const DIMENSION_KEYS = new Set<string>(DIMENSIONS.map((d) => d.key));

/** A question for a dimension, when the model wrote none (a safety net: the model normally writes its own). */
const FALLBACK: Record<DimensionKey, string> = {
  purpose: FIRST_QUESTION.text,
  roles: 'Besides you, who else would work in it day to day, and is there anyone outside the team — customers, suppliers, partners — who should sign in too?',
  records: 'If you kept all of this in a spreadsheet today, what would the tabs be called?',
  lifecycles: 'Take the most important piece of work from the moment it arrives to the moment it’s finished: what are the steps, and who moves it along?',
  rules: 'Where does it go wrong today — a double booking, a missed payment, someone seeing what they shouldn’t? I’ll build in a guard for it.',
  screens: 'When each person opens the app first thing, what do they need to see before anything else?',
  notifications: 'Which moments shouldn’t wait for someone to check — and who needs to hear about them?',
  reports: 'At the end of the month, which two or three numbers tell you it’s going well?',
  design: 'I’ll propose a look that suits the business — any colours or brands you’d like it to feel close to, or shall I choose?',
  demo: 'For the demo, I’ll invent a few believable people and a month of activity — any names or situations you’d like to see in it?',
};

type Asked = { question: string; dimension: DimensionKey; suggestions: string[]; label: string; about: string };

/**
 * The Interviewer: one Agent SDK run per answer (studio/builder/src/interviewer.ts, spec §11). It
 * runs on the Claude subscription logged in on this machine unless STUDIO_CLAUDE_AUTH=api-key. Each
 * turn is fresh — the Brief with its coverage and lint, the transcript and the new answer.
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('Interview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService) {}

  /** How long a run may take before it is stopped (a field so a test can shorten it). */
  private readonly limitMs = INTERVIEW_TURN_LIMIT_MS;

  ready() {
    return claudeProblem() === null;
  }

  /**
   * One run of the interviewer on `input` (`args`: the mode it is started in): its patches and coverage go to `emit` as they come,
   * its usage is recorded under `label`, and what it learned is returned. Nothing is saved here. `again`: what the person is told to do
   * if the run takes too long (it is stopped after `limitMs`).
   */
  private async run(project: ProjectRow, input: object, args: string[], label: string, again: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-turn-'));
    const file = path.join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input));

    const got = { patches: [] as BriefPatch[], asked: null as Asked | null, failure: null as string | null, stderr: [] as string[], aborted: false };
    const run = spawnGroup('bun', [INTERVIEWER_ENTRY, '--input', file, ...args], {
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
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as DimensionKey) : 'purpose';
          got.asked = { question: e.question, dimension, suggestions: Array.isArray(e.suggestions) ? (e.suggestions as string[]).slice(0, 4) : [], ...cleanAsk(e) };
        } else if (e.type === 'error' && typeof e.message === 'string') {
          got.failure = e.message;
        } else if (e.type === 'usage') {
          this.log.log(`${label} for ${project.slug}: ${e.turns} model turns, ≈ $${Number(e.costUsd).toFixed(2)} API-equivalent`);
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
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { got.failure ??= `The interviewer took too long. ${again}`; stop(); }, this.limitMs);
    try {
      await run.done;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      rmSync(dir, { recursive: true, force: true });
    }
    got.aborted = !!signal?.aborted;
    return got;
  }

  /** Runs one turn for the project's latest PERSON message; `emit` receives the stream. */
  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.projects.briefData(cur);

    // each turn answers Studio's last question; the first turn asks the opening one
    const questions = rows.filter((m) => m.role === 'STUDIO').length;
    const label = questions ? `Interview · answer ${questions}` : 'Interview · opening question';
    const transcript = rows.slice(0, -1).map((m) => ({ role: m.role, text: m.text, dimension: m.dimension }));
    const got = await this.run(project, { brief, version: cur.version, transcript, answer }, [], label, 'Send your answer again.', emit, signal);
    if (got.aborted) throw new InterviewError('The answer was cancelled.');

    // The patches were validated by the interviewer against the same schema; persist them in one go.
    let latest = brief;
    if (got.patches.length) {
      const saved = await saveTurn(() => this.projects.writeBrief(project, { patches: got.patches }), (why) => this.log.warn(`could not save the interview's patches for ${project.slug}: ${why}`));
      latest = this.projects.briefData(saved);
    }

    const asked = got.asked;
    if (!asked) {
      if (got.failure) throw new InterviewError(got.failure);
      if (got.stderr.length) this.log.warn(`interviewer for ${project.slug} ended without a question: ${got.stderr.slice(-3).join(' | ')}`);
    }
    const dimension = asked?.dimension ?? stageOf(latest).focus ?? coverage(latest).weakest ?? 'purpose';
    const text = asked?.question ?? FALLBACK[dimension];
    for (const chunk of text.match(/\S+\s*/g) ?? [text]) {
      emit({ type: 'question.delta', text: chunk });
      await new Promise((r) => setTimeout(r, 18));
    }
    const suggestions = asked?.suggestions ?? [], onMap = { label: asked?.label ?? '', about: asked?.about ?? '' };
    const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text, dimension, suggestions, ...onMap });
    emit({ type: 'question.done', id: msg.id, dimension, suggestions, ...onMap });
    return msg;
  }

  /**
   * Reads an edit the person wrote into the brief (a sentence of their own, "Take out: …"): the interviewer records what the words
   * decide and asks nothing. It is not an answer, so no message is made (the open question stays the open question), and what
   * it records is saved the way a turn's is. Ends with `edit.done`; what goes wrong is thrown, for the stream's `error`.
   */
  async edit(project: ProjectRow, text: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.projects.briefData(cur);

    // the question still waiting: Studio's last line, with nothing of the person's after it
    const last = rows[rows.length - 1];
    const transcript = rows.map((m) => ({ role: m.role, text: m.text, dimension: m.dimension }));
    const input = { brief, version: cur.version, transcript, edit: text, open: last?.role === 'STUDIO' ? last.text : null };
    const got = await this.run(project, input, ['--mode', 'edit'], 'Interview · brief edit', 'Try the change again.', emit, signal);
    if (got.aborted) throw new InterviewError('The change was cancelled.');

    if (got.patches.length) {
      await saveTurn(() => this.projects.writeBrief(project, { patches: got.patches }), (why) => this.log.warn(`could not save the edit's patches for ${project.slug}: ${why}`));
    } else {
      if (got.failure) throw new InterviewError(got.failure);
      if (got.stderr.length) this.log.warn(`interviewer for ${project.slug} read an edit and recorded nothing: ${got.stderr.slice(-3).join(' | ')}`);
    }
    emit({ type: 'edit.done', applied: got.patches.length });
  }
}
