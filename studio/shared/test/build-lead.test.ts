import { describe, expect, test } from 'bun:test';
import { emptyBrief, buildLead, readLead, type Brief, type ScreensPlan } from '../src';

/** The page a build writes first: the screens agent's lead when it holds, else where the first staff role lands, with no reason made up. */
const role = (key: string, staff: boolean) => ({ key, label: key, description: '', staff });
const brief = (...roles: [string, boolean][]): Brief => ({ ...emptyBrief(), roles: roles.map(([k, s]) => role(k, s)) });
const page = (id: string) => ({ id, surface: 'app', path: `/${id}`, title: id, kind: 'list' as const, about: `The ${id} page` });
const plan = (ids: string[], landing: Record<string, string> = {}, lead?: ScreensPlan['lead']): ScreensPlan => ({
  pages: ids.map(page), surfaces: {}, navbar: {}, menus: {}, auth: { signInPage: 'sign-in', landing }, ...(lead ? { lead } : {}),
});
const BECAUSE = 'because the front desk opens it all day';

describe('buildLead', () => {
  test('a valid lead is the plan’s own: its page and its reason', () => {
    const p = plan(['sign-in', 'today', 'patients'], { FRONT_DESK: 'patients' }, { page: 'today', because: BECAUSE });
    expect(buildLead(brief(['frontDesk', true]), p)).toEqual({ page: 'today', because: BECAUSE });
  });

  test('a lead whose page is not in the plan falls back to the landing rule, with no reason', () => {
    const p = plan(['sign-in', 'today', 'patients'], { FRONT_DESK: 'patients' }, { page: 'gone', because: BECAUSE });
    expect(buildLead(brief(['frontDesk', true]), p)).toEqual({ page: 'patients', because: null });
  });

  test('a reason that does not start with “because” drops the lead: the landing page, no reason', () => {
    const p = plan(['sign-in', 'today'], { FRONT_DESK: 'today' }, { page: 'sign-in', because: 'the front desk opens it all day' });
    expect(buildLead(brief(['frontDesk', true]), p)).toEqual({ page: 'today', because: null });
  });

  test('a reason of more than 140 characters drops the lead', () => {
    const p = plan(['sign-in', 'today'], {}, { page: 'today', because: `because ${'the front desk '.repeat(10)}` });
    expect(buildLead(brief(['frontDesk', true]), p)).toEqual({ page: 'sign-in', because: null });
  });

  test('staff: the first staff role in the brief’s order that lands on a page of the plan', () => {
    const p = plan(['home', 'today', 'my-day'], { CUSTOMER: 'home', PHYSIO: 'my-day', FRONT_DESK: 'today' });
    expect(buildLead(brief(['customer', false], ['frontDesk', true], ['physio', true]), p)).toEqual({ page: 'today', because: null });
    // a staff role whose landing is not a page of the plan is passed over
    expect(buildLead(brief(['frontDesk', true], ['physio', true]), plan(['home', 'my-day'], { FRONT_DESK: 'nowhere', PHYSIO: 'my-day' }))).toEqual({ page: 'my-day', because: null });
  });

  test('a public-only app (no staff role): the first role’s landing', () => {
    const p = plan(['browse', 'cart'], { VISITOR: 'cart' });
    expect(buildLead(brief(['visitor', false]), p)).toEqual({ page: 'cart', because: null });
  });

  test('a plan with no landing: its first page; a plan with no pages: none', () => {
    expect(buildLead(brief(['frontDesk', true]), plan(['sign-in', 'today']))).toEqual({ page: 'sign-in', because: null });
    expect(buildLead(brief(), plan(['sign-in', 'today']))).toEqual({ page: 'sign-in', because: null });
    expect(buildLead(brief(['frontDesk', true]), plan([]))).toBeNull();
  });
});

describe('readLead', () => {
  const p = plan(['today']);
  test('keeps a lead that holds, its reason with the whitespace folded', () => {
    expect(readLead(p, { page: 'today', because: ` because  the front desk\nopens it ` })).toEqual({ page: 'today', because: 'because the front desk opens it' });
  });
  test('a leading “Because” is kept, written as the clause it follows (“starting with Today, because …”)', () => {
    expect(readLead(p, { page: 'today', because: 'Because the front desk opens it all day' })).toEqual({ page: 'today', because: BECAUSE });
    expect(readLead(p, { page: 'today', because: 'BECAUSE the front desk opens it all day' })).toEqual({ page: 'today', because: BECAUSE });
    // so the plan's lead, read the one way, is what the thread says
    const capital = plan(['sign-in', 'today'], {}, { page: 'today', because: 'Because the front desk opens it all day' });
    expect(buildLead(brief(['frontDesk', true]), capital)).toEqual({ page: 'today', because: BECAUSE });
  });
  test('drops anything that is not a lead', () => {
    for (const raw of [undefined, null, 'today', {}, { page: 'today' }, { because: BECAUSE }, { page: 7, because: BECAUSE }, { page: 'today', because: 7 }, { page: 'today', because: 'becauses' }]) {
      expect(readLead(p, raw)).toBeUndefined();
    }
  });
});
