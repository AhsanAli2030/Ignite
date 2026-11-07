import { describe, expect, test } from 'bun:test';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import {
  DEPTH_QUESTIONS, SITE_DEPTH_QUESTIONS, coverage, emptyBrief, emptySiteBrief, isBlocked, lint, questionsLeft, siteCoverage, siteQuestionsLeft, readInterview, siteReady, siteStageOf, stageOf,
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

  test('a stage an answer left under 100% still counts: the app interview has no asked list, stageOf keeps its focus there', () => {
    const b = harbour((x) => { x.demo.personas = []; });   // lifecycles stand at 50%, whatever was asked about them
    expect(stageOf(b)).toMatchObject({ key: 'work', focus: 'lifecycles' });
    expect(questionsLeft(b, MANY)).toBe(3);   // work, signals, finish: all of them are what stageOf will still send the interview to
  });

  test('openQuestions add to the count, one each, and never to a brief that is ready', () => {
    const open = (n: number) => harbour((x) => { x.demo.personas = []; x.openQuestions = Array.from({ length: n }, (_, i) => ({ text: `Open ${i}?`, label: '', about: '' })); });
    expect(questionsLeft(open(0), MANY)).toBe(3);   // work, signals, finish
    expect(questionsLeft(open(1), MANY)).toBe(4);
    expect(questionsLeft(open(3), MANY)).toBe(6);
    const ready = harbour((x) => { x.openQuestions = [{ text: 'Who pays?', label: '', about: '' }]; });
    expect(questionsLeft(ready, MANY)).toBe(0);   // "Ready to plan": what is left open waits in the brief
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

  test('held facts do not add to the count: the person settles them on the Brief page, and the site interview never asks a fact twice', () => {
    const held = (n: number) => site((x) => { noPages(x); noWords(x); x.openQuestions = Array.from({ length: n }, (_, i) => ({ text: `The address ${i}?`, label: '', about: '' })); });
    expect(siteQuestionsLeft(held(0), MANY)).toBe(3);   // pages, content, voice
    expect(siteQuestionsLeft(held(1), MANY)).toBe(3);
    expect(siteQuestionsLeft(held(5), MANY)).toBe(3);
    expect(siteQuestionsLeft(held(5), 0)).toBe(siteQuestionsLeft(held(0), 0));   // early on, too
    expect(siteQuestionsLeft(site((x) => { x.openQuestions = [{ text: 'The address?', label: '', about: '' }]; }), MANY)).toBe(0);   // a ready brief is still 0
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

  describe('topics already asked (the site interview never goes back to one)', () => {
    const open = (b: SiteBrief) => { noPages(b); noWords(b); b.context.depth = 'standard'; b.contact = { ...b.contact, email: '', phone: '', forms: [] }; };

    test('an answer that leaves its topic under 100% still lowers the count', () => {
      const before = site(open);
      expect(siteCoverage(before).total).toBeLessThan(65);
      expect(siteQuestionsLeft(before, MANY, [])).toBe(4);   // pages, content, voice, contact
      // the person answers about the content and it comes to 50%: the topic is still under 100%, but it has had its question
      const after = site((x) => { open(x); x.content = { ...x.content, story: 'Founded in 1999.' }; });
      expect(siteCoverage(after).byDimension.content).toBe(50);
      expect(siteQuestionsLeft(after, MANY, [])).toBe(4);              // counted as open, as it used to
      expect(siteQuestionsLeft(after, MANY, ['content'])).toBe(3);     // asked: the interview will not ask it again
      expect(siteStageOf(after, siteCoverage(after), ['content']).focus).not.toBe('content');   // …which is what the interviewer is told
    });

    test('it follows siteStageOf on what is left: the topics it would still ask, one each', () => {
      const b = site(open);
      const asked: string[] = [];
      const left = [siteQuestionsLeft(b, MANY, asked)];
      for (const topic of ['pages', 'content', 'voice', 'contact']) {
        expect(siteStageOf(b, siteCoverage(b), asked).focus).toBe(topic);   // the next topic the interview asks
        asked.push(topic);
        left.push(siteQuestionsLeft(b, MANY, asked));
      }
      expect(left).toEqual([4, 3, 2, 1, 1]);   // one per question asked, and never below 1 until it is ready
    });

    test('a purpose that was asked leaves the organisation stage, industry or not', () => {
      const b = emptySiteBrief();
      expect(b.context.industry).toBe('');
      expect(siteQuestionsLeft(b, MANY, [])).toBe(8);
      expect(siteQuestionsLeft(b, MANY, ['purpose'])).toBe(7);   // not 8: its industry no longer holds the stage open
      expect(siteStageOf(b, siteCoverage(b), ['purpose']).key).toBe('audience');
    });

    test('nothing asked, and null or unknown dimensions (a first message with none), count as before', () => {
      const b = emptySiteBrief();
      expect(siteQuestionsLeft(b, 0, [null, undefined, 'unknown'])).toBe(siteQuestionsLeft(b, 0));
    });
  });
});

describe('siteReady', () => {
  test('the Brief page opens at 65%: the API and the mock both answer with this', () => {
    const tejo = SITES.find((s) => s.slug === 'ateliertejo')!;
    const b = structuredClone(tejo.brief);
    expect(siteReady(b)).toBe(true);
    b.pages = []; b.voice.tone = '';   // 100% less pages (16) and voice (8)
    expect(siteCoverage(b).total).toBeGreaterThanOrEqual(65);
    expect(siteCoverage(b).total).toBeLessThan(80);
    expect(siteReady(b)).toBe(true);
    b.content = { ...b.content, story: '', offerings: [], proof: [], people: [], faqs: [] };
    expect(siteCoverage(b).total).toBeLessThan(65);
    expect(siteReady(b)).toBe(false);
  });
});

describe('readInterview', () => {
  const say = (...said: string[]) => said.map((s) => (s === 'P' ? { role: 'PERSON', dimension: null } : { role: 'STUDIO', dimension: s }));

  test('the answers given are the person’s messages less the one-liner; the topics asked are the dimensions of Studio’s answered questions', () => {
    expect(readInterview(say('P', 'purpose', 'P', 'audience', 'P'))).toEqual({ answered: 2, asked: ['purpose', 'audience'] });
    expect(readInterview(say())).toEqual({ answered: 0, asked: [] });
    expect(readInterview(say('P'))).toEqual({ answered: 0, asked: [] });
  });

  test('the question still open is not among them: Studio’s last message, with nothing of the person’s after it', () => {
    expect(readInterview(say('P', 'purpose'))).toEqual({ answered: 0, asked: [] });   // the opening question
    expect(readInterview(say('P', 'purpose', 'P', 'audience'))).toEqual({ answered: 1, asked: ['purpose'] });
  });

  test('a question without a dimension counts as none, and the person speaking last closes the open one', () => {
    expect(readInterview([{ role: 'PERSON' }, { role: 'STUDIO', dimension: null }, { role: 'PERSON' }])).toEqual({ answered: 1, asked: [null] });
  });

  test('an open question counts in the website’s number: one more than once it is answered', () => {
    const north = SITES.find((s) => s.slug === 'northfieldarchitecture')!;
    const brief = structuredClone(north.brief);
    brief.context.depth = 'standard';
    const open = readInterview(say('P', 'purpose', 'P', 'audience', 'P', 'pages'));
    const done = readInterview(say('P', 'purpose', 'P', 'audience', 'P', 'pages', 'P'));
    expect(siteQuestionsLeft(brief, open.answered, open.asked)).toBe(siteQuestionsLeft(brief, done.answered, done.asked) + 1);
  });
});
