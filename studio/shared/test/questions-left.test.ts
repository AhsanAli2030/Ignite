import { describe, expect, test } from 'bun:test';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import {
  DEPTH_QUESTIONS, SITE_DEPTH_QUESTIONS, coverage, emptyBrief, emptySiteBrief, isBlocked, lint, questionsLeft, siteCoverage, siteQuestionsLeft, stageOf,
  type Brief, type SiteBrief,
} from '../src';

/**
 * The fixtures' Harbour brief reads 91% with nothing blocking: ready. Its open dimensions are the lifecycles (50%) and the screens
 * (75%), so taking something away shows what the estimate counts: `work` (lifecycles), `signals` (screens) and whatever was removed.
 */
const harbour = (change: (b: Brief) => void = () => {}): Brief => { const b = structuredClone(BRIEFS.harbour); change(b); return b; };
const MANY = 50;   // answered so many that only what is open counts

describe('questionsLeft', () => {
  test('0 when the brief is ready, however few questions have been answered', () => {
    const b = harbour();
    expect(coverage(b).total).toBeGreaterThanOrEqual(85);
    expect(isBlocked(lint(b))).toBe(false);
    expect(questionsLeft(b, 0)).toBe(0);
    expect(questionsLeft(b, MANY)).toBe(0);
  });

  test('covered enough but blocked: not ready, so there is still something to ask (never 0)', () => {
    const b = harbour((x) => { x.roles.push({ ...x.roles[0] }); });   // a role key used twice blocks planning
    expect(coverage(b).total).toBeGreaterThanOrEqual(85);
    expect(isBlocked(lint(b))).toBe(true);
    expect(questionsLeft(b, MANY)).toBe(2);   // the lifecycles and the screens
  });

  test('never below the open stages, however many were answered', () => {
    expect(questionsLeft(emptyBrief(), MANY)).toBe(7);   // business, people, work (records and lifecycles: 2), rules, signals, finish
    expect(questionsLeft(harbour((x) => { x.demo.personas = []; }), MANY)).toBe(3);   // work, signals, finish
    expect(questionsLeft(harbour((x) => { x.demo.personas = []; x.rules = []; }), MANY)).toBe(4);   // and the rules
  });

  test('the work stage is a question for the records and one for the lifecycles', () => {
    const b = harbour((x) => { x.records = []; x.lifecycles = []; });   // coverage 66%: both of work, and the screens
    expect(stageOf(b).key).toBe('work');
    expect(questionsLeft(b, MANY)).toBe(3);   // records, lifecycles, signals
  });

  test('an industry still missing keeps the business stage open', () => {
    const b = harbour((x) => { x.demo.personas = []; x.context.industry = ''; });
    expect(stageOf(b).key).toBe('business');
    expect(questionsLeft(b, MANY)).toBe(4);   // business, work, signals, finish
  });

  test('early on it is the depth’s least number less those answered, one per answer', () => {
    expect(questionsLeft(emptyBrief(), 0)).toBe(DEPTH_QUESTIONS.standard[0]);
    expect(questionsLeft(emptyBrief(), 1)).toBe(DEPTH_QUESTIONS.standard[0] - 1);
    const thorough = emptyBrief();
    thorough.context.depth = 'thorough';
    expect(questionsLeft(thorough, 0)).toBe(DEPTH_QUESTIONS.thorough[0]);
    expect(questionsLeft(thorough, 4)).toBe(DEPTH_QUESTIONS.thorough[0] - 4);
    const quick = emptyBrief();
    quick.context.depth = 'quick';
    expect(questionsLeft(quick, 0)).toBe(7);   // what is open outweighs a quick interview's least
  });

  test('an answer never raises it', () => {
    const b = emptyBrief();
    let last = questionsLeft(b, 0);
    for (let n = 1; n <= 14; n++) {
      const now = questionsLeft(b, n);
      expect(now).toBeLessThanOrEqual(last);
      last = now;
    }
    expect(last).toBe(7);
  });

  test('a count that is not a count is none', () => {
    const b = emptyBrief();
    expect(questionsLeft(b, -3)).toBe(questionsLeft(b, 0));
    expect(questionsLeft(b, Number.NaN)).toBe(questionsLeft(b, 0));
    expect(questionsLeft(b, 2.9)).toBe(questionsLeft(b, 2));
  });
});

describe('siteQuestionsLeft', () => {
  const tejo = SITES.find((s) => s.slug === 'ateliertejo')!;
  const site = (change: (b: SiteBrief) => void = () => {}): SiteBrief => { const b = structuredClone(tejo.brief); change(b); return b; };
  const noPages = (b: SiteBrief) => { b.pages = []; };
  const noWords = (b: SiteBrief) => { b.voice.tone = ''; b.content = { ...b.content, story: '', offerings: [], proof: [], people: [], faqs: [] }; };

  test('0 when the brief is ready (the Brief page opens at 65%, with a page still missing)', () => {
    expect(siteQuestionsLeft(site(), 0)).toBe(0);
    const b = site(noPages);
    expect(siteCoverage(b).total).toBeGreaterThanOrEqual(65);
    expect(siteQuestionsLeft(b, 0)).toBe(0);
  });

  test('below the bar it is what is open, one question per topic', () => {
    const b = site((x) => { noPages(x); noWords(x); });
    expect(siteCoverage(b).total).toBeLessThan(65);
    expect(siteQuestionsLeft(b, MANY)).toBe(3);   // pages, content, voice
    const c = site((x) => { noPages(x); noWords(x); x.contact = { ...x.contact, email: '', phone: '', forms: [] }; });
    expect(siteQuestionsLeft(c, MANY)).toBe(4);   // and contact
  });

  test('early on it is the depth’s least number less those answered, and never below what is open', () => {
    expect(siteQuestionsLeft(emptySiteBrief(), 0)).toBe(8);   // all eight topics are open: more than a standard interview’s least (6)
    const noNeed = site((x) => { noPages(x); noWords(x); x.context.depth = 'standard'; });
    expect(siteQuestionsLeft(noNeed, 0)).toBe(SITE_DEPTH_QUESTIONS.standard[0]);   // 3 open, 6 least
    expect(siteQuestionsLeft(noNeed, 2)).toBe(SITE_DEPTH_QUESTIONS.standard[0] - 2);
    expect(siteQuestionsLeft(noNeed, MANY)).toBe(3);
    const thorough = structuredClone(noNeed);
    thorough.context.depth = 'thorough';
    expect(siteQuestionsLeft(thorough, 0)).toBe(SITE_DEPTH_QUESTIONS.thorough[0]);
  });

  test('an answer never raises it', () => {
    const b = emptySiteBrief();
    let last = siteQuestionsLeft(b, 0);
    for (let n = 1; n <= 10; n++) { const now = siteQuestionsLeft(b, n); expect(now).toBeLessThanOrEqual(last); last = now; }
    expect(last).toBe(8);
  });
});
