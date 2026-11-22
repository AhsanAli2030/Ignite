import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Message as MessageRow, Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { applyPick, askedOf, detailOf, hookChain, noteOf, questionHooks, sayAsked, thoughtOf, transcriptOf, writingEvent, type Asked as AskedOf, type Hooks } from './interview-ask';
import { InterviewError, saveTurn } from './interview-error';
import { INTERVIEWER_ENTRY, REPO, claudeChildEnv, claudeProblem } from './paths';
import { killGroup, spawnGroup } from './proc';
import { FIRST_QUESTION, ProjectsService } from './projects.service';
import { SettingsService } from './settings.service';
import { DIMENSIONS, INTERVIEW_TURN_LIMIT_MS, coverage, patchOfEvent, stageOf, type AnswerPick, type BriefPatch, type DimensionKey, type InterviewEvent, type ModelSpend, type Target } from './shared';
import { resolvePiece, withSources } from './target';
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
  components: 'Is there something a screen can’t do without — a calendar to book on, a map, a signature, a chart?',
  notifications: 'Which moments shouldn’t wait for someone to check — and who needs to hear about them?',
  reports: 'At the end of the month, which two or three numbers tell you it’s going well?',
  design: 'I’ll propose a look that suits the business — any colours or brands you’d like it to feel close to, or shall I choose?',
  demo: 'For the demo, I’ll invent a few believable people and a month of activity — any names or situations you’d like to see in it?',
};

type Asked = AskedOf<DimensionKey>;

