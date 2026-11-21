import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Message as MessageRow, Project as ProjectRow } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { INTERVIEWER_ENTRY, REPO, SITE_INTERVIEWER_ENTRY, claudeChildEnv, claudeProblem } from './paths';
import { killGroup, spawnGroup } from './proc';
import { ProjectsService } from './projects.service';
import { SiteService } from './site/site.service';
import {
  APPROVE_AT, MAX_ROUNDS, SITE_MAX_ROUNDS, SITE_REVIEW_AT, answerUtterances, coverage, formOf, hearKit, interviewQuestionSchema, isBlocked, kitFit, kitWhy, lint,
  normaliseExperience, partsLabel, sameStyles, settleKit, siteCoverage,
  type Brief, type BriefPatch, type KitUtterance, type SiteBrief, type InterviewEvent, type InterviewQuestion, type ModelSpend,
} from './shared';
import { UsageService } from './usage.service';

/** Reading a long description and writing the whole brief takes longer than recording one answer used to. */
const RUN_LIMIT_MS = 300_000;

/** A failure the person can act on, phrased for the interview page. */
export class InterviewError extends Error {}

type Emit = (e: InterviewEvent) => void;
/** What runs of one interview step saw: whether the interviewer chose the site's kit itself. */
type RunState = { kitChosen: boolean };

/**
 * An interviewer's change to a website's brief, as it may be saved: never the person's uploads or the old style flag,
 * and of the kit record only its reason (what the person's words asked for is code's to hear). Null to drop it.
 */
function sitePatch(p: BriefPatch): BriefPatch | null {
  const top = p.path.split('.')[0];
  if (top === 'cinematic' || top === 'assets') return null;
  if (p.path === 'kit') {
    const why = (p.value as { why?: unknown } | null)?.why;
    return typeof why === 'string' ? { path: 'kit.why', value: why } : null;
  }
  if (top === 'kit' && p.path !== 'kit.why') return null;
  return p;
}
type Ended = { kind: 'questions'; recap: string; questions: InterviewQuestion[] } | { kind: 'finish'; summary: string; decided: string[] };
/** The events that end what a run shows: the round's form, the end of the interview, or a failure. */
const FINAL = new Set(['questions', 'interview.done', 'error']);

