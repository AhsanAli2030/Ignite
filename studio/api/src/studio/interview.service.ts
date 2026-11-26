import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Message as MessageRow, Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hookChain, noteOf, thoughtOf, transcriptOf, writingEvent, type Hooks } from './interview-ask';
import { InterviewError, saveTurn } from './interview-error';
import { INTERVIEWER_ENTRY, REPO, SITE_INTERVIEWER_ENTRY, claudeChildEnv, claudeProblem } from './paths';
import { killGroup, spawnGroup } from './proc';
import { ProjectsService } from './projects.service';
import { SettingsService } from './settings.service';
import {
  APPROVE_AT, BATCH_LIMITS, BRIEF_UNSAVED, FORM_LIMITS, INTERVIEW_READ_LIMIT_MS, INTERVIEW_TURN_LIMIT_MS, MAX_QUESTIONS, MAX_ROUNDS, SITE_APPROVE_AT, applyPatch, applySitePatch,
  batchQuestionSchema, briefReady, coverage, describePatch, describeSitePatch, formOf, lint, patchOfEvent, roundsOf, siteBriefReady, siteCoverage, siteDecidedOf, siteLint,
  type InterviewRound, type BatchQuestion, type Brief, type BriefPatch, type InterviewEvent, type MessageForm, type ModelSpend, type SiteBrief, type Target,
} from './shared';
import { sitePatch } from './site/site-patch';
import { SiteService } from './site/site.service';
import { resolvePiece, withSources } from './target';
import { UsageService } from './usage.service';

type Emit = (e: InterviewEvent) => void;

/** An app's brief or a website's: what the interviewer of the project's kind reads and writes. */
type AnyBrief = Brief | SiteBrief;
type BriefRow = NonNullable<Awaited<ReturnType<ProjectsService['latestBrief']>>>;
/**
 * What a read and a change need to know of the project's kind (`kindOf`): an app's interviewer and Brief, or (since 2026-11-26) a website's, in the same plan
 * mode (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md). `keep`: a patch as it may be saved (a website's never touches the uploads or
 * the kit's own record), null to drop it. `extra`: what the interviewer is given besides the read (a website's: the owner's email, its email tab's prefill).
 */
type Kind = {
  entry: string;
  data: (row: BriefRow) => AnyBrief;
  carry: (b: AnyBrief, carry: BriefPatch[]) => AnyBrief | null;
  ready: (b: AnyBrief) => boolean;
  notReady: (b: AnyBrief) => string;
  summary: (b: AnyBrief) => string;
  decided: (b: AnyBrief) => string[];
  write: (project: ProjectRow, patches: BriefPatch[]) => Promise<BriefRow>;
  keep: (p: BriefPatch) => BriefPatch | null;
  describe: (path: string, value: unknown) => string | null;
  extra: (project: ProjectRow) => Promise<Record<string, unknown>>;
};

/** What a read came for, as the interviewer said it: a round of questions (the first, or a follow-up), or its end (with whether the brief can be approved as it stands). */
export type Ended = { kind: 'questions'; recap: string; questions: BatchQuestion[] } | { kind: 'done'; summary: string; decided: string[]; ready: boolean };

/** What a read says when it took too long: it is tried once more, then the interview is stalled with this. */
const SLOW_READ = 'Studio took too long writing the brief. Try again.';
/** What a read says when it ended twice with neither its round nor its end, and said no reason of its own. */
const UNFINISHED = 'Studio couldn’t finish writing the brief. Try again.';
/** What a read says when something it did not expect stopped it. */
const UNEXPECTED = 'Studio stopped unexpectedly while writing the brief. Try again.';
/** The longest note of what Studio wrote down that is sent on (`noted`): a long one (a whole lifecycle, a long list) is cut, not dropped. */
const NOTED_MAX = 120;
/** The longest question sent while the round is written (`question`): the round's own limit. */
const QUESTION_MAX = 240;