/**
 * The Interviewer: one Agent SDK run per answer (studio/builder/src/interviewer.ts, spec §11). It
 * runs on the Claude subscription logged in on this machine unless STUDIO_CLAUDE_AUTH is api-key or interview-key, which bill the key. Each
 * turn is fresh — the Brief with its coverage and lint, the transcript and the new answer.
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('Interview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService, private readonly settings: SettingsService) {}

  /** How long a run may take before it is stopped (a field so a test can shorten it). */
  private readonly limitMs = INTERVIEW_TURN_LIMIT_MS;

  ready() {
    return claudeProblem(true) === null;
  }

  /**
   * One run of the interviewer on `input` (`args`: the mode it is started in): its patches and coverage go to `emit` as they come,
   * its usage is recorded under `label`, and what it learned is returned. Nothing is saved here, except through `hooks`. `again`: what
   * the person is told to do if the run takes too long (it is stopped after `limitMs`).
   *
   * `hooks` are what a turn does the moment the interviewer says it (item 5), one after another, so the question is saved before its
   * previews: `ask` gets the question and the patches written so far, `effects` gets what each suggestion would do. Once `ask` has
   * finished the turn stands: an abort after it no longer stops the run, which goes on writing the previews (its limit still applies).
   * A hook that throws stops the run and is thrown from here.
   */
  private async run(project: ProjectRow, input: object, args: string[], label: string, again: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal, hooks: Hooks<Asked> = {}) {
    const chosen = await this.settings.interviewEnv();   // the model and effort chosen in Settings, when it has any
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-turn-'));
    const file = path.join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input));

    const got = { patches: [] as BriefPatch[], asked: null as Asked | null, failure: null as string | null, stderr: [] as string[], aborted: false };
    const queued = hookChain(hooks, () => stop(), signal, (why) => this.log.warn(`interview for ${project.slug}: ${why}`));
    const run = spawnGroup('bun', [INTERVIEWER_ENTRY, '--input', file, ...args], {
      cwd: REPO,
      env: { ...claudeChildEnv(true), ...chosen },
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        const patch = e.type === 'brief.patch' ? patchOfEvent(e) : null;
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
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as DimensionKey) : 'purpose';
          const asked = askedOf(e, e.question, dimension);
          got.asked = asked;
          queued.ask(asked, [...got.patches]);
        } else if (e.type === 'effects') {
          queued.effects(e.effects);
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

  /**
   * Runs one turn for the project's latest PERSON message; `emit` receives the stream. `pick`: the answer is a suggestion of the question
   * it replies to (or several of a multi's, or a number); its stored effects are applied first when they still apply (see `applyPick`), and the interviewer is told.
   *
   * The question is saved and sent the moment the interviewer asks it, while it is still writing the previews (item 5): the patches
   * so far are saved after the lead is streamed and just before the message is kept, then `question.done` is sent; the previews are stored and sent when they come.
   * The interviewer's thoughts and notes are relayed as they come and never saved.
   */
  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal, pick?: AnswerPick | null) {
    const problem = claudeProblem(true);
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    // the second line of the suggestion the answer is, when it is one as written (a pick, or the same words typed): the question is the message just before the answer
    const answerDetail = detailOf(rows[rows.map((m) => m.role).lastIndexOf('PERSON') - 1], answer);
    const picked = await applyPick(this.prisma, rows, pick ?? null, (patches) => this.projects.writeBrief(project, { patches }), emit, (why) => this.log.warn(`a picked suggestion's effects did not apply for ${project.slug}: ${why}`));
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.projects.briefData(cur);

    // each turn answers Studio's last question; the first turn asks the opening one
    const questions = rows.filter((m) => m.role === 'STUDIO').length;
    const label = questions ? `Interview · answer ${questions}` : 'Interview · opening question';
    const transcript = transcriptOf(rows.slice(0, -1));
    const asking = questionHooks<Asked, MessageRow>({
      write: (patches) => this.projects.writeBrief(project, { patches }),
      say: (asked, save) => this.say(project, asked, emit, save),
      setEffects: (id, effects) => this.projects.setEffects(id, effects),
      emit,
      log: (why) => this.log.warn(`${why} (${project.slug})`),
    });
    const got = await this.run(project, { brief, version: cur.version, transcript, answer, ...(answerDetail ? { answerDetail } : {}), ...(picked ? { picked } : {}) }, [], label, 'Send your answer again.', emit, signal, asking.hooks);
    const msg = asking.message;
    if (msg) return msg;   // the turn stands from the question on: whatever happened after it (an abort, the run's end) is not its failure
    if (got.aborted) throw new InterviewError('The answer was cancelled.');

    // no question came (the run failed, or ended without one): the patches are saved, and the stage's own question is asked
    let latest = brief;
    if (got.patches.length) {
      const saved = await saveTurn(() => this.projects.writeBrief(project, { patches: got.patches }), (why) => this.log.warn(`could not save the interview's patches for ${project.slug}: ${why}`));
      latest = this.projects.briefData(saved);
    }
    if (got.failure) throw new InterviewError(got.failure);
    if (got.stderr.length) this.log.warn(`interviewer for ${project.slug} ended without a question: ${got.stderr.slice(-3).join(' | ')}`);
    const dimension = stageOf(latest).focus ?? coverage(latest).weakest ?? 'purpose';
    return this.say(project, { question: FALLBACK[dimension], lead: [], dimension, suggestions: [], details: null, label: '', about: '', control: { kind: 'words' } }, emit);
  }

  /** Streams Studio's lead, keeps the question with its pieces as a message and says it is done. */
  private say(project: ProjectRow, asked: Asked, emit: (e: InterviewEvent) => void, save?: () => Promise<unknown>) {
    return sayAsked((m) => this.projects.addMessage(project.id, m), asked, emit, save);
  }

  /**
   * Reads an edit the person wrote into the brief (a sentence of their own, "Take out: …"): the interviewer records what the words
   * decide and asks nothing. It is not an answer, so no message is made (the open question stays the open question), and what
   * it records is saved the way a turn's is. Ends with `edit.done`; what goes wrong is thrown, for the stream's `error`. `target`: what the
   * person pointed at when they wrote it: resolved and given to the interviewer in its input (kept nowhere: an edit makes no job).
   */
  async edit(project: ProjectRow, text: string, emit: (e: InterviewEvent) => void, signal?: AbortSignal, target?: Target) {
    const problem = claudeProblem(true);
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.projects.briefData(cur);

    // the question still waiting: Studio's last line, with nothing of the person's after it
    const last = rows[rows.length - 1];
    const transcript = transcriptOf(rows);
    // what the person pointed at, as the brief and the plan have it now (a target that is not found, or cannot be read, is left out)
    const about = target ? await withSources(this.prisma, project, (m) => this.log.warn(m), null, (src) => resolvePiece(src, target)) : null;
    const input = { brief, version: cur.version, transcript, edit: text, open: last?.role === 'STUDIO' ? last.text : null, ...(about ? { target: about } : {}) };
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