/**
 * The App Interviewer (studio/builder/src/interviewer.ts): Studio reads the person's description once, writes the
 * Brief, and either finishes or shows one form of questions; the answers come back as one message and a second run
 * records them and finishes. Each run is fresh — the Brief, the description, any earlier one-at-a-time transcript and
 * the forms with their answers. It runs on the Claude subscription logged in on this machine unless
 * STUDIO_CLAUDE_AUTH=api-key.
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('Interview');
  /**
   * Each project's live interview: what the current run has shown so far (replayed to a page that opens or reloads
   * mid-run) and its listeners. Cleared when the next run starts.
   */
  private readonly channels = new Map<string, { events: InterviewEvent[]; bus: EventEmitter }>();

  private channel(slug: string) {
    let c = this.channels.get(slug);
    if (!c) {
      c = { events: [], bus: new EventEmitter() };
      c.bus.setMaxListeners(50);
      this.channels.set(slug, c);
    }
    return c;
  }

  private publish(slug: string, e: InterviewEvent) {
    const c = this.channel(slug);
    c.events.push(e);
    c.bus.emit('event', e);
  }

  /**
   * Follows a project's interview: what the current (or last) run has shown, then what comes. `onEvent` is called
   * for each; the returned function stops listening. `ended` is true when the run's form or end is already in.
   */
  follow(slug: string, onEvent: (e: InterviewEvent) => void): { stop: () => void; ended: boolean } {
    const c = this.channel(slug);
    const replay = [...c.events];
    c.bus.on('event', onEvent);
    for (const e of replay) onEvent(e);
    return { stop: () => c.bus.off('event', onEvent), ended: replay.some((e) => FINAL.has(e.type)) };
  }

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly sites: SiteService, private readonly usage: UsageService) {}

  ready() {
    return claudeProblem() === null;
  }

  /**
   * Runs whatever the interview is waiting on: reading the description (or wrapping up an older interview), or
   * recording the latest answers. Retries once when the run ends without a form or a finish; a brief that is already
   * buildable then finishes on its own. Throws InterviewError when it can't get anywhere.
   */
  async run(project: ProjectRow, listener: Emit = () => undefined, signal?: AbortSignal) {
    // every run is followed live on its project's channel, whoever started it
    this.channels.set(project.slug, { events: [], bus: this.channels.get(project.slug)?.bus ?? new EventEmitter() });
    const emit: Emit = (e) => { this.publish(project.slug, e); listener(e); };
    const problem = claudeProblem();
    if (problem) {
      emit({ type: 'error', message: problem });
      throw new InterviewError(problem);
    }
    this.projects.interviewErrors.delete(project.slug);
    await this.projects.briefSettled(project.id);
    try {
      const state: RunState = { kitChosen: false };
      for (let attempt = 0; attempt < 2; attempt++) {
        const ended = await this.once(project, emit, signal, attempt, state);
        if (ended) return await this.deliver(project, ended, emit, state);
        if (signal?.aborted) throw new InterviewError('Stopped.');
      }
      // twice without a form or a finish: a brief that is already buildable is done, anything else is stuck
      const cur = await this.projects.latestBrief(project.id);
      if (project.kind === 'SITE') {
        const site = cur ? this.sites.briefData(cur, project.slug) : null;
        if (site && siteCoverage(site).total >= SITE_REVIEW_AT) {
          return await this.deliver(project, { kind: 'finish', summary: site.site.oneLiner, decided: [] }, emit, state);
        }
      } else {
        const brief = cur ? this.projects.briefData(cur) : null;
        if (brief && coverage(brief).total >= APPROVE_AT && !isBlocked(lint(brief))) {
          return await this.deliver(project, { kind: 'finish', summary: brief.app.oneLiner, decided: [] }, emit, state);
        }
      }
      throw new InterviewError('Studio couldn’t finish writing the brief. Try again.');
    } catch (e) {
      const message = e instanceof InterviewError ? e.message : 'Studio stopped unexpectedly while writing the brief. Try again.';
      if (!(e instanceof InterviewError)) this.log.warn(`interview for ${project.slug} failed: ${(e as Error).message}`);
      this.projects.interviewErrors.set(project.slug, message);
      emit({ type: 'error', message });
      throw e instanceof InterviewError ? e : new InterviewError(message);
    }
  }

  /** The runner's input: the description, an older transcript when there is one, and every form with its answers. */
  private inputOf(rows: MessageRow[], project: ProjectRow) {
    const opening = rows.find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    const firstPerson = rows.findIndex((m) => m.role === 'PERSON');
    const legacyRows = rows.filter((m, i) => i !== firstPerson && !m.form && (m.role === 'STUDIO' || m.role === 'PERSON'));
    const legacy = legacyRows.some((m) => m.role === 'STUDIO') ? legacyRows.map((m) => ({ role: m.role, text: m.text, dimension: m.dimension })) : [];
    const batches: { batch: number; questions: InterviewQuestion[]; answers: unknown[]; note: string }[] = [];
    for (const m of rows) {
      const f = formOf(m);
      if (f?.kind === 'questions') batches.push({ batch: f.batch, questions: f.questions, answers: [], note: '' });
      if (f?.kind === 'answers') {
        const b = batches.find((x) => x.batch === f.batch);
        if (b) Object.assign(b, { answers: f.answers, note: f.note });
      }
    }
    const lastForm = rows.length ? formOf(rows[rows.length - 1]) : null;
    return { mode: lastForm?.kind === 'answers' ? ('answers' as const) : ('open' as const), opening, legacy, batches };
  }

  /** One run of the interviewer; its brief updates are saved before it returns. Null when it ended without a form or a finish. */
  private async once(project: ProjectRow, emit: Emit, signal: AbortSignal | undefined, attempt: number, state: RunState): Promise<Ended | null> {
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief: Brief | SiteBrief = project.kind === 'SITE' ? this.sites.briefData(cur, project.slug) : this.projects.briefData(cur);
    const input = this.inputOf(rows, project);

    const dir = mkdtempSync(path.join(tmpdir(), 'studio-interview-'));
    const file = path.join(dir, 'input.json');
    // a website's email question is prefilled with the account's own address
    const accountEmail = project.kind === 'SITE' ? await this.sites.ownerEmail(project) : undefined;
    writeFileSync(file, JSON.stringify({ ...input, brief, version: cur.version, ...(accountEmail ? { accountEmail } : {}) }));

    const patches: BriefPatch[] = [];
    let ended: Ended | null = null;
    let failure: string | null = null;
    const stderr: string[] = [];

    const run = spawnGroup('bun', [project.kind === 'SITE' ? SITE_INTERVIEWER_ENTRY : INTERVIEWER_ENTRY, '--input', file], {
      cwd: REPO,
      env: claudeChildEnv(),
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        if (e.type === 'brief.patch' && typeof e.path === 'string') {
          const p = project.kind === 'SITE' ? sitePatch({ path: e.path, value: e.value }) : { path: e.path, value: e.value };
          if (!p) return;
          if (project.kind === 'SITE' && p.path.split('.')[0] === 'experience') state.kitChosen = true;
          patches.push(p);
          emit({ type: 'brief.patch', path: p.path, value: p.value });
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'say' && typeof e.text === 'string') {
          emit({ type: 'say', text: e.text });
        } else if (e.type === 'noted' && typeof e.text === 'string') {
          emit({ type: 'noted', text: e.text });
        } else if (e.type === 'question' && !ended) {
          const q = interviewQuestionSchema.safeParse(e.question);
          if (q.success) emit({ type: 'question', round: Number(e.round) || 1, index: Number(e.index) || 0, question: q.data });
        } else if (e.type === 'retract') {
          emit({ type: 'retract' });
        } else if (e.type === 'questions' && !ended) {
          const qs = interviewQuestionSchema.array().safeParse(e.questions);
          if (qs.success && qs.data.length) ended = { kind: 'questions', recap: String(e.recap ?? e.intro ?? ''), questions: qs.data };
          else this.log.warn(`interviewer for ${project.slug} sent a form that doesn't parse`);
        } else if (e.type === 'finish' && !ended) {
          ended = { kind: 'finish', summary: String(e.summary ?? ''), decided: Array.isArray(e.decided) ? (e.decided as unknown[]).map(String).slice(0, 6) : [] };
        } else if (e.type === 'error' && typeof e.message === 'string') {
          failure = e.message;
        } else if (e.type === 'usage' && Array.isArray(e.spend)) {
          // the runner reports its spend as it goes; the call's own spend comes once, at its end
          this.log.log(`interview run for ${project.slug} (${input.mode}): ${e.turns} model turns, ≈ $${Number(e.costUsd).toFixed(2)} API-equivalent`);
          const label = input.mode === 'answers' ? `Interview · answers (round ${input.batches.length})` : input.legacy.length ? 'Interview · wrapping up' : 'Interview · reading the description';
          {
            void this.usage
              .record({ projectId: project.id, stage: 'INTERVIEW', label: attempt ? `${label} · retry` : label, turns: Number(e.turns) || 0 }, e.spend as ModelSpend[])
              .catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
          }
        }
      },
      onErrLine: (line) => { stderr.push(line); if (stderr.length > 30) stderr.shift(); },
    });

    const stop = () => void killGroup(run.child.pid, 1000);
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { failure ??= 'Studio took too long writing the brief. Try again.'; stop(); }, RUN_LIMIT_MS);
    try {
      await run.done.catch(() => undefined);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      rmSync(dir, { recursive: true, force: true });
    }

    // the brief first, so the form (or the end) is never shown ahead of what it was written against
    if (patches.length) {
      try {
        if (project.kind === 'SITE') await this.sites.writeBrief(project, { patches });
        else await this.projects.writeBrief(project, { patches }, true);
      } catch (e) {
        this.log.warn(`could not save the interview's brief updates for ${project.slug}: ${(e as Error).message}`);
      }
    }
    if (signal?.aborted) throw new InterviewError('Stopped.');
    const got = ended as Ended | null;
    if (!got) {
      if (failure && /signed in|login|took too long/i.test(failure)) throw new InterviewError(failure);
      this.log.warn(`interviewer for ${project.slug} ended without a form or a finish${stderr.length ? `: ${stderr.slice(-3).join(' | ')}` : ''}`);
    }
    return got;
  }

  /** The form, or the end of the interview, saved as Studio's message and streamed. A website's kit is settled first. */
  private async deliver(project: ProjectRow, ended: Ended, emit: Emit, state: RunState) {
    if (project.kind === 'SITE') {
      try {
        await this.settleKit(project, state.kitChosen, emit);
      } catch (e) {
        this.log.warn(`could not settle the kit for ${project.slug}: ${(e as Error).message}`);
      }
    }
    if (ended.kind === 'questions') {
      const asked = await this.prisma.message.findMany({ where: { projectId: project.id, role: 'STUDIO' }, select: { form: true } });
      const batch = asked.filter((m) => formOf({ role: 'STUDIO', form: m.form })?.kind === 'questions').length + 1;
      if (batch <= (project.kind === 'SITE' ? SITE_MAX_ROUNDS : MAX_ROUNDS)) {
        const recap = ended.recap.trim();
        const intro = ended.questions.length === 1 ? 'One thing only you can decide.' : 'A few things only you can decide.';
        const msg = await this.projects.addMessage(project.id, {
          role: 'STUDIO', text: recap || intro, dimension: ended.questions[0].dimension,
          form: { kind: 'questions', batch, intro, recap, questions: ended.questions },
        });
        emit({ type: 'questions', id: msg.id, batch, intro, recap, questions: ended.questions });
        return msg;
      }
      // past the safety net no round is shown: the interview ends on what it has
      ended = { kind: 'finish', summary: (await this.summaryOf(project)) ?? '', decided: [] };
    }
    const msg = await this.projects.addMessage(project.id, {
      role: 'STUDIO', text: ended.summary || 'The brief is written.',
      form: { kind: 'done', summary: ended.summary, decided: ended.decided },
    });
    emit({ type: 'interview.done', id: msg.id, summary: ended.summary, decided: ended.decided });
    return msg;
  }

  /**
   * A website's kit (film, depth, live 3D), settled each time its interview shows a form or ends: the person's words not
   * heard yet (each interview message once, in order), Studio's choice (the interviewer's, or the usual parts for this
   * kind of organisation when nothing was chosen yet), and the rule that the person's words win.
   */
  private async settleKit(project: ProjectRow, chosen: boolean, emit: Emit) {
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) return;
    const brief = this.sites.briefData(cur, project.slug);
    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const done = new Set(brief.kit.heard);
    const asked = new Map<string, InterviewQuestion[]>();
    const fresh: { id: string; said: KitUtterance[] }[] = [];
    for (const m of rows) {
      const f = formOf(m);
      if (f?.kind === 'questions') asked.set(m.id, f.questions);
      if (m.role !== 'PERSON' || done.has(m.id)) continue;
      if (f?.kind === 'answers') fresh.push({ id: m.id, said: answerUtterances(asked.get(f.questionsId) ?? [], f.answers, f.note) });
      else if (!f) fresh.push({ id: m.id, said: [{ text: m.text }] });
    }
    const heard = hearKit(brief.kit, fresh.flatMap((x) => x.said));
    const fit = kitFit(brief, rows.find((m) => m.role === 'PERSON')?.text ?? '');
    const fromFit = !brief.kit.decided && !chosen;
    const choice = fromFit ? normaliseExperience([...fit.parts, ...brief.experience]) : brief.experience;
    const parts = settleKit(choice, heard);
    // the interviewer's reason stands when its choice did; the usual parts have their own; anything else, code says why
    const why = !fromFit && brief.kit.why.trim() && sameStyles(parts, brief.experience) ? brief.kit.why.trim()
      : fromFit && sameStyles(parts, fit.parts) && !heard.said.length ? `${fit.why.charAt(0).toUpperCase()}${fit.why.slice(1)}.`
      : kitWhy(parts, heard);
    const kit = { ...heard, why, decided: true, heard: [...brief.kit.heard, ...fresh.map((x) => x.id)] };
    const moved = !sameStyles(parts, brief.experience);
    if (!moved && JSON.stringify(kit) === JSON.stringify(brief.kit)) return;
    const patches: BriefPatch[] = [...(moved ? [{ path: 'experience', value: parts }] : []), { path: 'kit', value: kit }];
    await this.sites.writeBrief(project, { patches });
    for (const p of patches) emit({ type: 'brief.patch', path: p.path, value: p.value });
    emit({ type: 'noted', text: parts.length ? `The kit: ${partsLabel(parts)}` : 'The kit: the ordinary moves only' });
  }

  private async summaryOf(project: ProjectRow) {
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) return null;
    return project.kind === 'SITE' ? this.sites.briefData(cur, project.slug).site.oneLiner : this.projects.briefData(cur).app.oneLiner;
  }
}
