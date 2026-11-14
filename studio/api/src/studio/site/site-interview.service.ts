import { Injectable, Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InterviewError } from '../interview.service';
import { REPO, SITE_INTERVIEWER_ENTRY, claudeChildEnv, claudeProblem } from '../paths';
import { killGroup, spawnGroup } from '../proc';
import { ProjectsService } from '../projects.service';
import { SITE_DIMENSIONS, siteCoverage, siteStageOf, type BriefPatch, type InterviewEvent, type ModelSpend, type SiteDimensionKey } from '../shared';
import { UsageService } from '../usage.service';
import { SiteService } from './site.service';

const TURN_LIMIT_MS = 240_000;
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

type Asked = { question: string; dimension: SiteDimensionKey; suggestions: string[] };

/** One turn of a website's interview: the same stream as an app's, run by the site interviewer over the site Brief. */
@Injectable()
export class SiteInterviewService {
  private readonly log = new Logger('SiteInterview');

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly sites: SiteService, private readonly usage: UsageService) {}

  ready() {
    return claudeProblem() === null;
  }

  async turn(project: ProjectRow, emit: (e: InterviewEvent) => void, signal?: AbortSignal) {
    const problem = claudeProblem();
    if (problem) throw new InterviewError(problem);

    const rows = await this.prisma.message.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    const answer = [...rows].reverse().find((m) => m.role === 'PERSON')?.text ?? project.oneLiner ?? '';
    const cur = await this.projects.latestBrief(project.id);
    if (!cur) throw new InterviewError('This project has no brief');
    const brief = this.sites.briefData(cur, project.slug);

    const dir = mkdtempSync(path.join(tmpdir(), 'studio-site-turn-'));
    const input = path.join(dir, 'input.json');
    writeFileSync(input, JSON.stringify({ brief, version: cur.version, transcript: rows.slice(0, -1).map((m) => ({ role: m.role, text: m.text, dimension: m.dimension })), answer }));

    const patches: BriefPatch[] = [];
    let asked: Asked | null = null;
    let failure: string | null = null;
    const stderr: string[] = [];

    const run = spawnGroup('bun', [SITE_INTERVIEWER_ENTRY, '--input', input], {
      cwd: REPO,
      env: claudeChildEnv(),
      onLine: (line) => {
        let e: Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        // a site's style is the person's choice alone, made with its cards: the interviewer never sets it
        if (e.type === 'brief.patch' && typeof e.path === 'string' && !['cinematic', 'experience'].includes(e.path.split('.')[0])) {
          patches.push({ path: e.path, value: e.value });
          emit({ type: 'brief.patch', path: e.path, value: e.value });
        } else if (e.type === 'coverage') {
          emit(e as InterviewEvent);
        } else if (e.type === 'ask' && typeof e.question === 'string' && !asked) {
          const dimension = DIMENSION_KEYS.has(String(e.dimension)) ? (e.dimension as SiteDimensionKey) : 'purpose';
          asked = { question: e.question, dimension, suggestions: Array.isArray(e.suggestions) ? (e.suggestions as string[]).slice(0, 4) : [] };
        } else if (e.type === 'error' && typeof e.message === 'string') {
          failure = e.message;
        } else if (e.type === 'usage') {
          const n = rows.filter((m) => m.role === 'STUDIO').length;
          if (Array.isArray(e.spend)) {
            void this.usage
              .record({ projectId: project.id, stage: 'INTERVIEW', label: n ? `Interview · answer ${n}` : 'Interview · opening question', turns: Number(e.turns) || 0 }, e.spend as ModelSpend[])
              .catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
          }
        }
      },
      onErrLine: (line) => { stderr.push(line); if (stderr.length > 30) stderr.shift(); },
    });

    const stop = () => void killGroup(run.child.pid, 1000);
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { failure ??= 'The interviewer took too long. Send your answer again.'; stop(); }, TURN_LIMIT_MS);
    try {
      await run.done;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      rmSync(dir, { recursive: true, force: true });
    }
    if (signal?.aborted) throw new InterviewError('The answer was cancelled.');

    let latest = brief;
    if (patches.length) {
      try {
        latest = this.sites.briefData(await this.sites.writeBrief(project, { patches }), project.slug);
      } catch (e) {
        this.log.warn(`could not save the interview's patches for ${project.slug}: ${(e as Error).message}`);
      }
    }

    const got = asked as Asked | null;
    if (!got) {
      if (failure) throw new InterviewError(failure);
      if (stderr.length) this.log.warn(`site interviewer for ${project.slug} ended without a question: ${stderr.slice(-3).join(' | ')}`);
    }
    const dimension = got?.dimension ?? siteStageOf(latest).focus ?? siteCoverage(latest).weakest ?? 'purpose';
    const text = got?.question ?? FALLBACK[dimension];
    for (const chunk of text.match(/\S+\s*/g) ?? [text]) {
      emit({ type: 'question.delta', text: chunk });
      await new Promise((r) => setTimeout(r, 18));
    }
    const suggestions = got?.suggestions ?? [];
    const msg = await this.projects.addMessage(project.id, { role: 'STUDIO', text, dimension, suggestions });
    // the same event as an app's, naming a site dimension (the page only reads the words)
    emit({ type: 'question.done', id: msg.id, dimension, suggestions } as unknown as InterviewEvent);
    return msg;
  }
}