/** Words fit to show as they are: text, trimmed onto one line, with no markup, cut at `max` characters with an ellipsis; null when there are none. */
function plain(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!t || /[<`]/.test(t)) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * The round as the interviewer printed it, read the way the card draws it (`batchQuestionSchema`): a question that does not read, or
 * that repeats another's id, is left out and logged (its default is in the brief already), and at most `MAX_QUESTIONS` are kept. The
 * interviewer checks each one before it prints the round, so this is a cap where the form is written, not a second judge.
 */
function readRound(raw: unknown, log: (why: string) => void): BatchQuestion[] {
  if (!Array.isArray(raw)) {
    log('its round has no list of questions');
    return [];
  }
  const ids = new Set<string>();
  const read = raw.flatMap((q, i) => {
    const r = batchQuestionSchema.safeParse(q);
    if (!r.success) {
      log(`question ${i + 1} of its round does not read (${r.error.issues[0]?.message ?? 'no reason'}): it is left out`);
      return [];
    }
    if (ids.has(r.data.id)) return [];
    ids.add(r.data.id);
    return [r.data];
  });
  return read.slice(0, MAX_QUESTIONS);
}

/** The end as the interviewer printed it, capped where it is written: the summary at its length, and at most six lines of what Studio decided, trimmed, none empty. */
function doneOf(e: Record<string, unknown>): Extract<Ended, { kind: 'done' }> {
  const summary = typeof e.summary === 'string' ? e.summary.trim().slice(0, FORM_LIMITS.summaryChars) : '';
  const decided = Array.isArray(e.decided) ? e.decided.filter((d): d is string => typeof d === 'string').map((d) => d.trim()).filter(Boolean).slice(0, FORM_LIMITS.decided) : [];
  return { kind: 'done', summary, decided, ready: e.ready === true };
}

/** The brief with what a read's earlier try wrote put on it (patches not saved yet); null when they no longer apply to it. */
function withCarry(brief: Brief, carry: BriefPatch[]): Brief | null {
  try {
    return carry.reduce(applyPatch, brief);
  } catch {
    return null;
  }
}

/** A website's brief with what a read's earlier try wrote put on it; null when they no longer apply to it. */
function withSiteCarry(brief: SiteBrief, carry: BriefPatch[]): SiteBrief | null {
  try {
    return carry.reduce(applySitePatch, brief);
  } catch {
    return null;
  }
}

/** Why a website's brief can't be approved, as a stalled interview says it. */
function siteNotReady(b: SiteBrief): string {
  const covered = siteCoverage(b).total;
  const gaps = [
    ...(covered < SITE_APPROVE_AT ? [`it covers ${covered}% and needs ${SITE_APPROVE_AT}%`] : []),
    ...siteLint(b).filter((i) => i.level === 'blocking').map((i) => `${i.section}: ${i.message}`),
  ];
  return `Studio couldn’t finish the brief: ${gaps.slice(0, 3).join('; ') || 'it can’t be approved as it stands'}. Try again.`;
}

/** Why a brief can't be approved, in the sentence a stalled interview shows: how much it covers when that is too little, then its first blocking items. */
function notReady(b: Brief): string {
  const covered = coverage(b).total;
  const gaps = [
    ...(covered < APPROVE_AT ? [`it covers ${covered}% and needs ${APPROVE_AT}%`] : []),
    ...lint(b).filter((i) => i.level === 'blocking').map((i) => `${i.section}: ${i.message}`),
  ];
  return `Studio couldn’t finish the brief: ${gaps.slice(0, 3).join('; ') || 'it can’t be approved as it stands'}. Try again.`;
}

/**
 * What Studio decided when it ends a read itself (the interviewer never said its end): how people get in, from the brief's access, in the words the
 * live feed uses ("Sign-in: Front desk is invited; Patient signs up themselves"), with each role by its label. None when the brief says nothing of it.
 */
function decidedOf(b: Brief): string[] {
  if (b.access.signIn !== 'none' && !b.access.signUp.length) return [];
  const label = (k: string) => b.roles.find((r) => r.key === k)?.label || k;
  const line = describePatch('access', { ...b.access, signUp: b.access.signUp.map((s) => ({ ...s, role: label(s.role) })) });
  return line ? [line] : [];
}

/** The words of a round's message, for any reader without its form (a change's transcript, an older page): Studio's read-back, then each question under its tab. */
const roundText = (recap: string, questions: BatchQuestion[]) => [recap, ...questions.map((q) => `${q.header}: ${q.question}`)].filter(Boolean).join('\n');
/** The words of the end's message: Studio's summary, then what it decided for the person. */
const doneText = (d: Extract<Ended, { kind: 'done' }>) => [d.summary || 'The brief is written.', ...(d.decided.length ? ['Studio decided:', ...d.decided.map((x) => `- ${x}`)] : [])].join('\n');

/**
 * What a read is given besides the brief, from the conversation so far (`rows`, oldest first; `fallback`: the project's one-liner, for a
 * project that has no message of the person's). The rounds are read with studio-shared `roundsOf`: each questions form, with the answers
 * that name it.
 * - `mode`: `answers` once the latest round has its answers, else `open`. An older interview is read in open mode.
 * - `round` (answers): which round was answered, the latest's place (1, or 2 for the follow-up); null in open mode.
 * - `description`: what the person wrote before the first round (all of it, when no round was asked): each message of theirs without a
 *   form, blank lines between. An older interview's is only its first message: everything after it is its transcript.
 * - `legacy`: the transcript of an older interview, one that asked one question a turn and never finished (a question of Studio's
 *   without a form, or with a form from before plan mode, said before any round): its lines after the first, as a change reads them
 *   (`transcriptOf`). The read wraps it up.
 * - `batch` (answers): the latest round as the card drew it, the person's answers, and their note, with whatever they sent after the
 *   answers added to it ("Also said: …": words sent while the interview was stalled).
 * - `earlier` (answers): every round answered before the latest, oldest first, in the same shape, so the follow-up's read has round 1's
 *   answers too.
 */
export function readOf(rows: MessageRow[], fallback: string) {
  const forms: (MessageForm | null)[] = rows.map(formOf);
  const rounds = roundsOf(rows);
  const latest = rounds.at(-1) ?? null;
  const head = rounds.length ? rows.slice(0, rounds[0].at) : rows;
  const plainOf = (m: MessageRow, i: number) => !forms[i] && (m.role === 'PERSON' || m.role === 'STUDIO');
  const first = head.findIndex((m, i) => m.role === 'PERSON' && !forms[i]);
  const legacy = head.some((m, i) => m.role === 'STUDIO' && !forms[i]);
  const said = head.filter((m, i) => m.role === 'PERSON' && !forms[i]).map((m) => m.text.trim()).filter(Boolean);
  const description = (legacy && first >= 0 ? head[first].text.trim() : said.join('\n\n')) || fallback;
  // an older interview's lines, whatever forms of its own era they carry (their words are what was said)
  const lines = legacy ? transcriptOf(head.slice(first + 1).filter((m) => m.role === 'PERSON' || m.role === 'STUDIO')) : [];
  // a round as the read gets it: its note, with the words the person sent after its answers and before the next round
  const batchOf = (r: InterviewRound, next: InterviewRound | undefined) => {
    const a = r.answers!;
    const until = next?.at ?? rows.length;
    const after = rows.slice(a.at + 1, until).filter((m, j) => m.role === 'PERSON' && plainOf(m, a.at + 1 + j)).map((m) => m.text.trim()).filter(Boolean);
    return { questions: r.questions, answers: a.answers, note: [a.note.trim(), ...after.map((t) => `Also said: ${t}`)].filter(Boolean).join('\n') };
  };
  const answered = latest?.answers ? latest : null;
  return {
    mode: answered ? ('answers' as const) : ('open' as const),
    round: answered ? answered.batch : null,
    description,
    legacy: lines,
    batch: answered ? batchOf(answered, undefined) : null,
    earlier: answered ? rounds.slice(0, -1).flatMap((r, i) => (r.answers ? [batchOf(r, rounds[i + 1])] : [])) : [],
  };
}

/**
 * The App Interviewer (studio/builder/src/interviewer.ts), in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md).
 * Ask first, then plan: Studio reads the person's description, writes what it understood and asks a round of at most four questions (or,
 * when the description settles everything, writes the whole Brief and finishes); the answers come back as one message, and the next read
 * writes the whole Brief and finishes, or asks one short follow-up round, whose answers a last read records before it always finishes. Each
 * read is a fresh run of the interviewer: the Brief, the description, an older interview's transcript when there is one, and every round
 * answered so far with its answers. A change
 * the person asks for once the interview is done, and words written into the Brief, are read as an edit. It runs on the Claude
 * subscription logged in on this machine unless STUDIO_CLAUDE_AUTH is api-key or interview-key, which bill the key. A website's
 * interview is the same plan mode since 2026-11-26 (`kindOf`: its own interviewer, studio/builder/src/site/interviewer.ts, over its Brief).
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('Interview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService, private readonly settings: SettingsService, private readonly sites: SiteService) {}

  /** The project's kind, as a read and a change use it (see `Kind`): a website's interviewer, brief and checks, or an app's. */
  private kindOf(p: ProjectRow): Kind {
    if (p.kind === 'SITE') {
      return {
        entry: SITE_INTERVIEWER_ENTRY,
        data: (row) => this.sites.briefData(row, p.slug),
        carry: (b, c) => withSiteCarry(b as SiteBrief, c),
        ready: (b) => siteBriefReady(b as SiteBrief),
        notReady: (b) => siteNotReady(b as SiteBrief),
        summary: (b) => (b as SiteBrief).site.oneLiner,
        decided: (b) => siteDecidedOf(b as SiteBrief),
        write: (project, patches) => this.sites.writeBrief(project, { patches }),
        keep: sitePatch,
        describe: describeSitePatch,
        extra: async (project) => ({ accountEmail: await this.sites.ownerEmail(project).catch(() => '') }),
      };
    }
    return {
      entry: INTERVIEWER_ENTRY,
      data: (row) => this.projects.briefData(row),
      carry: (b, c) => withCarry(b as Brief, c),
      ready: (b) => briefReady(b as Brief),
      notReady: (b) => notReady(b as Brief),
      summary: (b) => (b as Brief).app.oneLiner,
      decided: (b) => decidedOf(b as Brief),
      write: (project, patches) => this.projects.writeBrief(project, { patches }),
      keep: (x) => x,
      describe: describePatch,
      extra: async () => ({}),
    };
  }

  /** How long an edit's run may take before it is stopped (a field so a test can shorten it). */
  private readonly limitMs = INTERVIEW_TURN_LIMIT_MS;
  /** How long one try of a read may take: it writes the whole Brief (a field so a test can shorten it). */
  private readonly readLimitMs = INTERVIEW_READ_LIMIT_MS;

  ready() {
    return claudeProblem(true) === null;
  }

  /**
   * One run of the interviewer on `input` (`args`: the mode it is started in, `--mode edit` for an edit): what it writes goes to `emit` as
   * it comes (the patches and the coverage, the thoughts, what is being written; a read's read-back, what it notes, and each question while
   * the round is written), its usage is recorded under `label`, and what it did is returned. Nothing is saved here, except through `hooks`.
   * `slow`: the sentence for a run that takes too long (it is stopped after `opts.limitMs`, an edit's limit by default).
   *
   * `hooks.ask` is what a read does the moment the interviewer says what it came for: its round (a `questions` line), or its end (a `finish`
   * line on a brief that can be approved). It gets that and the patches written so far, and saves them and keeps the form as Studio's
   * message (`deliver`). From then the read stands: an abort no longer stops the run, and what it thinks or writes after is not for the page.
   * A `finish` on a brief that can't be approved is not delivered: it is returned (`ended`), and the read tries again. A hook that throws
   * stops the run and is thrown from here. `opts.say`: whether this run's read-back is relayed (a second try of a read would say it twice).
   */
  private async run(project: ProjectRow, input: object, args: string[], label: string, slow: string, emit: Emit, signal?: AbortSignal, hooks: Hooks<Ended> = {}, opts: { say?: boolean; limitMs?: number } = {}) {
    const chosen = await this.settings.interviewEnv();   // the model and effort chosen in Settings, when it has any
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-turn-'));
    const file = path.join(dir, 'input.json');
    writeFileSync(file, JSON.stringify(input));

    const got = { patches: [] as BriefPatch[], ended: null as Ended | null, said: false, failure: null as string | null, stderr: [] as string[], aborted: false };
    const queued = hookChain(hooks, () => stop(), signal, (why) => this.log.warn(`interview for ${project.slug}: ${why}`));
    const kind = this.kindOf(project);
    const run = spawnGroup('bun', [kind.entry, '--input', file, ...args], {
      cwd: REPO,
      env: { ...claudeChildEnv(true), ...chosen },
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        const raw = e.type === 'brief.patch' ? patchOfEvent(e) : null;
        const patch = raw && kind.keep(raw);
        if (patch) {
          got.patches.push(patch);
          const note = noteOf(e.note);
          emit({ type: 'brief.patch', ...patch, ...(note ? { note } : {}) });
        } else if (e.type === 'thinking') {
          const text = queued.kept ? undefined : thoughtOf(e.text);   // once the round or the end is kept the page has no thought line to put it on
          if (text) emit({ type: 'interview.thinking', text });
        } else if (e.type === 'writing') {
          const writing = queued.kept ? undefined : writingEvent(e);   // nor is anything written then
          if (writing) emit(writing);
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'say') {
          // the read-back as it is written: each piece adds to the words before it
          if (opts.say && !queued.kept && typeof e.text === 'string' && e.text) {
            got.said = true;
            emit({ type: 'say', text: e.text });
          }
        } else if (e.type === 'noted') {
          const text = queued.kept ? null : plain(e.text, NOTED_MAX);
          if (text) emit({ type: 'noted', text });
        } else if (e.type === 'question') {
          const header = plain(e.header, BATCH_LIMITS.headerChars), text = plain(e.text, QUESTION_MAX);
          if (!queued.kept && Number.isInteger(e.index) && (e.index as number) >= 0 && header && text) emit({ type: 'question', index: e.index as number, header, text });
        } else if (e.type === 'retract') {
          if (!queued.kept) emit({ type: 'retract' });
        } else if (e.type === 'questions' && !got.ended) {
          const questions = readRound(e.questions, (why) => this.log.warn(`interviewer for ${project.slug}: ${why}`));
          if (questions.length) {
            got.ended = { kind: 'questions', recap: typeof e.recap === 'string' ? e.recap : '', questions };
            queued.ask(got.ended, [...got.patches]);
          }
        } else if (e.type === 'finish' && !got.ended) {
          got.ended = doneOf(e);
          if (got.ended.ready) queued.ask(got.ended, [...got.patches]);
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
    const timer = setTimeout(() => { got.failure ??= slow; stop(); }, opts.limitMs ?? this.limitMs);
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
   * An app's read (plan mode): of the description (a new project's, an older interview's to wrap up, or one that stalled, with whatever
   * the person added), or of the answers to its latest round (the last form). Studio writes the brief and either asks a round or finishes;
   * `emit` gets the stream: the read-back (`say`, from the first try only), what it notes, the brief's patches, its thoughts, each question
   * while the round is written, then the saved round (`questions`) or end (`interview.done`), which settles the run. Returns that message.
   *
   * The patches are saved once, when the round or the end is delivered (`deliver`), so a page that joins the run part way and applies the
   * events it was told never applies them twice; `opts.onSaved` is called right after (the controller asks for the look then, so it is
   * made while the person answers). A try that ends with neither, or with an end on a brief that can't be approved, is tried once more,
   * from the brief with what the first try wrote (and told so: `retry`); between the two the page is told to take back the questions it was
   * shown (`retract`) and Studio says it is trying again. After two, a brief that can be approved with what was written is done by itself,
   * with how people get in as what Studio decided (`decidedOf`); any other is saved as it was written and the read fails (InterviewError)
   * with the reason, which the project shows beside Try again (`interviewErrors`).
   */
  async read(project: ProjectRow, emit: Emit, signal?: AbortSignal, opts: { onSaved?: (ended: Ended) => void } = {}): Promise<MessageRow> {
    this.projects.interviewErrors.delete(project.id);
    try {
      const problem = claudeProblem(true);
      if (problem) throw new InterviewError(problem);
      return await this.tries(project, emit, signal, opts);
    } catch (e) {
      const failed = e instanceof InterviewError ? e : new InterviewError(UNEXPECTED);
      if (!(e instanceof InterviewError)) this.log.warn(`the read for ${project.slug} failed: ${(e as Error).message}`);
      this.projects.interviewErrors.set(project.id, failed.message);
      throw failed;
    }
  }

  /** A read's two tries, and what follows when neither delivered (see `read`). */
  private async tries(project: ProjectRow, emit: Emit, signal: AbortSignal | undefined, opts: { onSaved?: (ended: Ended) => void }): Promise<MessageRow> {
    const kind = this.kindOf(project);
    let carry: BriefPatch[] = [];   // what the tries wrote that is not saved yet
    let failure: string | null = null, unready = false, said = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) {
        // the questions the first try showed are taken back; its read-back stays, so the second says none of its own
        emit({ type: 'retract' });
        emit({ type: 'interview.thinking', text: 'Trying again' });
      }
      const got = await this.once(project, emit, signal, attempt, carry, !said, opts.onSaved);
      if (got.message) return got.message;
      if (got.aborted) throw new InterviewError('Stopped.');
      carry = [...carry, ...got.patches];
      said ||= got.said;
      unready = got.ended?.kind === 'done';   // it finished, on a brief that can't be approved as it stands
      if (got.failure) failure = got.failure;
    }
    // twice with neither: a brief that can be approved with what was written is done by itself; any other stalls, saved as it was written
    const cur = await this.projects.latestBrief(project.id);
    const brief = cur ? kind.carry(kind.data(cur), carry) : null;
    if (brief && kind.ready(brief)) return this.deliver(project, carry, { kind: 'done', summary: kind.summary(brief).trim().slice(0, FORM_LIMITS.summaryChars), decided: kind.decided(brief), ready: true }, emit, opts.onSaved);
    if (carry.length) await saveTurn(() => kind.write(project, carry), (why) => this.log.warn(`could not save what the read of ${project.slug} wrote: ${why}`));
    throw new InterviewError(unready && brief ? kind.notReady(brief) : failure ?? UNFINISHED);
  }

  /**
   * One try of a read: the interviewer on the brief as it is saved with `carry` on it (what an earlier try wrote), and the conversation
   * (`readOf`). `say`: whether its read-back is relayed. Returns the delivered message (null when it delivered nothing) with what the run did.
   */
  private async once(project: ProjectRow, emit: Emit, signal: AbortSignal | undefined, attempt: number, carry: BriefPatch[], say: boolean, onSaved?: (ended: Ended) => void) {
    const kind = this.kindOf(project);
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = kind.carry(kind.data(cur), carry);
    // what the first try wrote no longer applies to the brief (it changed under the read): it could not be saved either
    if (!brief) throw new InterviewError(BRIEF_UNSAVED, 'unsaved');
    const read = readOf(rows, project.oneLiner ?? '');
    const label = `${read.mode === 'answers' ? `Interview · reading the answers${(read.round ?? 1) > 1 ? ' · follow-up' : ''}` : read.legacy.length ? 'Interview · wrapping up' : 'Interview · reading the description'}${attempt ? ' · retry' : ''}`;
    const kept = { message: null as MessageRow | null };
    const hooks: Hooks<Ended> = { ask: async (ended, patches) => { kept.message = await this.deliver(project, [...carry, ...patches], ended, emit, onSaved); } };
    // `retry`: the second try reads the brief with what the first wrote on it, and is told so, so it writes only what is missing and appends nothing twice
    const input = { mode: read.mode, brief, version: cur.version, description: read.description, legacy: read.legacy, round: read.round, batch: read.batch, earlier: read.earlier, retry: attempt > 0, ...(await kind.extra(project)) };
    const got = await this.run(project, input, [], label, SLOW_READ, emit, signal, hooks, { say, limitMs: this.readLimitMs });
    if (!kept.message && !got.aborted && !got.ended) this.log.warn(`interviewer for ${project.slug} ended with neither its round nor its end${got.stderr.length ? `: ${got.stderr.slice(-3).join(' | ')}` : ''}`);
    return { message: kept.message, ...got };
  }

  /**
   * Delivers what a read came for. The brief first: what the read wrote (`patches`), saved in one write, the one time it is saved; a brief
   * that will not take it fails the read as unsaved, before any form is kept. Then `onSaved`. Then the form is kept as Studio's message, and
   * its event sent, with the message's id: `questions` (the round, Studio's read-back and its questions, each with Studio's pick) or
   * `interview.done` (Studio's summary, what it decided, and whether the brief can be approved). The caps are kept here, where the form is
   * written: a round is the next after those asked (`batch`: 1, then 2 for the follow-up), at most `MAX_ROUNDS` (one past them is never
   * shown: the read ends on the brief as it is), at most four questions, the read-back's length.
   */
  private async deliver(project: ProjectRow, patches: BriefPatch[], ended: Ended, emit: Emit, onSaved?: (ended: Ended) => void): Promise<MessageRow> {
    const kind = this.kindOf(project);
    const saved = patches.length ? await saveTurn(() => kind.write(project, patches), (why) => this.log.warn(`could not save what the read of ${project.slug} wrote: ${why}`)) : null;
    onSaved?.(ended);
    const asked = ended.kind === 'questions' ? await this.rounds(project) : 0;
    if (ended.kind === 'questions' && asked >= MAX_ROUNDS) {
      this.log.warn(`interviewer for ${project.slug} asked a round past the last (${MAX_ROUNDS}): the interview ends on the brief as it is`);
      const row = saved ?? (await this.projects.latestBrief(project.id));
      const brief = row ? kind.data(row) : null;
      ended = { kind: 'done', summary: brief ? kind.summary(brief).trim().slice(0, FORM_LIMITS.summaryChars) : '', decided: brief ? kind.decided(brief) : [], ready: !!brief && kind.ready(brief) };
    }
    if (ended.kind === 'questions') {
      const recap = ended.recap.trim().slice(0, FORM_LIMITS.recapChars);
      const questions = ended.questions.slice(0, MAX_QUESTIONS);
      const batch = asked + 1;
      const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text: roundText(recap, questions), form: { kind: 'questions', batch, recap, questions } });
      emit({ type: 'questions', id: msg.id, batch, recap, questions });
      return msg;
    }
    const { summary, decided, ready } = ended;
    const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text: doneText(ended), form: { kind: 'done', summary, decided, ready } });
    emit({ type: 'interview.done', id: msg.id, summary, decided, ready });
    return msg;
  }

  /** How many rounds the project's interview has asked (Studio's messages whose form is a round that reads): the next is one more. */
  private async rounds(project: ProjectRow) {
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id, role: 'STUDIO' }, select: { role: true, form: true } });
    return rows.filter((m) => m.role === 'STUDIO' && formOf(m)?.kind === 'questions').length;
  }

  /**
   * Reads a change to the brief: an edit the person wrote into it (a sentence of their own, "Take out: …"), or, with `opts.reply`, a change
   * they asked for in the chat once the interview was done. The interviewer records what the words decide and asks nothing; what it
   * records is saved the way a read's is. An edit is not part of the conversation, so no message is made; a change asked for in the chat
   * is (the controller keeps the person's words), and Studio's reply is kept after it, saying in a few plain lines what changed, before
   * `edit.done`. What goes wrong is thrown, for the stream's `error`. `target`: what the person pointed at when they wrote it: resolved
   * and given to the interviewer in its input (kept nowhere: an edit makes no job).
   */
  async edit(project: ProjectRow, text: string, emit: Emit, signal?: AbortSignal, target?: Target, opts: { reply?: boolean } = {}) {
    const problem = claudeProblem(true);
    if (problem) throw new InterviewError(problem);

    const kind = this.kindOf(project);
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = kind.data(cur);

    // a change asked for in the chat is the conversation's last message: the edit carries its words, so the transcript leaves it out
    const last = rows[rows.length - 1];
    const transcript = transcriptOf(opts.reply && last?.role === 'PERSON' && last.text === text ? rows.slice(0, -1) : rows);
    // what the person pointed at, as the brief and the plan have it now (a target that is not found, or cannot be read, is left out)
    const about = target ? await withSources(this.prisma, project, (m) => this.log.warn(m), null, (src) => resolvePiece(src, target)) : null;
    // an app's interview has no question of one a turn waiting: its round, while one waits, is on the card, and an edit does not answer it
    const input = { brief, version: cur.version, transcript, edit: text, open: null, ...(about ? { target: about } : {}) };
    const got = await this.run(project, input, ['--mode', 'edit'], opts.reply ? 'Interview · change' : 'Interview · brief edit', 'The interviewer took too long. Try the change again.', emit, signal);
    if (got.aborted) throw new InterviewError('The change was cancelled.');

    if (got.patches.length) {
      await saveTurn(() => kind.write(project, got.patches), (why) => this.log.warn(`could not save the edit's patches for ${project.slug}: ${why}`));
    } else {
      if (got.failure) throw new InterviewError(got.failure);
      if (got.stderr.length) this.log.warn(`interviewer for ${project.slug} read an edit and recorded nothing: ${got.stderr.slice(-3).join(' | ')}`);
    }
    if (opts.reply) await this.reply(project, got.patches, kind.describe);
    emit({ type: 'edit.done', applied: got.patches.length });
  }

  /**
   * Studio's reply to a change the person asked for in the chat, kept as its message: "Done." and what the change wrote, in at most three
   * plain lines (`describePatch`), or that nothing needed to change. The change is saved by now, so a reply that can't be kept is logged,
   * not a failure.
   */
  private async reply(project: ProjectRow, patches: BriefPatch[], describe: Kind['describe'] = describePatch) {
    const lines = [...new Set(patches.map((p) => ('value' in p ? describe(p.path, p.value) : null)).filter((l): l is string => !!l))].slice(0, 3);
    const text = lines.length ? ['Done.', ...lines].join('\n') : patches.length ? 'Done: the brief is updated.' : 'Nothing in the brief needed to change for that.';
    try {
      await this.projects.addMessage(project.id, { role: 'STUDIO', text });
    } catch (e) {
      this.log.warn(`the reply to a change of ${project.slug} was not kept: ${(e as Error).message}`);
    }
  }
}
