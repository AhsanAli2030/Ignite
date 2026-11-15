/**
 * Keelhouse (the Team/SaaS proof app, Wave 4): `bun run app:test keelhouse --fresh`. Each case is one of the plan's
 * KH cases or the gap it proves (A1 workspaces, A11 custom roles, U2 confirmation, U3 invitations, U5 required
 * two-factor, KH3 plan seats, KH4 guests).
 *
 * Seeded: Harbor Studio (FREE: 3 seats; owner, manager, member, guest — already over, as seeded) and Tidewater
 * Digital (TEAM; its owner, and Harbor's member). Owners must use two-factor sign-in, so their sessions set it up first.
 */
import { Session } from '../../src/app/client';
import type { TestCase, TestKit } from '../../src/app/test-runner';
import { codeAt, STEP_MS } from '../../runtime/api/platform/features/account/totp';

const ADMIN = 'admin@keelhouse.dev';
const MANAGER = 'manager@harbor.dev';
const MEMBER = 'member@harbor.dev';
const GUEST = 'guest@harbor.dev';
const H_OWNER = { email: 'owner@harbor.dev', password: 'owner12345' };
const T_OWNER = { email: 'owner@tidewater.dev', password: 'owner12345' };

const device = (t: TestKit) => new Session(t.base);
const year = new Date().getUTCFullYear() + 3;
const CARD_OK = { number: '4242 4242 4242 4242', expMonth: 12, expYear: year, cvc: '123' };
const CARD_DECLINED = { number: '4000 0000 0000 0002', expMonth: 12, expYear: year, cvc: '123' };
const totp = (secret: string, ahead = 0) => codeAt(secret, Math.floor(Date.now() / STEP_MS) + ahead);

/** An owner's session: two-factor set up the first time (their role requires it), kept for the rest of the run. */
const owners = new Map<string, Session>();
async function owner(t: TestKit, who: { email: string; password: string }): Promise<Session> {
  const key = `${t.runId}:${who.email}`;
  const have = owners.get(key);
  if (have) return have;
  const s = device(t);
  const r = await s.req('POST', '/auth/login', who);
  t.assert(r.status === 200 && r.body.twoFactorSetup, `${who.email} signs in and is asked to set up two-factor (${JSON.stringify(r.body).slice(0, 160)})`);
  const blocked = await s.req('GET', '/keelhouse/tasks');
  t.eq([blocked.status, blocked.body.code], [403, 'TWO_FACTOR_SETUP'], `${who.email} reaching tasks before setting it up`);
  const setup = await s.req('POST', '/auth/two-factor/setup', {});
  t.eq((await s.req('POST', '/auth/two-factor/enable', { code: totp(setup.body.secret) })).status, 200, 'two-factor on');
  owners.set(key, s);
  return s;
}

/** The token in the newest link of this kind emailed to this address (read from the Outbox as the admin). */
async function linkIn(t: TestKit, email: string, kind: 'invite' | 'verify'): Promise<string> {
  const list = await t.get(`/outbox?to=${encodeURIComponent(email.toLowerCase())}&limit=20`, ADMIN);
  for (const m of list.data as { id: string }[]) {
    const full = await t.get(`/outbox/${m.id}`, ADMIN);
    const hit = new RegExp(`/${kind}/([A-Za-z0-9_-]{16,})`).exec(String(full.html ?? ''));
    if (hit) return hit[1];
  }
  throw new Error(`no ${kind} link was emailed to ${email}`);
}

async function workspaceId(s: Session, slug: 'harbor-studio' | 'tidewater'): Promise<string> {
  const mine = await s.get('/workspaces');
  const name = slug === 'harbor-studio' ? 'Harbor Studio' : 'Tidewater Digital';
  const w = (mine.body.data as { id: string; name: string }[]).find((x) => x.name === name);
  if (!w) throw new Error(`not a member of ${name}: ${JSON.stringify(mine.body).slice(0, 200)}`);
  return w.id;
}

/** A call in a given workspace (the header a browser's switch would set as a cookie). */
const inWs = (s: Session, ws: string, method: string, path: string, body?: unknown) => s.req(method, path, body, { 'X-Workspace': ws });

