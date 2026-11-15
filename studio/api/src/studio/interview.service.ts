import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { INTERVIEWER_ENTRY, REPO, claudeChildEnv, claudeProblem } from './paths';
import { killGroup, spawnGroup } from './proc';
import { FIRST_QUESTION, ProjectsService } from './projects.service';
import { DIMENSIONS, coverage, stageOf, type BriefPatch, type DimensionKey, type InterviewEvent, type ModelSpend } from './shared';
import { UsageService } from './usage.service';

const TURN_LIMIT_MS = 240_000;
const DIMENSION_KEYS = new Set<string>(DIMENSIONS.map((d) => d.key));

/** A failure the person can act on, phrased for the interview page. */
export class InterviewError extends Error {}

/** A question for a dimension, when the model wrote none (a safety net: the model normally writes its own). */
const FALLBACK: Record<DimensionKey, string> = {
  purpose: FIRST_QUESTION.text,
  roles: 'Besides you, who else would work in it day to day, and is there anyone outside the team — customers, suppliers, partners — who should sign in too?',
  records: 'If you kept all of this in a spreadsheet today, what would the tabs be called?',
  lifecycles: 'Take the most important piece of work from the moment it arrives to the moment it’s finished: what are the steps, and who moves it along?',
  rules: 'Where does it go wrong today — a double booking, a missed payment, someone seeing what they shouldn’t? I’ll build in a guard for it.',
  screens: 'When each person opens the app first thing, what do they need to see before anything else?',
  components: 'Is there anything on screen that has to work a particular way — a calendar you drag bookings on, a signature on a tablet, a map, a player that remembers where you stopped?',
  notifications: 'Which moments shouldn’t wait for someone to check — and who needs to hear about them?',
  reports: 'At the end of the month, which two or three numbers tell you it’s going well?',
  design: 'I’ll propose a look that suits the business — any colours or brands you’d like it to feel close to, or shall I choose?',
  demo: 'For the demo, I’ll invent a few believable people and a month of activity — any names or situations you’d like to see in it?',
};

type Asked = { question: string; dimension: DimensionKey; suggestions: string[] };

/**
 * The Interviewer: one Agent SDK run per answer (studio/builder/src/interviewer.ts, spec §11). It
 * runs on the Claude subscription logged in on this machine unless STUDIO_CLAUDE_AUTH=api-key. Each
 * turn is fresh — the Brief with its coverage and lint, the transcript and the new answer.
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('Interview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService) {}

  ready() {
    return claudeProblem() === null;
  }

  /** Runs one turn for the project's latest PERSON message; `emit` receives the stream. */
  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    // the previous turn's question was shown before its last brief updates were saved: wait for them
    await this.projects.briefSettled(project.id);
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.projects.briefData(cur);

    const dir = mkdtempSync(path.join(tmpdir(), 'studio-turn-'));
    const input = path.join(dir, 'input.json');
    writeFileSync(input, JSON.stringify({ brief, version: cur.version, transcript: rows.slice(0, -1).map((m) => ({ role: m.role, text: m.text, dimension: m.dimension })), answer }));

    const patches: BriefPatch[] = [];
    let asked: Asked | null = null;
    let failure: string | null = null;
    const stderr: string[] = [];
    let questionIn: () => void = () => undefined;
    const questionSeen = new Promise<void>((resolve) => { questionIn = resolve; });

    const run = spawnGroup('bun', [INTERVIEWER_ENTRY, '--input', input], {
      cwd: REPO,
      env: claudeChildEnv(),
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        if (e.type === 'brief.patch' && typeof e.path === 'string') {
          patches.push({ path: e.path, value: e.value });
          emit({ type: 'brief.patch', path: e.path, value: e.value });
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'ask' && typeof e.question === 'string' && !asked) {
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as DimensionKey) : 'purpose';
          asked = { question: e.question, dimension, suggestions: Array.isArray(e.suggestions) ? (e.suggestions as string[]).slice(0, 4) : [] };
          questionIn();
        } else if (e.type === 'error' && typeof e.message === 'string') {
          failure = e.message;
        } else if (e.type === 'usage') {
          this.log.log(`turn for ${project.slug}: ${e.turns} model turns, ≈ $${Number(e.costUsd).toFixed(2)} API-equivalent`);
          // each turn answers Studio's last question; the first turn asks the opening one
          const asked = rows.filter((m) => m.role === 'STUDIO').length;
          if (Array.isArray(e.spend)) {
            void this.usage
              .record({ projectId: project.id, stage: 'INTERVIEW', label: asked ? `Interview · answer ${asked}` : 'Interview · opening question', turns: Number(e.turns) || 0 }, e.spend as ModelSpend[])
              .catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
          }
        }
      },
      onErrLine: (line) => { stderr.push(line); if (stderr.length > 30) stderr.shift(); },
    });

    const stop = () => void killGroup(run.child.pid, 1000);
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { failure ??= 'The interviewer took too long. Send your answer again.'; stop(); }, TURN_LIMIT_MS);
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      rmSync(dir, { recursive: true, force: true });
    };
    // The patches were validated by the interviewer against the same schema; persist what has come, in one go.
    const persist = async () => {
      const batch = patches.splice(0);
      if (!batch.length) return null;
      try {
        return await this.projects.writeBrief(project, { patches: batch }, true);
      } catch (e) {
        this.log.warn(`could not save the interview's patches for ${project.slug}: ${(e as Error).message}`);
        return null;
      }
    };

    try {
      await Promise.race([run.done, questionSeen]);
    } catch (e) {
      cleanup();
      throw e;
    }

    const early = asked as Asked | null;
    if (early && !signal?.aborted) {
      // The question is in: show it now. The interviewer may still be finishing (a brief update it wrote after its
      // question, in a few answers in a hundred): that is saved behind the question, and the next answer, edit or
      // approval waits for it. Closing the answer's stream no longer stops it.
      signal?.removeEventListener('abort', stop);
      await persist();
      const msg = await this.deliver(project, early.question, early.dimension, early.suggestions, emit);
      this.projects.holdBrief(project.id, (async () => {
        try {
          await run.done;
          await persist();
        } catch (e) {
          this.log.warn(`the interview's last updates for ${project.slug} were not saved: ${(e as Error).message}`);
        } finally {
          cleanup();
        }
      })());
      return msg;
    }

    try {
      await run.done;
    } finally {
      cleanup();
    }
    if (signal?.aborted) throw new InterviewError('The answer was cancelled.');

    const saved = await persist();
    const latest = saved ? this.projects.briefData(saved) : brief;

    const got = asked as Asked | null;
    if (!got) {
      if (failure) throw new InterviewError(failure);
      if (stderr.length) this.log.warn(`interviewer for ${project.slug} ended without a question: ${stderr.slice(-3).join(' | ')}`);
    }
    const dimension = got?.dimension ?? stageOf(latest).focus ?? coverage(latest).weakest ?? 'purpose';
    const text = got?.question ?? FALLBACK[dimension];
    return this.deliver(project, text, dimension, got?.suggestions ?? [], emit);
  }

  /** The question, word by word, saved as the interviewer's message, and its end. */
  private async deliver(project: ProjectRow, text: string, dimension: DimensionKey, suggestions: string[], emit: (e: InterviewEvent) => void) {
    for (const chunk of text.match(/\S+\s*/g) ?? [text]) {
      emit({ type: 'question.delta', text: chunk });
      await new Promise((r) => setTimeout(r, 18));
    }
    const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text, dimension, suggestions });
    emit({ type: 'question.done', id: msg.id, dimension, suggestions });
    return msg;
  }
}