export const tests: TestCase[] = [
  {
    id: 'KH1',
    name: "A1: another workspace's rows answer 404 everywhere (read, change, delete, link to, pick), and a new row lands in the active workspace",
    async run(t) {
      const m = await t.session(MEMBER);
      const harbor = await workspaceId(m, 'harbor-studio');
      const tide = await workspaceId(m, 'tidewater');
      const hTasks = (await inWs(m, harbor, 'GET', '/keelhouse/tasks?limit=100')).body.data as { id: string; title: string; projectId: string }[];
      const tTasks = (await inWs(m, tide, 'GET', '/keelhouse/tasks?limit=100')).body.data as { id: string; title: string; projectId: string }[];
      t.assert(hTasks.length >= 4 && tTasks.length >= 1, `each workspace lists its own (${hTasks.length}, ${tTasks.length})`);
      t.assert(!hTasks.some((x) => tTasks.some((y) => y.id === x.id)), 'no row in both lists');
      const theirs = tTasks[0];
      t.eq((await inWs(m, harbor, 'GET', `/keelhouse/tasks/${theirs.id}`)).status, 404, "Tidewater's task read from Harbor");
      t.eq((await inWs(m, harbor, 'PATCH', `/keelhouse/tasks/${theirs.id}`, { title: 'x', _ifUnchangedSince: new Date().toISOString() })).status, 404, 'changed from Harbor');
      t.eq((await inWs(m, harbor, 'POST', `/keelhouse/tasks/${theirs.id}/transition/start`, {})).status, 404, 'moved from Harbor');
      const linked = await inWs(m, harbor, 'POST', '/keelhouse/tasks', { title: 'Sneaky', projectId: theirs.projectId });
      t.eq(linked.status, 404, `a Harbor task in Tidewater's project (${JSON.stringify(linked.body).slice(0, 120)})`);
      const opts = (await inWs(m, harbor, 'GET', '/keelhouse/projects/options')).body as { value: string }[];
      t.assert(!opts.some((o) => o.value === theirs.projectId), "Tidewater's projects are not offered in Harbor");
      // the same person, the same call, the other workspace: it works there
      t.eq((await inWs(m, tide, 'GET', `/keelhouse/tasks/${theirs.id}`)).status, 200, 'read from its own workspace');
      // a new row goes to the workspace the request works in, numbered there
      const proj = hTasks[0].projectId;
      const made = await inWs(m, harbor, 'POST', '/keelhouse/tasks', { title: `Harbor task ${t.uid()}`, projectId: proj });
      t.assert(made.status < 300, `created (${made.status} ${JSON.stringify(made.body).slice(0, 120)})`);
      t.eq(made.body.number, 'KH-0006', 'numbered after Harbor\'s five');
      const tProj = tTasks[0].projectId;
      const made2 = await inWs(m, tide, 'POST', '/keelhouse/tasks', { title: `Tide task ${t.uid()}`, projectId: tProj });
      t.eq(made2.body.number, 'KH-0003', 'Tidewater counts its own');
      // a workspace's own record, through the entity: only the active one
      const ws = (await inWs(m, harbor, 'GET', '/keelhouse/workspaces')).body.data as { id: string }[];
      t.eq(ws.map((w) => w.id), [harbor], 'the workspace entity lists the active one only');
    },
  },
  {
    id: 'KH4',
    name: "A3 + A4: a guest never sees internal tasks or budgets, and can't change work (lists, records, children, history)",
    async run(t) {
      const g = await t.session(GUEST);
      const list = (await g.get('/keelhouse/tasks?limit=100')).body.data as { id: string; internal: boolean; title: string }[];
      t.assert(list.length >= 3, `the shared tasks (${list.length})`);
      t.assert(list.every((x) => !x.internal), 'no internal task in the list');
      const all = (await t.call('GET', '/keelhouse/tasks?limit=100', undefined, MANAGER)).body.data as { id: string; internal: boolean }[];
      const secret = all.find((x) => x.internal)!;
      t.eq((await g.get(`/keelhouse/tasks/${secret.id}`)).status, 404, 'the internal task by id');
      t.eq((await g.get(`/keelhouse/tasks/${secret.id}/history`)).status, 404, 'its history');
      const projects = (await g.get('/keelhouse/projects')).body.data as Record<string, unknown>[];
      t.assert(projects.length > 0 && projects.every((p) => !('budgetCents' in p)), 'projects without their budgets');
      t.eq((await g.req('POST', '/keelhouse/tasks', { title: 'Guest task', projectId: projects[0].id })).status, 403, 'a guest creating a task');
      t.eq((await g.get('/keelhouse/time-entries')).status, 403, 'a guest reading time');
      t.eq((await g.get('/keelhouse/clients')).status, 403, 'a guest reading clients');
      const mgr = (await t.call('GET', '/keelhouse/projects', undefined, MANAGER)).body.data as Record<string, unknown>[];
      t.assert(mgr.some((p) => typeof p.budgetCents === 'number'), 'a manager sees budgets');
    },
  },
  {
    id: 'KH3',
    name: "KH3: a plan's seats count members and open invitations; the owner upgrades, then the invitation goes; a manager can't change the plan",
    async run(t) {
      const o = await owner(t, H_OWNER);
      const harbor = await workspaceId(o, 'harbor-studio');
      const email = `designer-${t.uid()}@example.com`;
      const full = await t.call('POST', `/workspaces/${harbor}/invites`, { email, role: 'MEMBER' }, MANAGER);
      t.eq([full.status, full.body.code], [409, 'PLAN_LIMIT'], `inviting a fifth person on Free (3 seats) (${JSON.stringify(full.body).slice(0, 160)})`);
      t.eq((await t.call('POST', `/workspaces/${harbor}/billing/subscribe`, { plan: 'TEAM', card: CARD_OK }, MANAGER)).status, 403, 'a manager cannot buy the plan (owners pay)');
      t.eq((await o.req('POST', `/workspaces/${harbor}/billing/subscribe`, { plan: 'TEAM', card: CARD_DECLINED })).status, 402, 'a declined card buys nothing');
      t.eq((await o.req('POST', `/workspaces/${harbor}/billing/subscribe`, { plan: 'TEAM', card: CARD_OK })).status, 200, 'the owner upgrades, paying by card');
      t.eq((await t.call('POST', `/workspaces/${harbor}/invites`, { email, role: 'MEMBER' }, MANAGER)).status, 200, 'now the invitation goes');
      const members = (await t.call('GET', `/workspaces/${harbor}/members`, undefined, MANAGER)).body;
      t.assert(members.invites.some((i: { email: string }) => i.email === email), 'the open invitation is listed');
      t.eq(members.seats.limit, 25, 'Team has 25 seats');
    },
  },
  {
    id: 'KH2',
    name: 'U3: a workspace invitation: a new person sets a password and is in (the link once); someone with an account accepts signed in as themselves',
    async run(t) {
      const o = await owner(t, H_OWNER);
      const harbor = await workspaceId(o, 'harbor-studio');
      // make room (the plan may still be Free in a single-case run)
      await o.req('POST', `/workspaces/${harbor}/billing/subscribe`, { plan: 'TEAM', card: CARD_OK });
      const email = `newbie-${t.uid()}@example.com`;
      t.eq((await t.call('POST', `/workspaces/${harbor}/invites`, { email, role: 'MEMBER' }, MEMBER)).status, 403, 'a member cannot invite');
      t.eq((await t.call('POST', `/workspaces/${harbor}/invites`, { email, role: 'OWNER' }, MANAGER)).status, 400, 'a manager cannot invite an owner');
      t.eq((await t.call('POST', `/workspaces/${harbor}/invites`, { email, role: 'MEMBER' }, MANAGER)).status, 200, 'invited');
      const token = await linkIn(t, email, 'invite');
      const peek = (await device(t).req('GET', `/auth/links/${token}`)).body;
      t.eq([peek.kind, peek.role, peek.workspace, peek.hasAccount], ['invite', 'MEMBER', 'Harbor Studio', false], 'the link says where and as what');
      const b = device(t);
      const acc = await b.req('POST', '/auth/invites/accept', { token, password: 'newbie-pass-1', firstName: 'Nia', lastName: 'Bell' });
      t.eq(acc.status, 200, `accepted (${JSON.stringify(acc.body).slice(0, 160)})`);
      t.assert((await b.get('/keelhouse/tasks')).body.data.length >= 4, "she reads Harbor's tasks at once");
      t.eq((await device(t).req('POST', '/auth/invites/accept', { token, password: 'again-pass-1', firstName: 'X' })).status, 404, 'the link a second time');
      // an existing account (Tidewater's owner) invited to Harbor as a guest
      const tOwner = await owner(t, T_OWNER);
      t.eq((await t.call('POST', `/workspaces/${harbor}/invites`, { email: T_OWNER.email, role: 'GUEST' }, MANAGER)).status, 200, 'an existing account invited');
      const tok2 = await linkIn(t, T_OWNER.email, 'invite');
      const out = await device(t).req('POST', '/auth/invites/accept', { token: tok2 });
      t.eq([out.status, out.body.code], [403, 'SIGN_IN_TO_ACCEPT'], 'accepting while signed out');
      t.eq((await tOwner.req('POST', '/auth/invites/accept', { token: tok2 })).status, 200, 'accepted signed in as themselves');
      const mine = (await tOwner.get('/workspaces')).body.data as { name: string; role: string }[];
      t.eq(mine.map((w) => `${w.name}:${w.role}`).sort(), ['Harbor Studio:GUEST', 'Tidewater Digital:OWNER'], 'both workspaces, a role in each');
      const asGuest = await inWs(tOwner, harbor, 'GET', '/keelhouse/tasks?limit=100');
      t.assert(asGuest.body.data.every((x: { internal: boolean }) => !x.internal), 'in Harbor they act as a guest');
    },
  },
  {
    id: 'KH-U2',
    name: 'U2 + U5: sign up with a new workspace; confirm the address first; an owner must turn on two-factor before reaching the work',
    async run(t) {
      const email = `founder-${t.uid()}@example.com`;
      const up = await device(t).req('POST', '/workspaces/sign-up', { email, password: 'founder-pass-1', firstName: 'Fay', lastName: 'Moss', workspace: 'Moss & Co' });
      t.eq([up.status, up.body.verify], [200, true], `signed up, asked to confirm (${JSON.stringify(up.body).slice(0, 160)})`);
      const early = await device(t).req('POST', '/auth/login', { email, password: 'founder-pass-1' });
      t.eq([early.status, early.body.code], [403, 'VERIFY_EMAIL'], 'signing in before confirming');
      const token = await linkIn(t, email, 'verify');
      t.eq((await device(t).req('POST', '/auth/verify', { token })).status, 200, 'confirmed');
      const s = device(t);
      const inNow = await s.req('POST', '/auth/login', { email, password: 'founder-pass-1' });
      t.eq([inNow.status, inNow.body.twoFactorSetup], [200, true], 'signed in; asked to set up two-factor (owners must)');
      t.eq((await s.get('/keelhouse/tasks')).body.code, 'TWO_FACTOR_SETUP', 'the work waits for it');
      const mine = (await s.get('/workspaces')).body.data as { name: string; role: string }[];
      t.eq(mine.map((w) => `${w.name}:${w.role}`), ['Moss & Co:OWNER'], 'their own workspace, as its owner');
      const setup = await s.req('POST', '/auth/two-factor/setup', {});
      await s.req('POST', '/auth/two-factor/enable', { code: totp(setup.body.secret) });
      const tasks = await s.get('/keelhouse/tasks');
      t.eq([tasks.status, tasks.body.data.length], [200, 0], 'an empty workspace of their own');
      t.eq((await device(t).req('POST', '/workspaces/sign-up', { email, password: 'x-pass-1234', firstName: 'X', workspace: 'Again' })).status, 409, 'the same address again');
    },
  },
  {
    id: 'KH-A11',
    name: "A11: an owner defines a role (a member who can't create tasks); a person given it is held to it at once",
    async run(t) {
      const o = await owner(t, T_OWNER);
      const tide = await workspaceId(o, 'tidewater');
      const bases = (await inWs(o, tide, 'GET', `/workspaces/${tide}/roles`)).body.bases as { value: string; abilities: { ability: string }[] }[];
      t.assert(bases.find((b) => b.value === 'MEMBER')!.abilities.some((a) => a.ability === 'Task:create'), 'a member may create tasks');
      const m0 = await t.session(MEMBER);
      t.eq((await inWs(m0, tide, 'POST', `/workspaces/${tide}/roles`, { name: 'Reviewer', base: 'MEMBER', deny: ['Task:create'] })).status, 403, 'a member defining roles');
      t.eq((await inWs(o, tide, 'POST', `/workspaces/${tide}/roles`, { name: 'Bad', base: 'MEMBER', deny: ['Client:delete'] })).status, 400, 'taking away an ability the role never had');
      const role = await inWs(o, tide, 'POST', `/workspaces/${tide}/roles`, { name: `Reviewer ${t.uid()}`, base: 'MEMBER', deny: ['Task:create'] });
      t.eq(role.status, 200, `defined (${JSON.stringify(role.body).slice(0, 120)})`);
      const m = await t.session(MEMBER);
      const memberId = ((await inWs(o, tide, 'GET', `/workspaces/${tide}/members`)).body.data as { userId: string; email: string }[]).find((x) => x.email === MEMBER)!.userId;
      t.eq((await inWs(o, tide, 'PATCH', `/workspaces/${tide}/members/${memberId}`, { customRoleId: role.body.id })).status, 200, 'given to the member');
      const tasks = (await inWs(m, tide, 'GET', '/keelhouse/tasks')).body.data as { projectId: string }[];
      t.assert(tasks.length > 0, 'they still read tasks');
      t.eq((await inWs(m, tide, 'POST', '/keelhouse/tasks', { title: 'Not allowed', projectId: tasks[0].projectId })).status, 403, "and can't create one");
      // in Harbor their role is their own
      const harbor = await workspaceId(m, 'harbor-studio');
      const hp = (await inWs(m, harbor, 'GET', '/keelhouse/projects')).body.data[0].id;
      t.assert((await inWs(m, harbor, 'POST', '/keelhouse/tasks', { title: `Fine in Harbor ${t.uid()}`, projectId: hp })).status < 300, 'in Harbor they still can');
      t.eq((await inWs(o, tide, 'PATCH', `/workspaces/${tide}/members/${memberId}`, { customRoleId: null })).status, 200, 'taken back');
    },
  },
  {
    id: 'KH10',
    name: 'P5: a deleted project goes to the trash with its tasks; hidden everywhere (lists, records, counts); restored together; emptied for good',
    async run(t) {
      const m = await t.session(MANAGER);
      const proj = await t.post('/keelhouse/projects', { name: `Trash me ${t.uid()}`, code: `TR-${t.uid()}`.slice(0, 20) }, MANAGER);
      const a = await t.post('/keelhouse/tasks', { title: 'Child one', projectId: proj.id }, MANAGER);
      const b = await t.post('/keelhouse/tasks', { title: 'Child two', projectId: proj.id }, MANAGER);
      t.eq((await t.get(`/keelhouse/projects/${proj.id}`, MANAGER)).openTasks, 2, 'two open tasks counted');
      t.eq((await m.req('DELETE', `/keelhouse/projects/${proj.id}`)).status, 403, 'a manager deleting a project (OWNER only)');
      const o = await owner(t, H_OWNER);
      t.assert((await o.req('DELETE', `/keelhouse/projects/${proj.id}`)).status < 300, 'the owner deletes it');
      t.eq((await m.req('GET', `/keelhouse/projects/${proj.id}`)).status, 404, 'the project is gone from reads');
      t.eq((await m.req('GET', `/keelhouse/tasks/${a.id}`)).status, 404, 'its task went with it');
      const list = (await m.get('/keelhouse/tasks?limit=200')).body.data as { id: string }[];
      t.assert(!list.some((x) => x.id === a.id || x.id === b.id), 'and out of the task list');
      const bin = (await o.get('/trash/projects')).body;
      t.assert(bin.data.some((x: { id: string; trashedBy: string }) => x.id === proj.id && x.trashedBy === 'Hana Reyes'), 'in the trash, with who put it there');
      t.eq(bin.keepDays, 30, 'kept 30 days');
      t.eq((await m.req('GET', '/trash/projects')).status, 403, 'a manager may not see the project trash (they cannot delete projects)');
      t.eq((await o.req('POST', `/trash/projects/${proj.id}/restore`, {})).status, 201, 'restored');
      t.eq((await m.req('GET', `/keelhouse/tasks/${b.id}`)).status, 200, 'its tasks are back');
      t.eq((await t.get(`/keelhouse/projects/${proj.id}`, MANAGER)).openTasks, 2, 'and counted again');
      // a task alone: in and out, then emptied for good
      t.assert((await m.req('DELETE', `/keelhouse/tasks/${a.id}`)).status < 300, 'a task deleted');
      t.eq((await t.get(`/keelhouse/projects/${proj.id}`, MANAGER)).openTasks, 1, 'the count drops at once');
      t.assert((await m.req('DELETE', `/trash/tasks/${a.id}`)).status < 300, 'emptied from the trash');
      t.eq((await m.req('POST', `/trash/tasks/${a.id}/restore`, {})).status, 404, 'nothing to restore');
      // another workspace's trash is not this one's
      const tide = await workspaceId(await t.session(MEMBER), 'tidewater');
      const tb = await inWs(await t.session(MEMBER), tide, 'GET', '/trash/tasks');
      t.assert(tb.status === 403 || !tb.body.data.some((x: { id: string }) => x.id === a.id || x.id === b.id), "Tidewater's trash never shows Harbor's rows");
    },
  },
  {
    id: 'KH9',
    name: 'P6 + P8: comments on a task; a mention tells only people who may read it (a guest named on an internal task is not told); replies notify their author',
    async run(t) {
      const m = await t.session(MANAGER);
      const all = (await m.get('/keelhouse/tasks?limit=200')).body.data as { id: string; internal: boolean; title: string }[];
      const secret = all.find((x) => x.internal)!;
      const shared = all.find((x) => !x.internal)!;
      const people = (await m.get(`/comments/tasks/${secret.id}/people?q=`)).body.data as { id: string; name: string }[];
      t.assert(!people.some((p) => p.name === 'Gus Patel'), 'the guest is not offered for an internal task');
      const guest = (await m.get(`/comments/tasks/${shared.id}/people?q=Gus`)).body.data[0];
      t.eq(guest?.name, 'Gus Patel', 'the guest is offered on a shared task');
      const memberId = ((await m.get(`/comments/tasks/${secret.id}/people?q=Ines`)).body.data[0] ?? (await m.get(`/comments/tasks/${secret.id}/people?q=In`)).body.data[0])?.id;
      t.assert(!!memberId, 'the member may be mentioned on the internal task');
      const before = async (email: string) => ((await t.get('/notifications?limit=50', email)).data ?? []).filter((n: { kind: string }) => n.kind === 'mentions').length;
      const g0 = await before(GUEST);
      const m0 = await before(MEMBER);
      const c = await m.req('POST', `/comments/tasks/${secret.id}`, { body: `@[Gus Patel](user:${guest.id}) and @[Ines Okafor](user:${memberId}): margins look thin` });
      t.eq(c.status, 201, `commented (${JSON.stringify(c.body).slice(0, 120)})`);
      t.eq(await before(GUEST), g0, 'the guest named on an internal task is told nothing');
      t.eq(await before(MEMBER), m0 + 1, 'the member is told once');
      t.eq((await t.call('GET', `/comments/tasks/${secret.id}`, undefined, GUEST)).status, 404, "the guest can't read the internal task's thread");
      const reply = await t.call('POST', `/comments/tasks/${secret.id}`, { body: 'Agreed, will rework.', parentId: c.body.id }, MEMBER);
      t.eq(reply.status, 201, 'a reply');
      const thread = (await m.get(`/comments/tasks/${secret.id}`)).body;
      t.eq(thread.data.length, 2, 'two comments');
      t.eq(thread.data[1].parentId, c.body.id, 'the reply under its comment');
      t.eq((await t.call('PATCH', `/comments/${c.body.id}`, { body: 'hijack' }, MEMBER)).status, 403, 'only its author edits a comment');
      t.eq((await m.req('PATCH', `/comments/${c.body.id}`, { body: 'Margins look thin.' })).status, 200, 'the author edits it');
      t.eq((await m.req('POST', `/comments/${reply.body.id}/resolve`, { resolved: true })).status, 201, 'the thread resolved');
      t.assert(!!(await m.get(`/comments/tasks/${secret.id}`)).body.data[0].resolvedAt, 'resolved on its first comment');
    },
  },
  {
    id: 'KH14a',
    name: 'P13 + P27: export follows what the reader may see; a bulk change answers per row (a refused row does not stop the rest)',
    async run(t) {
      const g = await t.session(GUEST);
      const csvG = await g.req('GET', '/export/projects');
      t.eq(csvG.status, 200, 'a guest exports projects');
      t.assert(typeof csvG.body === 'string' && !/Budget/i.test(csvG.body.split('\r\n')[0]), `no budget column for a guest: ${String(csvG.body).split('\r\n')[0]}`);
      const m = await t.session(MANAGER);
      const csvM = (await m.req('GET', '/export/projects')).body as string;
      t.assert(/Budget cents/.test(csvM.split('\r\n')[0]), 'a manager gets the budget');
      const tasksCsv = (await g.req('GET', '/export/tasks')).body as string;
      t.assert(!/Margin review/.test(tasksCsv), "the guest's export has no internal task");
      const list = (await m.get('/keelhouse/tasks?limit=200')).body.data as { id: string; workspaceId: string }[];
      const ids = list.slice(0, 2).map((x) => x.id);
      const tideTask = (await inWs(await t.session(MEMBER), await workspaceId(await t.session(MEMBER), 'tidewater'), 'GET', '/keelhouse/tasks?limit=1')).body.data[0].id;
      const res = await m.req('POST', '/bulk/tasks', { ids: [...ids, tideTask], op: 'update', data: { priority: 'HIGH' } });
      t.eq([res.status, res.body.done, res.body.failed], [201, 2, 1], `two changed, the other workspace's refused (${JSON.stringify(res.body).slice(0, 200)})`);
      t.eq(res.body.results.find((r: { id: string }) => r.id === tideTask).status, 404, "the other workspace's row answers 404");
      const moved = await m.req('POST', '/bulk/tasks', { ids, op: 'transition', action: 'start' });
      t.assert(moved.body.results.every((r: { ok: boolean; status: number }) => r.ok || r.status === 409), `transitions per row (${JSON.stringify(moved.body.results)})`);
    },
  },
  {
    id: 'KH15',
    name: "P10 + P12: search finds this workspace's records only; a shared saved view is seen by the team, changed only by its owner",
    async run(t) {
      const m = await t.session(MEMBER);
      const harbor = await workspaceId(m, 'harbor-studio');
      const tide = await workspaceId(m, 'tidewater');
      const inHarbor = (await inWs(m, harbor, 'GET', '/search?q=Moodboard')).body.data as { label: string }[];
      t.eq(inHarbor.length, 0, "Tidewater's task is not found from Harbor");
      const inTide = (await inWs(m, tide, 'GET', '/search?q=Moodboard')).body.data as { entity: string; label: string }[];
      t.assert(inTide.some((r) => r.entity === 'Task' && /Moodboard/.test(r.label)), `found in Tidewater (${JSON.stringify(inTide)})`);
      const g = await t.session(GUEST);
      t.assert(!((await g.get('/search?q=Margin')).body.data as unknown[]).length, 'a guest never finds the internal task');
      const mgr = await t.session(MANAGER);
      const v = await mgr.req('POST', '/views', { entity: 'Task', name: 'High priority', query: { filters: { priority: 'HIGH' } }, shared: true });
      t.eq(v.status, 201, 'a shared view saved');
      const seen = (await inWs(m, harbor, 'GET', '/views?entity=Task')).body.data as { id: string; owner: string; mine: boolean }[];
      t.assert(seen.some((x) => x.id === v.body.id && !x.mine && x.owner === 'Milo Grant'), 'the team sees it, as Milo\'s');
      t.eq((await inWs(m, tide, 'GET', '/views?entity=Task')).body.data.some((x: { id: string }) => x.id === v.body.id), false, 'not in another workspace');
      t.eq((await inWs(m, harbor, 'PATCH', `/views/${v.body.id}`, { name: 'Mine now' })).status, 403, 'only its owner changes it');
      t.eq((await t.call('GET', '/views?entity=TimeEntry', undefined, GUEST)).status, 403, "a guest can't keep views of a list they can't read");
    },
  },
  {
    id: 'KH13',
    name: 'L15 + D15 + S9: an invoice saved with its lines in one go (total from the lines, 30 M exact); lines changed, added, removed in one save; two machines (sending, payment) each with its own rules',
    async run(t) {
      const m = await t.session(MANAGER);
      const client = (await m.get('/keelhouse/clients')).body.data[0];
      const due = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
      const bad = await m.req('POST', '/keelhouse/invoices', { clientId: client.id, dueOn: due, lines: [{ description: 'Design', quantity: 0, unitCents: 1000 }] });
      t.eq([bad.status, JSON.stringify(bad.body.errors?.[0]?.path ?? bad.body.message)], [409, JSON.stringify(bad.body.errors?.[0]?.path ?? bad.body.message)], `a line with no quantity refused (${JSON.stringify(bad.body).slice(0, 160)})`);
      t.assert(bad.status >= 400, 'refused');
      t.eq((await m.get('/keelhouse/invoices?limit=50')).body.data.length, 0, 'nothing half-saved');
      const inv = await m.req('POST', '/keelhouse/invoices', { clientId: client.id, dueOn: due, lines: [{ description: 'Brand system', quantity: 1.5, unitCents: 200000 }, { description: 'Flagship campaign', quantity: 1, unitCents: 3000000000 }] });
      t.eq(inv.status, 201, `saved with its lines (${JSON.stringify(inv.body).slice(0, 200)})`);
      const year = new Date().getFullYear();
      t.assert(new RegExp(`^INV-${year}-\\d{4}$`).test(inv.body.number), `numbered by year: ${inv.body.number}`);
      let d = (await m.get(`/keelhouse/invoices/${inv.body.id}`)).body;
      t.eq(d.totalCents, 3000300000, 'the total from its lines, exact past 21 M (64-bit money)');
      t.eq(d.lines.length, 2, 'two lines');
      const keep = d.lines.find((l: { description: string }) => l.description === 'Brand system');
      const upd = await m.req('PATCH', `/keelhouse/invoices/${inv.body.id}`, { _ifUnchangedSince: d.updatedAt, lines: [{ id: keep.id, description: 'Brand system', quantity: 2, unitCents: 200000 }, { description: 'Launch day', quantity: 1, unitCents: 50000 }] });
      t.eq(upd.status, 200, `lines changed, added and removed in one save (${JSON.stringify(upd.body).slice(0, 160)})`);
      d = (await m.get(`/keelhouse/invoices/${inv.body.id}`)).body;
      t.eq([d.lines.length, d.totalCents], [2, 450000], 'the campaign line gone, the total follows');
      const tideClient = (await inWs(await t.session(MEMBER), await workspaceId(await t.session(MEMBER), 'tidewater'), 'GET', '/keelhouse/projects')).body.data[0];
      const stranger = await m.req('PATCH', `/keelhouse/invoices/${inv.body.id}`, { _ifUnchangedSince: d.updatedAt, lines: [{ id: 'not-a-line-of-this-invoice', description: 'x', quantity: 1, unitCents: 1 }] });
      t.eq(stranger.status, 400, "a line that isn't this invoice's");
      void tideClient;
      // two machines: payment waits for sending; each moves its own column; the history says which
      t.eq((await m.req('POST', `/keelhouse/invoices/${inv.body.id}/transition/markPaid`, {})).status, 409, 'paid before it is sent');
      t.eq((await m.req('POST', `/keelhouse/invoices/${inv.body.id}/transition/send`, {})).status < 300, true, 'sent');
      const paid = await m.req('POST', `/keelhouse/invoices/${inv.body.id}/transition/markPaid`, {});
      t.eq(paid.status < 300, true, `marked paid (${JSON.stringify(paid.body).slice(0, 120)})`);
      d = (await m.get(`/keelhouse/invoices/${inv.body.id}`)).body;
      t.eq([d.state, d.payState], ['SENT', 'PAID'], 'each machine moved its own column');
      t.eq((await m.req('PATCH', `/keelhouse/invoices/${inv.body.id}`, { _ifUnchangedSince: d.updatedAt, payState: 'UNPAID' })).body.payState ?? 'PAID', 'PAID', 'the payment state is not set by an edit');
      t.eq((await m.req('POST', `/keelhouse/invoices/${inv.body.id}/transition/refund`, { note: 'x' })).status, 403, 'a manager may not refund (owners only)');
      const acts = (await m.get(`/keelhouse/invoices/${inv.body.id}/actions`)).body as { name: string }[];
      t.assert(!acts.some((a) => a.name === 'markPaid' || a.name === 'send'), `nothing left to send or pay (${JSON.stringify(acts)})`);
      const hist = (await m.get(`/keelhouse/invoices/${inv.body.id}/history`)).body as { workflow: string; action: string }[];
      t.assert(hist.some((h) => h.workflow === 'paymentFlow' && h.action === 'markPaid') && hist.some((h) => h.workflow === 'invoiceFlow' && h.action === 'send'), `the history names each machine (${JSON.stringify(hist.map((h) => `${h.workflow}.${h.action}`))})`);
      t.eq((await t.call('GET', `/keelhouse/invoices/${inv.body.id}`, undefined, MEMBER)).status, 403, 'a member does not see invoices');
    },
  },
  {
    id: 'KH17',
    name: 'A5: an internal task shared with a guest (they read it, edit only with an edit share); a link is read only, without the hidden fields, and runs out or is taken back',
    async run(t) {
      const m = await t.session(MANAGER);
      const g = await t.session(GUEST);
      const all = (await m.get('/keelhouse/tasks?limit=200')).body.data as { id: string; internal: boolean; title: string; updatedAt: string }[];
      const secret = all.find((x) => x.internal)!;
      t.eq((await g.req('GET', `/keelhouse/tasks/${secret.id}`)).status, 404, 'the guest cannot read the internal task');
      const guestId = ((await m.get(`/comments/tasks/${all.find((x) => !x.internal)!.id}/people?q=Gus`)).body.data[0] as { id: string }).id;
      t.eq((await g.req('POST', `/shares/tasks/${secret.id}`, { userId: guestId, access: 'view' })).status, 403, 'a guest cannot share');
      const s = await m.req('POST', `/shares/tasks/${secret.id}`, { userId: guestId, access: 'view' });
      t.eq(s.status, 201, `shared with the guest (${JSON.stringify(s.body).slice(0, 120)})`);
      t.eq((await g.req('GET', `/keelhouse/tasks/${secret.id}`)).status, 200, 'now they read it');
      t.assert(((await g.get('/keelhouse/tasks?limit=200')).body.data as { id: string }[]).some((x) => x.id === secret.id), 'and it is in their list');
      const other = all.filter((x) => x.internal && x.id !== secret.id);
      for (const o of other) t.eq((await g.req('GET', `/keelhouse/tasks/${o.id}`)).status, 404, 'no other internal task');
      const fresh = (await g.get(`/keelhouse/tasks/${secret.id}`)).body;
      t.eq((await g.req('PATCH', `/keelhouse/tasks/${secret.id}`, { title: 'Guest edit', _ifUnchangedSince: fresh.updatedAt })).status, 403, 'a view share does not let them edit');
      await m.req('POST', `/shares/tasks/${secret.id}`, { userId: guestId, access: 'edit' });
      t.eq((await g.req('PATCH', `/keelhouse/tasks/${secret.id}`, { title: 'Margin review (client notes)', _ifUnchangedSince: fresh.updatedAt })).status, 200, 'an edit share does');
      // a link: read only, the fields any role may see, until it runs out or is taken back
      const link = await m.req('POST', `/shares/tasks/${secret.id}/link`, { days: 7 });
      t.assert(link.status === 201 && /\/shared\//.test(link.body.url), `a link (${JSON.stringify(link.body).slice(0, 160)})`);
      const anon = new Session(t.base);
      const opened = await anon.req('GET', `/shared/${link.body.token}`);
      t.eq([opened.status, opened.body.record?.title], [200, 'Margin review (client notes)'], 'anyone with the link reads it');
      t.assert(!('workspaceId' in opened.body.record) && !('assigneeId' in opened.body.record), 'no keys to other records');
      t.eq((await anon.req('PATCH', `/keelhouse/tasks/${secret.id}`, { title: 'x' })).status, 401, 'and changes nothing');
      await t.clock('now+8d');
      t.eq((await anon.req('GET', `/shared/${link.body.token}`)).status, 404, 'after 7 days it has run out');
      await t.clock('now');
      const link2 = await m.req('POST', `/shares/tasks/${secret.id}/link`, {});
      const shares = (await m.get(`/shares/tasks/${secret.id}`)).body.data as { id: string; kind: string; expiresAt: string }[];
      t.assert(shares.some((x) => x.kind === 'person') && shares.filter((x) => x.kind === 'link').length >= 1, 'the shares are listed');
      t.eq((await m.req('DELETE', `/shares/${link2.body.id}`)).status, 200, 'a link taken back');
      t.eq((await anon.req('GET', `/shared/${link2.body.token}`)).status, 404, 'it no longer opens');
      const person = shares.find((x) => x.kind === 'person')!;
      await m.req('DELETE', `/shares/${person.id}`);
      t.eq((await g.req('GET', `/keelhouse/tasks/${secret.id}`)).status, 404, 'the share taken back: hidden again');
    },
  },
  {
    id: 'KH14b',
    name: 'P14: a CSV of projects: columns guessed, a dry run names each bad row, the import changes the one whose code exists and adds the new one, in this workspace only',
    async run(t) {
      const m = await t.session(MANAGER);
      const csv = ['Code,Project name,Client,Budget', 'LUM-WEB,Lumen website,Lumen Coffee,"21,000.00"', `NEW-${t.runId}`.slice(0, 18) + ',Spring campaign,Northwind Bikes,9500', 'BAD-1,Broken budget,Lumen Coffee,lots', 'BAD-2,Unknown client,Nobody Ltd,100'].join('\r\n');
      const g = await t.session(GUEST);
      t.eq((await g.upload('/imports/projects', new TextEncoder().encode(csv), 'projects.csv', 'text/csv')).status, 403, 'a guest cannot import');
      const up = await m.upload('/imports/projects', new TextEncoder().encode(csv), 'projects.csv', 'text/csv');
      t.eq(up.status, 201, `uploaded (${JSON.stringify(up.body).slice(0, 200)})`);
      t.eq(up.body.total, 4, 'four rows');
      t.eq(up.body.mapping, { 0: 'code', 2: 'client', 3: 'budgetCents' }, 'columns guessed by name');
      const mapping = { ...up.body.mapping, 1: 'name' };
      const dry = await m.req('POST', `/imports/${up.body.id}/check`, { mapping });
      t.eq(dry.status, 201, 'dry run');
      t.eq([dry.body.creates, dry.body.updates, dry.body.skipped], [1, 1, 2], `one new, one changed, two refused (${JSON.stringify(dry.body).slice(0, 300)})`);
      t.assert(dry.body.errors.some((e: { row: number; field: string }) => e.row === 4 && e.field === 'budgetCents') && dry.body.errors.some((e: { row: number; message: string }) => e.row === 5 && /Nobody Ltd/.test(e.message)), 'each refusal names its row and field');
      t.eq((await m.req('POST', `/imports/${up.body.id}/run`, {})).status, 201, 'started');
      let st: any;
      for (let i = 0; i < 40; i++) {
        st = (await m.get(`/imports/${up.body.id}`)).body;
        if (st.status === 'done' || st.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 150));
      }
      t.eq([st.status, st.report?.created, st.report?.updated, st.report?.failedCount], ['done', 1, 1, 2], `the report (${JSON.stringify(st).slice(0, 300)})`);
      const projects = (await m.get('/keelhouse/projects?limit=100')).body.data as { code: string; budgetCents: number; name: string }[];
      t.eq(projects.find((p) => p.code === 'LUM-WEB')?.budgetCents, 2100000, 'the existing project changed (money in dollars, kept in cents)');
      t.assert(projects.some((p) => p.name === 'Spring campaign'), 'the new one added');
      const tide = await inWs(await t.session(MEMBER), await workspaceId(await t.session(MEMBER), 'tidewater'), 'GET', '/keelhouse/projects?limit=100');
      t.assert(!(tide.body.data as { name: string }[]).some((p) => p.name === 'Spring campaign'), 'not in another workspace');
      t.eq((await t.call('GET', `/imports/${up.body.id}`, undefined, MEMBER)).status, 404, "someone else's import is not theirs to read");
    },
  },
  {
    id: 'KH11',
    name: 'T3: a weekly task (Mondays) that skips one week: approving it makes the next one, two Mondays on at the same London time; a rule that has ended makes none',
    async run(t) {
      const m = await t.session(MANAGER);
      const proj = (await m.get('/keelhouse/projects')).body.data[0].id;
      // the coming Monday at 09:30 London time, worked out from a London clock
      const london = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
      let monday = new Date(Date.now() + 86_400_000);
      while (!london(monday).startsWith('Mon')) monday = new Date(monday.getTime() + 86_400_000);
      const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      const at930 = (d: Date) => {
        const [y, mo, da] = ymd(d).split('-').map(Number);
        for (const h of [9, 8]) {
          const x = new Date(Date.UTC(y, mo - 1, da, h, 30));
          if (london(x).endsWith('09:30')) return x;
        }
        return new Date(Date.UTC(y, mo - 1, da, 9, 30));
      };
      const due = at930(monday);
      const skipped = ymd(new Date(due.getTime() + 7 * 86_400_000));
      const title = `Weekly status ${t.uid()}`;
      const task = await m.req('POST', '/keelhouse/tasks', { title, projectId: proj, dueAt: due.toISOString(), repeat: { freq: 'WEEKLY', interval: 1, byDay: ['MO'], except: [skipped] } });
      t.eq(task.status, 201, `a repeating task (${JSON.stringify(task.body).slice(0, 160)})`);
      t.eq((await m.req('POST', '/keelhouse/tasks', { title: 'Bad rule', projectId: proj, repeat: { freq: 'HOURLY' } })).status, 400, 'a rule it cannot keep is refused');
      for (const a of ['start', 'submit', 'approve']) t.assert((await m.req('POST', `/keelhouse/tasks/${task.body.id}/transition/${a}`, {})).status < 300, a);
      const all = (await m.get(`/keelhouse/tasks?limit=200&q=${encodeURIComponent(title)}`)).body.data as { id: string; title: string; dueAt: string; repeat: unknown }[];
      const next = all.find((x) => x.title === title && x.id !== task.body.id);
      t.assert(!!next, `the next one was made (${JSON.stringify(all.map((x) => x.dueAt))})`);
      const want = at930(new Date(due.getTime() + 14 * 86_400_000));
      t.eq(london(new Date(next!.dueAt)), london(want), 'two Mondays on (the skipped week left out), at 09:30 London');
      // the same rule, ended before its next time: nothing more
      const last = await m.req('POST', '/keelhouse/tasks', { title: `${title} (ends)`, projectId: proj, dueAt: due.toISOString(), repeat: { freq: 'WEEKLY', byDay: ['MO'], until: ymd(new Date(due.getTime() + 3 * 86_400_000)) } });
      for (const a of ['start', 'submit', 'approve']) await m.req('POST', `/keelhouse/tasks/${last.body.id}/transition/${a}`, {});
      const after = (await m.get(`/keelhouse/tasks?limit=200&q=${encodeURIComponent(`${title} (ends)`)}`)).body.data as { title: string }[];
      t.eq(after.filter((x) => x.title === `${title} (ends)`).length, 1, 'a rule that has ended makes no next task');
    },
  },
  {
    id: 'KH16',
    name: 'P23: a plan paid monthly on the 1st; a renewal on a card that fails makes the workspace read only (owners told) until a card that works pays; cancelling ends at the period',
    async run(t) {
      const o = await owner(t, T_OWNER);
      const tide = await workspaceId(o, 'tidewater');
      const sub = await inWs(o, tide, 'POST', `/workspaces/${tide}/billing/subscribe`, { plan: 'TEAM', card: CARD_OK });
      t.eq(sub.status, 200, `Tidewater pays for Team (${JSON.stringify(sub.body).slice(0, 200)})`);
      t.eq([sub.body.plan, sub.body.subscription.status, sub.body.charges[0].status, sub.body.charges[0].amountCents], ['TEAM', 'active', 'paid', 2900], 'the first month charged');
      const next = new Date(sub.body.subscription.nextChargeAt);
      t.eq(next.getUTCDate(), 1, 'renews on the 1st');
      t.eq((await inWs(o, tide, 'POST', `/workspaces/${tide}/billing/card`, { card: CARD_DECLINED })).status, 200, 'a card that will fail, kept for the renewal');
      const days = Math.ceil((next.getTime() - Date.now()) / 86_400_000) + 1;
      await t.clock(`now+${days}d`);
      const work = await t.admin.post('/platform/test/work', {});
      t.eq(work.body.billing?.failed, 1, `the renewal failed (${JSON.stringify(work.body.billing)})`);
      const view = (await inWs(o, tide, 'GET', `/workspaces/${tide}/billing`)).body;
      t.eq(view.subscription.status, 'past_due', 'past due');
      const notes = ((await o.get('/notifications?limit=20')).body.data ?? []) as { kind: string; title: string }[];
      t.assert(notes.some((n) => n.kind === 'billing'), 'the owner was told');
      const proj = (await inWs(o, tide, 'GET', '/keelhouse/projects')).body.data[0].id;
      const refused = await inWs(o, tide, 'POST', '/keelhouse/tasks', { title: 'While past due', projectId: proj });
      t.eq([refused.status, refused.body.code], [402, 'PAST_DUE'], 'nothing can be changed');
      t.eq((await inWs(o, tide, 'GET', '/keelhouse/tasks')).status, 200, 'everything can still be read');
      const fixed = await inWs(o, tide, 'POST', `/workspaces/${tide}/billing/card`, { card: CARD_OK });
      t.eq([fixed.status, fixed.body.subscription?.status], [200, 'active'], 'a card that works pays the period at once');
      t.assert((await inWs(o, tide, 'POST', '/keelhouse/tasks', { title: 'Back to work', projectId: proj })).status < 300, 'work goes on');
      t.eq((await inWs(o, tide, 'POST', `/workspaces/${tide}/billing/cancel`, {})).body.subscription?.status, 'canceled', 'cancelled: kept to the end of the period');
      await t.clock(`now+${days + 40}d`);
      const w2 = await t.admin.post('/platform/test/work', {});
      t.eq(w2.body.billing?.ended, 1, 'the period over, the subscription ends');
      t.eq((await inWs(o, tide, 'GET', `/workspaces/${tide}/billing`)).body.plan, 'FREE', 'back on the free plan');
      await t.clock('now');
    },
  },
  {
    id: 'KH-J1',
    name: "P2 + A1: a job started in one workspace works only on that workspace's records; only its roles may start it",
    async run(t) {
      const m = await t.session(MANAGER);
      const mem = await t.session(MEMBER);
      const tide = await workspaceId(mem, 'tidewater');
      const done = async () => ((await m.get('/keelhouse/tasks?state=DONE&limit=100')).body.data as unknown[]).length;
      const tideDone = async () => ((await inWs(mem, tide, 'GET', '/keelhouse/tasks?state=DONE&limit=100')).body.data as unknown[]).length;
      const before = { harbor: await done(), tide: await tideDone() };
      const seen = (await inWs(mem, tide, 'GET', '/keelhouse/tasks?limit=100')).body as { data?: { title: string; state: string }[] };
      t.assert(before.harbor > 0 && before.tide > 0, `both workspaces have finished tasks (${JSON.stringify(before)}; Tidewater shows ${JSON.stringify(seen.data?.map((x) => [x.title, x.state]) ?? seen)})`);
      t.eq((await mem.req('POST', '/jobs/tidyDone', {})).status, 403, 'a member may not start it');
      const run = await m.req('POST', '/jobs/tidyDone', {});
      t.eq(run.status, 202, `the manager starts it (${JSON.stringify(run.body).slice(0, 120)})`);
      await t.admin.post('/platform/test/work', {});
      const st = (await m.get(`/jobs/${run.body.id}`)).body as { status: string; total: number; done: number };
      t.eq([st.status, st.total, st.done], ['done', before.harbor, before.harbor], "it walked Harbor's finished tasks only");
      t.eq(await done(), 0, "Harbor's finished tasks are in the trash");
      t.eq(await tideDone(), before.tide, "Tidewater's are untouched");
      t.eq(((await m.get('/trash/tasks')).body.data as unknown[]).length >= before.harbor, true, 'and can be restored from the trash');
      t.assert(!((await inWs(mem, tide, 'GET', '/jobs')).body.data as { id: string }[]).some((x) => x.id === run.body.id), "Tidewater's people don't see Harbor's job");
    },
  },
  {
    id: 'KH-A1b',
    name: 'A1: members leave or are removed; a workspace always keeps an owner; a removed person loses it at once',
    async run(t) {
      const o = await owner(t, T_OWNER);
      const tide = await workspaceId(o, 'tidewater');
      const ownerId = ((await inWs(o, tide, 'GET', `/workspaces/${tide}/members`)).body.data as { userId: string; you: boolean }[]).find((x) => x.you)!.userId;
      t.eq((await inWs(o, tide, 'DELETE', `/workspaces/${tide}/members/${ownerId}`)).status, 409, 'the only owner leaving');
      const m = await t.session(MEMBER);
      const memberId = ((await inWs(o, tide, 'GET', `/workspaces/${tide}/members`)).body.data as { userId: string; email: string }[]).find((x) => x.email === MEMBER)!.userId;
      t.eq((await inWs(m, tide, 'GET', '/keelhouse/tasks')).status, 200, 'the member reads Tidewater');
      t.eq((await inWs(o, tide, 'DELETE', `/workspaces/${tide}/members/${memberId}`)).status, 200, 'removed');
      const after = await inWs(m, tide, 'GET', '/keelhouse/tasks?limit=100');
      t.assert(after.body.data.every((x: { workspaceId: string }) => x.workspaceId !== tide), 'asking for Tidewater now gets their other workspace, never Tidewater');
      const mine = (await m.get('/workspaces')).body.data as { name: string }[];
      t.eq(mine.map((w) => w.name), ['Harbor Studio'], 'Tidewater is gone from their list');
    },
  },
];
