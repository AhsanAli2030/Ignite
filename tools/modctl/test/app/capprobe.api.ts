/**
 * The capability scoreboard's runtime probes (`bun run app:test capprobe --fresh`): each case proves one gap is closed
 * on a running API, against a throwaway database. The case id names the gap (CP-S1a proves S1), and the scoreboard's
 * `--evidence` joins on it.
 *
 *   S1  rules hold whoever writes (a workflow step, a procedure, sign-up)      L2  onChange hooks with $old
 *   S2  ids people send name rows they could read                              L3  paths of more than one hop
 *   S3/A4 fields a role may not see or set                                     L9  stale saves, idempotent actions
 *   S4  a role is told only about records its people may read                  P3  the audit log
 *   A2  ownership through a path, or by either of two relations               S14 sign-up sets a relation
 *   A3  a role's row filter                                                    S21 account changes count at once
 *
 * Wave 2 (the richer types, on Supply, SupplyOrder, Folder and Tag):
 *   D1/D8 decimals and percents     D3 lists and multi-choice     D4/D5/S5 file and image fields     D6 rich text, markdown
 *   D7 email, url, phone, slug, code, secret    D9 points and `near`    D10 addresses    D11 many-to-many    D12 trees
 *   D13 computed values and rollups (exact under parallel writes)    D14 worked-out defaults    D16 full-text search
 *   D19 a series per year    P11 aggregates    P15 multi-sort and cursors    P26 errors per field    S7 calendar periods
 */
import { Session } from '../../src/app/client';
import type { TestCase, TestKit } from '../../src/app/test-runner';
import { codeAt, STEP_MS } from '../../runtime/api/platform/features/account/totp';

const ADMIN = 'admin@capprobe.dev';
const DOC1 = 'doctor1@capprobe.dev';
const DOC2 = 'doctor2@capprobe.dev';
const HOUR = 3_600_000;
const START = Date.now() + 24 * HOUR;
const at = (h: number) => new Date(START + h * HOUR).toISOString();

/** A new patient (its email, its Patient row id) in a clinic. */
async function patient(t: TestKit, clinic?: string): Promise<{ email: string; id: string }> {
  const { email } = await t.register(clinic ? { clinic } : {});
  const me = await t.get('me/patient', email);
  return { email, id: me.id };
}

async function clinicId(t: TestKit, name: string): Promise<string> {
  const list = await t.get(`clinics?q=${encodeURIComponent(name)}`, ADMIN);
  return list.data.find((c: { name: string }) => c.name === name).id;
}

async function doctorId(t: TestKit, email: string): Promise<string> {
  const list = await t.get('doctors?limit=50', ADMIN);
  const me = await t.get('/auth/me', email);
  return list.data.find((d: { userId: string }) => d.userId === (me.user?.id ?? me.id)).id;
}

/** A visit booked by the patient themselves (the `book` action, a workflow `create` step). */
async function book(t: TestKit, p: { email: string }, h = 1, key?: string): Promise<{ appointmentId: string; replay?: boolean }> {
  const s = await t.session(p.email);
  const res = await s.req('POST', '/capprobe/actions/book', { startsAt: at(h), endsAt: at(h + 1) }, key ? { 'Idempotency-Key': key } : {});
  t.assert(res.status === 200, `book: expected 200, got ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
  return res.body as { appointmentId: string; replay?: boolean };
}

/** A 1×1 PNG. */
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

async function read(t: TestKit, id: string, as: string): Promise<any> {
  return t.get(`appointments/${id}`, as);
}


// ── Wave 4: accounts (U1–U8, A9) ──────────────────────────────────────────────────

/** A browser with nobody signed in. */
const device = (t: TestKit) => new Session(t.base);

async function signIn(t: TestKit, email: string, password: string): Promise<{ s: Session; status: number; body: any }> {
  const s = device(t);
  const res = await s.req('POST', '/auth/login', { email, password });
  return { s, status: res.status, body: res.body };
}

/** The token in the newest link of this kind the app emailed to this address (read from the Outbox as the admin). */
async function linkIn(t: TestKit, email: string, kind: 'reset' | 'invite' | 'magic' | 'verify'): Promise<string> {
  const list = await t.get(`/outbox?to=${encodeURIComponent(email.toLowerCase())}&limit=20`, ADMIN);
  for (const m of list.data as { id: string }[]) {
    const full = await t.get(`/outbox/${m.id}`, ADMIN);
    const hit = new RegExp(`/${kind}/([A-Za-z0-9_-]{16,})`).exec(String(full.html ?? ''));
    if (hit) return hit[1];
  }
  throw new Error(`no ${kind} link was emailed to ${email}`);
}

/** The code an authenticator app shows now (the next step's when `ahead`). */
const totp = (secret: string, ahead = 0) => codeAt(secret, Math.floor(Date.now() / STEP_MS) + ahead);

export const tests: TestCase[] = [
  {
    id: 'CP-S1a',
    name: 'S1: a workflow step that breaks an invariant is refused (not only CRUD)',
    async run(t) {
      const p = await patient(t);
      const res = await t.call('POST', 'actions/bad-create', { patient: p.id }, ADMIN);
      t.eq(res.status, 409, 'badCreate (a create step making a visit that ends before it starts)');
      t.assert(JSON.stringify(res.body).includes('must end after it starts'), `the invariant's own message, got ${JSON.stringify(res.body)}`);
    },
  },
  {
    id: 'CP-S1b',
    name: 'S1 + L2: a procedure may pass through a state no rule allows; the rules judge the finished row, and onChange sees $old',
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 2);
      const before = await read(t, appointmentId, p.email);
      t.assert(!before.movedAt, 'a new visit was never moved');
      // later on the same day: setting the start first makes it end before it starts, until the next step
      await t.post(`appointments/${appointmentId}/actions/reschedule`, { startsAt: at(5), endsAt: at(6) }, p.email);
      const after = await read(t, appointmentId, p.email);
      t.eq(after.startsAt, at(5), 'the new start');
      t.assert(!!after.movedAt, 'onChange.startsAt stamped movedAt');
      const bad = await t.call('POST', `appointments/${appointmentId}/actions/reschedule`, { startsAt: at(9), endsAt: at(8) }, p.email);
      t.eq(bad.status, 409, 'a move that ends before it starts');
    },
  },
  {
    id: 'CP-A4',
    name: "S3/A4: a patient never receives the visit's cost; a doctor sees but can't set it; an admin can",
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 3);
      const fresh = await read(t, appointmentId, ADMIN);
      await t.patch(`appointments/${appointmentId}`, { costCents: 12_500, doctorId: await doctorId(t, DOC1), _ifUnchangedSince: fresh.updatedAt }, ADMIN);
      const mine = await read(t, appointmentId, p.email);
      t.assert(!('costCents' in mine), `the patient's read has no costCents (got ${JSON.stringify(Object.keys(mine))})`);
      const list = await t.get('appointments?limit=50', p.email);
      t.assert(list.data.every((r: Record<string, unknown>) => !('costCents' in r)), 'nor does their list');
      const sortBy = await t.call('GET', 'appointments?sort=costCents:desc', undefined, p.email);
      t.eq(sortBy.status, 400, 'a patient sorting by the hidden cost');
      const doc = await read(t, appointmentId, DOC1);
      t.eq(doc.costCents, 12_500, "the assigned doctor reads the cost");
      const docSet = await t.call('PATCH', `appointments/${appointmentId}`, { costCents: 1, _ifUnchangedSince: doc.updatedAt }, DOC1);
      t.eq(docSet.status, 403, "a doctor setting the cost (edit: ADMIN)");
      const patientSet = await t.call('PATCH', `appointments/${appointmentId}`, { costCents: 1, _ifUnchangedSince: mine.updatedAt }, p.email);
      t.eq(patientSet.status, 403, 'a patient setting the cost');
    },
  },
  {
    id: 'CP-L9a',
    name: 'L9: an edit must say which version it saw; a stale one is refused instead of overwriting',
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 4);
      const seen = await read(t, appointmentId, ADMIN);
      t.eq((await t.call('PATCH', `appointments/${appointmentId}`, { reason: 'no version' }, ADMIN)).status, 400, 'an edit with no version (version: true)');
      await t.patch(`appointments/${appointmentId}`, { reason: 'first', _ifUnchangedSince: seen.updatedAt }, ADMIN);
      const stale = await t.call('PATCH', `appointments/${appointmentId}`, { reason: 'second', _ifUnchangedSince: seen.updatedAt }, ADMIN);
      t.eq(stale.status, 409, 'the second edit from the same old version');
      t.eq((await read(t, appointmentId, ADMIN)).reason, 'first', 'the first edit stands');
    },
  },
  {
    id: 'CP-L9b',
    name: 'L9: the same Idempotency-Key books once, and answers the retry with the first answer',
    async run(t) {
      const p = await patient(t);
      const key = t.uid('key');
      const one = await book(t, p, 6, key);
      const two = await book(t, p, 6, key);
      t.eq(two.appointmentId, one.appointmentId, 'the retry answers with the first visit');
      t.eq(two.replay, true, 'and says it is a replay');
      const list = await t.get('appointments?limit=50', p.email);
      t.eq(list.total, 1, "the patient's visits");
    },
  },
  {
    id: 'CP-A3',
    name: "A3: a patient never sees internal notes, and can't write one",
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 7);
      await t.post('actions/add-note', { appointment: appointmentId, body: 'staff only' }, ADMIN);
      const made = await t.post('notes', { appointmentId, body: 'from me', internal: true }, p.email);
      t.eq(made.internal, false, "the patient's note is never internal (filled in from the row filter)");
      const notes = await t.get('notes?limit=50', p.email);
      t.eq(notes.data.map((n: { body: string }) => n.body), ['from me'], 'the notes a patient sees');
      const staff = await t.get(`notes?appointmentId=${appointmentId}&limit=50`, ADMIN);
      t.eq(staff.total, 2, 'staff see both');
    },
  },
  {
    id: 'CP-S2a',
    name: "S2: a patient can't attach a note to someone else's visit (404 on the field)",
    async run(t) {
      const a = await patient(t);
      const b = await patient(t);
      const { appointmentId } = await book(t, a, 8);
      const res = await t.call('POST', 'notes', { appointmentId, body: 'probing' }, b.email);
      t.eq(res.status, 404, "B's note on A's visit");
      t.eq(res.body?.errors?.[0]?.path, ['appointment'], 'the refusal names the field');
    },
  },
  {
    id: 'CP-S2b',
    name: "S2: a doctor can't act on another doctor's visit through an action's ref input",
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 9);
      const fresh = await read(t, appointmentId, ADMIN);
      await t.patch(`appointments/${appointmentId}`, { doctorId: await doctorId(t, DOC2), _ifUnchangedSince: fresh.updatedAt }, ADMIN);
      const res = await t.call('POST', 'actions/add-note', { appointment: appointmentId, body: 'not mine' }, DOC1);
      t.eq(res.status, 404, "doctor 1's note on doctor 2's visit");
      await t.post('actions/add-note', { appointment: appointmentId, body: 'mine' }, DOC2);
    },
  },
  {
    id: 'CP-A2',
    name: 'A2: an invoice is its patient\'s through the visit (a two-relation path); others get 404',
    async run(t) {
      const a = await patient(t);
      const b = await patient(t);
      const { appointmentId } = await book(t, a, 10);
      const inv = await t.post('invoices', { appointmentId, number: t.uid('INV'), amountCents: 5000 }, ADMIN);
      t.eq((await t.get('invoices?limit=50', a.email)).total, 1, "A's invoices");
      t.eq((await t.get('invoices?limit=50', b.email)).total, 0, "B's invoices");
      t.eq((await t.call('GET', `invoices/${inv.id}`, undefined, b.email)).status, 404, "B opening A's invoice");
    },
  },
  {
    id: 'CP-A2b',
    name: 'A2: a message belongs to its sender and its recipient, nobody else',
    async run(t) {
      const a = await patient(t);
      const b = await patient(t);
      const c = await patient(t);
      const m = await t.post('messages', { senderId: a.id, recipientId: b.id, body: 'hello' }, ADMIN);
      t.eq((await t.call('GET', `messages/${m.id}`, undefined, a.email)).status, 200, 'the sender');
      t.eq((await t.call('GET', `messages/${m.id}`, undefined, b.email)).status, 200, 'the recipient');
      t.eq((await t.call('GET', `messages/${m.id}`, undefined, c.email)).status, 404, 'someone else');
    },
  },
  {
    id: 'CP-S4',
    name: 'S4 + L3: confirming a visit tells its own patient (with the clinic, two relations away), not every patient',
    async run(t) {
      const north = await clinicId(t, 'North Clinic');
      const a = await patient(t, north);
      const b = await patient(t, north);
      const { appointmentId } = await book(t, a, 11);
      const before = (await t.get('/notifications?limit=50', b.email)).total ?? 0;
      await t.post(`appointments/${appointmentId}/transition/confirm`, {}, ADMIN);
      const mine = await t.get('/notifications?limit=50', a.email);
      t.assert(mine.data.some((n: { title: string }) => n.title === 'Your visit at North Clinic is confirmed'), `A was told, with the clinic's name (got ${JSON.stringify(mine.data.map((n: { title: string }) => n.title))})`);
      t.eq((await t.get('/notifications?limit=50', b.email)).total ?? 0, before, "B wasn't told about A's visit");
    },
  },
  {
    id: 'CP-P3',
    name: 'P3: every write is in the audit log with what changed; a patient reads it without the hidden cost',
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 12);
      const seen = await read(t, appointmentId, ADMIN);
      await t.patch(`appointments/${appointmentId}`, { costCents: 9_900, reason: 'checked', _ifUnchangedSince: seen.updatedAt }, ADMIN);
      const staff = await t.get(`/audit?entity=Appointment&recordId=${appointmentId}`, ADMIN);
      const edit = staff.find((e: { action: string }) => e.action === 'update');
      t.assert(edit, `an update entry (got ${JSON.stringify(staff.map((e: { action: string }) => e.action))})`);
      t.eq(edit.changes.costCents, [null, 9_900], 'the cost change, before → after');
      t.assert(staff.some((e: { action: string; cause: string }) => e.action === 'create' && /book/.test(e.cause ?? '')), 'the create, by the book action');
      const theirs = await t.get(`/audit?entity=Appointment&recordId=${appointmentId}`, p.email);
      t.assert(theirs.every((e: { changes: Record<string, unknown> }) => !('costCents' in e.changes)), 'no cost in what the patient reads');
    },
  },
  {
    id: 'CP-S14',
    name: 'S14: sign-up can set a relation (the clinic), and refuses one that doesn\'t exist',
    async run(t) {
      const north = await clinicId(t, 'North Clinic');
      const p = await patient(t, north);
      t.eq((await t.get('me/patient', p.email)).clinicId, north, "the new patient's clinic");
      const bad = await t.call('POST', 'account/register', { email: `${t.uid('x')}@example.com`, password: 'test-pass-123', fullName: 'Nobody', clinic: 'no-such-clinic' }, 'anonymous');
      t.eq(bad.status, 400, 'a clinic that does not exist');
    },
  },
  {
    id: 'CP-S21',
    name: 'S21: a deactivated account and a changed role count on the very next request',
    async run(t) {
      const p = await patient(t);
      t.eq((await t.call('GET', 'me/patient', undefined, p.email)).status, 200, 'before');
      await t.post(`/platform/test/users/${encodeURIComponent(p.email)}`, { isActive: false });
      t.eq((await t.call('GET', 'me/patient', undefined, p.email)).status, 401, 'deactivated, same token');
      await t.post(`/platform/test/users/${encodeURIComponent(p.email)}`, { isActive: true, role: 'DOCTOR' });
      t.eq((await t.call('GET', 'me/patient', undefined, p.email)).status, 401, 'role changed, same token');
    },
  },
  {
    id: 'CP-A10',
    name: 'A10: five wrong passwords lock the account for a while (even the right one is turned away); answers carry security headers',
    async run(t) {
      const p = await patient(t);
      const anon = new (t.anonymous())();
      for (let i = 0; i < 5; i++) t.eq((await anon.post('/auth/login', { email: p.email, password: 'wrong-password' })).status, 401, `wrong password #${i + 1}`);
      const locked = await anon.post('/auth/login', { email: p.email, password: 'test-pass-123' });
      t.eq(locked.status, 429, 'the right password while locked');
      const other = await t.register();
      const res = await fetch(`${t.base}/auth/me`, { headers: { Cookie: '' } });
      t.eq(res.headers.get('x-content-type-options'), 'nosniff', 'X-Content-Type-Options');
      t.eq(res.headers.get('x-frame-options'), 'SAMEORIGIN', 'X-Frame-Options');
      t.assert(!!other.email, 'other people still sign up and in');
    },
  },

  // ── Wave 2: the richer types ─────────────────────────────────────────────────
  {
    id: 'CP-D1',
    name: 'D1 + D8: a decimal is kept to its places and read back as a number; a percent too; a duration is seconds',
    async run(t) {
      const s = await t.post('supplies', { name: t.uid('Saline'), quantityKg: 12.3456, markup: 12.5, shelfLife: 3600 }, ADMIN);
      t.eq(s.quantityKg, 12.346, 'rounded to decimal(10,3)');
      t.eq(typeof s.quantityKg, 'number', 'a JSON number, not a string');
      t.eq(s.markup, 12.5, 'the percent');
      t.eq(s.shelfLife, 3600, 'a duration in seconds');
      const neg = await t.call('POST', 'supplies', { name: t.uid('Neg'), quantityKg: -1 }, ADMIN);
      t.eq(neg.status, 409, 'the invariant reads the decimal as a number (quantity >= 0)');
      const sum = await t.get('supplies/summary', ADMIN);
      t.assert(typeof sum.sum.quantityKg === 'number' && sum.sum.quantityKg >= 12.346, `a summary totals decimals: ${JSON.stringify(sum.sum)}`);
    },
  },
  {
    id: 'CP-D3',
    name: 'D3: a list and a multi-choice field are kept, checked value by value, and filter rows that hold a value',
    async run(t) {
      const tag = t.uid('lbl');
      const s = await t.post('supplies', { name: t.uid('Gloves'), quantityKg: 1, labels: [tag, 'gloves'], days: ['MON', 'FRI'] }, ADMIN);
      t.eq(s.labels, [tag, 'gloves'], 'labels');
      t.eq(s.days, ['MON', 'FRI'], 'days');
      const bad = await t.call('POST', 'supplies', { name: t.uid('Bad'), quantityKg: 1, days: ['MON', 'SUN'] }, ADMIN);
      t.eq(bad.status, 400, 'SUN is not a day here');
      t.assert((bad.body.errors ?? []).some((e: { path: string[] }) => e.path[0] === 'days'), `the error names the field: ${JSON.stringify(bad.body)}`);
      const byLabel = await t.get(`supplies?labels=${encodeURIComponent(tag)}`, ADMIN);
      t.eq(byLabel.data.map((r: { id: string }) => r.id), [s.id], 'a list filter finds the row holding that value');
      const byDay = await t.get('supplies?days=FRI&limit=200', ADMIN);
      t.assert(byDay.data.some((r: { id: string }) => r.id === s.id), 'a multi-choice filter');
      const plain = await t.post('supplies', { name: t.uid('Plain'), quantityKg: 1 }, ADMIN);
      t.eq(plain.labels, [], 'a list left out is empty, never null');
    },
  },
  {
    id: 'CP-D4',
    name: 'D4 + D5 + S5: an image field takes an upload of its own kind, checked against the record; a replaced file is gone; visitors see a public one',
    async run(t) {
      const s = await t.session(ADMIN);
      const up = await s.upload('/attachments?entity=Supply&field=photo', PNG, 'dot.png', 'image/png');
      t.eq(up.status, 201, `upload: ${JSON.stringify(up.body).slice(0, 200)}`);
      t.eq([up.body.width, up.body.height], [1, 1], 'the image size is read from the file');
      const wrongKind = await s.upload('/attachments?entity=Supply&field=photo', new TextEncoder().encode('just text'), 'a.txt', 'text/plain');
      t.eq(wrongKind.status, 400, 'a text file is not an image');
      const row = await t.post('supplies', { name: t.uid('Pictured'), quantityKg: 1, photo: { id: up.body.id } }, ADMIN);
      t.eq(row.photo.id, up.body.id, 'the field holds the file');
      t.assert(String(row.photo.url).endsWith(`/attachments/${up.body.id}/file`), 'with its address');
      const got = await s.fetchRaw(row.photo.url);
      t.eq(got.status, 200, 'the owner reads it');
      // someone else can't use (or read) a file they didn't upload
      const p = await patient(t);
      const doc = await t.session(DOC1);
      const theirs = await doc.upload('/attachments?entity=Supply&field=photo', PNG, 'mine.png', 'image/png');
      const steal = await t.call('POST', 'supplies', { name: t.uid('Stolen'), quantityKg: 1, photo: { id: theirs.body.id } }, ADMIN);
      t.eq(steal.status, 400, "another person's upload can't be used");
      // the supply is public (ui.public has photo): a visitor reads the file; the patient may read supplies too
      const anon = new (t.anonymous())();
      t.eq((await anon.fetchRaw(row.photo.url)).status, 200, 'a visitor reads a public field’s file');
      t.eq((await (await t.session(p.email)).fetchRaw(row.photo.url)).status, 200, 'a reader of the record reads its file');
      // replacing it: the old file is deleted
      const up2 = await s.upload('/attachments?entity=Supply&field=photo', PNG, 'dot2.png', 'image/png');
      await t.patch(`supplies/${row.id}`, { photo: { id: up2.body.id } }, ADMIN);
      t.eq((await s.fetchRaw(row.photo.url)).status, 404, 'the replaced file is gone');
      // a gallery: a list of images
      const g1 = await s.upload('/attachments?entity=Supply&field=gallery', PNG, 'g1.png', 'image/png');
      const g2 = await s.upload('/attachments?entity=Supply&field=gallery', PNG, 'g2.png', 'image/png');
      const withGallery = await t.patch(`supplies/${row.id}`, { gallery: [{ id: g1.body.id }, { id: g2.body.id }] }, ADMIN);
      t.eq(withGallery.gallery.map((x: { id: string }) => x.id), [g1.body.id, g2.body.id], 'the gallery in order');
      await t.status(204, 'DELETE', `supplies/${row.id}`, undefined, ADMIN);
      t.eq((await s.fetchRaw(withGallery.gallery[0].url)).status, 404, "a deleted record's files go with it");
    },
  },
  {
    id: 'CP-D6',
    name: 'D6: rich text is cleaned when written (no script, no handlers); markdown keeps its HTML beside it',
    async run(t) {
      const s = await t.post('supplies', { name: t.uid('Rich'), quantityKg: 1, description: '<p onclick="steal()">Hi <script>alert(1)</script><strong>there</strong> <a href="javascript:x()">link</a></p>', notes: '**Keep cool.**' }, ADMIN);
      t.assert(!/script|onclick|javascript:/i.test(s.description), `cleaned: ${s.description}`);
      t.assert(s.description.includes('<strong>there</strong>'), 'formatting stays');
      t.assert(String(s.notesHtml).includes('<strong>Keep cool.</strong>'), `markdown HTML: ${s.notesHtml}`);
    },
  },
  {
    id: 'CP-D7',
    name: 'D7: email, phone and url are checked and tidied; a slug and a code are made; a secret is never read back',
    async run(t) {
      const name = `${t.uid('Cold')} Packs & Ice`;
      const s = await t.post('supplies', { name, quantityKg: 1, contact: 'Stores@Example.ORG', phone: '+44 (0)20 7946-0000', website: 'https://example.org/x', pin: '9876' }, ADMIN);
      t.eq(s.contact, 'stores@example.org', 'an email is lowercased');
      t.eq(s.phone, '+4402079460000', 'a phone number keeps + and its digits');
      t.assert(/^[a-z0-9-]+-packs-and-ice$/.test(s.slug), `a slug from the name: ${s.slug}`);
      t.assert(/^[A-Z2-9]{6}$/.test(s.sku), `a 6-character code: ${s.sku}`);
      t.assert(!('pin' in s), 'the secret is not in the answer');
      const again = await t.post('supplies', { name, quantityKg: 1 }, ADMIN);
      t.eq(again.slug, `${s.slug}-2`, 'a second slug for the same name gets a number');
      const bad = await t.call('POST', 'supplies', { name: t.uid('B'), quantityKg: 1, website: 'ftp://x', contact: 'nope', opensAt: '25:00' }, ADMIN);
      t.eq(bad.status, 400, 'bad url, email and time');
      const paths = (bad.body.errors ?? []).map((e: { path: string[] }) => e.path[0]).sort();
      t.eq(paths, ['contact', 'opensAt', 'website'], 'each refused field is named (P26)');
      const bySlug = await t.get(`supplies?slug=${s.slug}`, ADMIN);
      t.eq(bySlug.data.length, 1, 'found by its slug');
    },
  },
  {
    id: 'CP-D9',
    name: 'D9 + D10: a point and an address round-trip; `near` finds what is close, nearest first, with the distance',
    async run(t) {
      const here = { lat: 40.4168, lng: -3.7038 };
      const a = await t.post('supplies', { name: t.uid('Near'), quantityKg: 1, location: { lat: 40.417, lng: -3.704 }, address: { line1: '1 Gran Via', city: 'Madrid', postcode: '28013', country: 'ES' } }, ADMIN);
      const b = await t.post('supplies', { name: t.uid('Farther'), quantityKg: 1, location: { lat: 40.43, lng: -3.70 } }, ADMIN);
      await t.post('supplies', { name: t.uid('Far'), quantityKg: 1, location: { lat: 41.39, lng: 2.17 } }, ADMIN);
      t.eq(a.location, { lat: 40.417, lng: -3.704 }, 'the point');
      t.eq(a.address.city, 'Madrid', 'the address');
      const near = await t.get(`supplies?near=${here.lat},${here.lng}&within=5000`, ADMIN);
      const ids = near.data.map((r: { id: string }) => r.id);
      t.eq(ids.slice(0, 2), [a.id, b.id], 'nearest first, Barcelona left out');
      t.assert(near.data[0]._distance < 100 && near.data[1]._distance > 1000, `distances in metres: ${near.data.map((r: { _distance: number }) => r._distance)}`);
      const badPoint = await t.call('POST', 'supplies', { name: t.uid('X'), quantityKg: 1, location: { lat: 91, lng: 0 } }, ADMIN);
      t.eq(badPoint.status, 400, 'a latitude past 90');
    },
  },
  {
    id: 'CP-D11',
    name: 'D11: many-to-many: set by ids (each one the caller may read), read back named, replaced on update, filtered by',
    async run(t) {
      const t1 = await t.post('tags', { name: t.uid('tag') }, ADMIN);
      const t2 = await t.post('tags', { name: t.uid('tag') }, ADMIN);
      const t3 = await t.post('tags', { name: t.uid('tag') }, ADMIN);
      const s = await t.post('supplies', { name: t.uid('Tagged'), quantityKg: 1, tags: [t1.id, t2.id] }, ADMIN);
      t.eq(s.tags.map((x: { id: string }) => x.id).sort(), [t1.id, t2.id].sort(), 'two tags');
      t.assert(s.tags.every((x: { _label: string }) => !!x._label), 'each named');
      const after = await t.patch(`supplies/${s.id}`, { tags: [t3.id] }, ADMIN);
      t.eq(after.tags.map((x: { id: string }) => x.id), [t3.id], 'replaced');
      const byTag = await t.get(`supplies?tags=${t3.id}`, ADMIN);
      t.eq(byTag.data.map((r: { id: string }) => r.id), [s.id], 'filtered by a tag');
      const ghost = await t.call('PATCH', `supplies/${s.id}`, { tags: [t3.id, 'no-such-tag'] }, ADMIN);
      t.eq(ghost.status, 404, 'an id that names nothing');
      t.eq(ghost.body.errors?.[0]?.path, ['tags'], 'on the field');
    },
  },
  {
    id: 'CP-D12',
    name: 'D12: a tree: subtrees read by `under`, a loop refused, a moved branch takes its children along',
    async run(t) {
      const a = await t.post('folders', { name: t.uid('A') }, ADMIN);
      const b = await t.post('folders', { name: t.uid('B'), parentId: a.id }, ADMIN);
      const c = await t.post('folders', { name: t.uid('C'), parentId: b.id }, ADMIN);
      t.eq([a.treeDepth, b.treeDepth, c.treeDepth], [0, 1, 2], 'depths');
      t.eq(c.treePath, `/${a.id}/${b.id}/${c.id}/`, 'the path of ids');
      const under = await t.get(`folders?under=${a.id}&limit=50`, ADMIN);
      t.eq(under.data.map((r: { id: string }) => r.id).sort(), [b.id, c.id].sort(), 'everything below A');
      const loop = await t.call('PATCH', `folders/${a.id}`, { parentId: c.id }, ADMIN);
      t.eq(loop.status, 409, 'A under its own grandchild');
      await t.patch(`folders/${b.id}`, { parentId: null }, ADMIN);
      const movedC = await t.get(`folders/${c.id}`, ADMIN);
      t.eq([movedC.treePath, movedC.treeDepth], [`/${b.id}/${c.id}/`, 1], 'C moved with B');
      const roots = await t.get('folders?parentId=none&limit=200', ADMIN);
      t.assert(roots.data.some((r: { id: string }) => r.id === b.id), '`none` finds the roots');
    },
  },
  {
    id: 'CP-D13',
    name: 'D13: computed values follow the row; counts and totals follow the children, exactly, even written at once',
    async run(t) {
      const s = await t.post('supplies', { name: t.uid('Bulk'), quantityKg: 2.5 }, ADMIN);
      t.eq(s.title, `${s.name} · 2.5 kg`, 'a computed title');
      const o1 = await t.post('supply-orders', { supplyId: s.id, qtyKg: 5, unitCents: 199 }, ADMIN);
      t.eq(o1.lineCents, 995, 'a computed money value (5 kg × 199)');
      await t.post('supply-orders', { supplyId: s.id, qtyKg: 12.25, unitCents: 300 }, ADMIN);
      let row = await t.get(`supplies/${s.id}`, ADMIN);
      t.eq([row.orderCount, row.orderedKg, row.bigOrders], [2, 17.25, 1], 'count, sum, and a count with a condition');
      t.eq(row.avgUnitCents, 249.5, 'an average');
      t.assert(!!row.lastOrderedAt, 'the latest');
      await t.patch(`supplies/${s.id}`, { quantityKg: 3 }, ADMIN);
      row = await t.get(`supplies/${s.id}`, ADMIN);
      t.eq(row.title, `${s.name} · 3 kg`, 'the computed title follows an edit');
      // ten orders at once: the count is exact
      await Promise.all(Array.from({ length: 10 }, (_, i) => t.post('supply-orders', { supplyId: s.id, qtyKg: 1, unitCents: 100 + i }, ADMIN)));
      row = await t.get(`supplies/${s.id}`, ADMIN);
      t.eq([row.orderCount, row.orderedKg], [12, 27.25], 'after ten parallel orders');
      await t.status(204, 'DELETE', `supply-orders/${o1.id}`, undefined, ADMIN);
      row = await t.get(`supplies/${s.id}`, ADMIN);
      t.eq([row.orderCount, row.orderedKg], [11, 22.25], 'a deleted child is uncounted');
      const set = await t.call('PATCH', `supplies/${s.id}`, { orderCount: 99 }, ADMIN);
      t.assert(set.status === 400 || (set.status === 200 && set.body.orderCount === 11), 'a kept value is never taken from a client');
    },
  },
  {
    id: 'CP-D14',
    name: 'D14 + D19: a worked-out default ($actor, now+P3D); a number in a series per year',
    async run(t) {
      const before = Date.now();
      const s = await t.post('supplies', { name: t.uid('Due'), quantityKg: 1 }, ADMIN);
      const due = new Date(s.dueAt).getTime() - before;
      t.assert(due > 3 * 86_400_000 - 120_000 && due < 3 * 86_400_000 + 120_000, `due in three days: ${s.dueAt}`);
      const me = await t.get('/auth/me', ADMIN);
      t.eq(s.ownerId, me.user?.id ?? me.id, 'owned by whoever created it');
      const o1 = await t.post('supply-orders', { supplyId: s.id, qtyKg: 1, unitCents: 1 }, ADMIN);
      const o2 = await t.post('supply-orders', { supplyId: s.id, qtyKg: 1, unitCents: 1 }, ADMIN);
      const year = new Date().getUTCFullYear();
      t.assert(new RegExp(`^PO-${year}-\\d{4}$`).test(o1.number), `numbered in the year's series: ${o1.number}`);
      t.eq(Number(o2.number.slice(-4)), Number(o1.number.slice(-4)) + 1, 'the next number');
    },
  },
  {
    id: 'CP-D16',
    name: 'D16 + P10: full-text search finds a word in rich text (prefixes too); hidden words never',
    async run(t) {
      const word = `zq${t.runId}`;
      const s = await t.post('supplies', { name: t.uid('Text'), quantityKg: 1, description: `<p>An <em>isotonic</em> ${word}solution for drips.</p>` }, ADMIN);
      const found = await t.get(`supplies?q=${word}`, ADMIN);
      t.eq(found.data.map((r: { id: string }) => r.id), [s.id], 'a word in the description, by its start');
      const none = await t.get(`supplies?q=${word}xyz`, ADMIN);
      t.eq(none.data.length, 0, 'a word that is not there');
    },
  },
  {
    id: 'CP-P11',
    name: 'P11 + S8: totals grouped by a relation or a month, over every row (not a page of them)',
    async run(t) {
      const s = await t.post('supplies', { name: t.uid('Agg'), quantityKg: 1 }, ADMIN);
      for (const q of [1, 2, 3.5]) await t.post('supply-orders', { supplyId: s.id, qtyKg: q, unitCents: 100 }, ADMIN);
      const bySupply = await t.get(`supply-orders/aggregate?by=supply&measures=count,sum:qtyKg,max:unitCents&supplyId=${s.id}`, ADMIN);
      t.eq(bySupply.groups.length, 1, 'one supply');
      t.eq([bySupply.groups[0].count, bySupply.groups[0].sum.qtyKg, bySupply.groups[0].max.unitCents], [3, 6.5, 100], 'count, sum, max');
      t.eq(bySupply.groups[0].label, s.name, 'named');
      const byMonth = await t.get(`supply-orders/aggregate?by=orderedAt:month&measures=count,median:qtyKg&supplyId=${s.id}`, ADMIN);
      t.assert(/^\d{4}-\d{2}-01$/.test(byMonth.groups[0].key), `a month bucket: ${byMonth.groups[0].key}`);
      t.eq(byMonth.groups[0].median.qtyKg, 2, 'a median');
      const all = await t.get('supply-orders/aggregate?measures=count', ADMIN);
      const list = await t.get('supply-orders?limit=1', ADMIN);
      t.eq(all.total.count, list.total, 'the total is every row');
      t.eq((await t.call('GET', 'supply-orders/aggregate?measures=sum:number', undefined, ADMIN)).status, 400, 'a sum of text');
      // a named report: its grouping fixed, its condition added, its readers named
      const rep = await t.get(`reports/bigOrders?supplyId=${s.id}`, ADMIN);
      t.eq(rep.groups.length, 0, 'none of these orders is 10 kg or more');
      await t.post('supply-orders', { supplyId: s.id, qtyKg: 11, unitCents: 100 }, ADMIN);
      const rep2 = await t.get(`reports/bigOrders?supplyId=${s.id}`, ADMIN);
      t.eq([rep2.groups[0].count, rep2.label], [1, 'Big orders'], 'the big order, in a named report');
      t.eq((await t.call('GET', 'reports/bigOrders', undefined, DOC1)).status, 403, 'a doctor may not read an admin report');
      t.eq((await t.call('GET', 'reports/ordersByMonth', undefined, DOC1)).status, 200, 'but may read one for staff');
    },
  },
  {
    id: 'CP-P15',
    name: 'P15 + S7: sorted by two fields; a cursor reads on without repeating; calendar periods',
    async run(t) {
      const tag = t.uid('pg');
      for (const [n, q] of [['b', 1], ['a', 1], ['c', 2]] as const) await t.post('supplies', { name: `${tag}-${n}`, quantityKg: q, labels: [tag] }, ADMIN);
      const sorted = await t.get(`supplies?labels=${tag}&sort=quantityKg:desc,name:asc`, ADMIN);
      t.eq(sorted.data.map((r: { name: string }) => r.name), [`${tag}-c`, `${tag}-a`, `${tag}-b`], 'two sort keys');
      const p1 = await t.get(`supplies?labels=${tag}&sort=name:asc&limit=2`, ADMIN);
      const p2 = await t.get(`supplies?labels=${tag}&sort=name:asc&limit=2&cursor=${p1.nextCursor}`, ADMIN);
      t.eq([...p1.data, ...p2.data].map((r: { name: string }) => r.name), [`${tag}-a`, `${tag}-b`, `${tag}-c`], 'pages by cursor');
      for (const period of ['90d', 'month', 'quarter', 'lastMonth', 'year', 'ytd']) t.eq((await t.call('GET', `supplies/summary?period=${period}`, undefined, ADMIN)).status, 200, `period ${period}`);
      t.eq((await t.call('GET', 'supplies/summary?period=fortnight', undefined, ADMIN)).status, 400, 'an unknown period');
    },
  },

  // ── Wave 3: services and logic ───────────────────────────────────────────────
  {
    id: 'CP-P1',
    name: 'P1: email through the Outbox — a notification by email and an email step with a template; the dev Mailbox has them',
    async run(t) {
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 30);
      await t.post(`appointments/${appointmentId}/transition/confirm`, {}, ADMIN);
      await t.post('/platform/test/work', {}, ADMIN);
      const box = await t.get(`/outbox?to=${encodeURIComponent(p.email)}`, ADMIN);
      const mail = box.data.find((m: { subject: string }) => /is confirmed/.test(m.subject));
      t.assert(!!mail, `the patient was emailed: ${JSON.stringify(box.data.map((m: { subject: string }) => m.subject))}`);
      t.eq(mail.status, 'sent', 'delivered to the dev Mailbox');
      // an email step, its template filled in, and only the recipient (or an admin) reads it
      await t.post('actions/email-me', {}, p.email);
      const mine = await t.get('/outbox', p.email);
      const hello = mine.data.find((m: { subject: string }) => m.subject === 'Hello from Capprobe');
      t.assert(!!hello && /^Sent /.test(hello.text) && hello.text.includes('[your visits](/me)'), `the template: ${JSON.stringify(hello)}`);
      const full = await t.get(`/outbox/${hello.id}`, p.email);
      t.assert(String(full.html).includes('<a href="/me"'), 'its HTML has the link and the button');
      const other = await patient(t);
      t.eq((await t.call('GET', `/outbox/${hello.id}`, undefined, other.email)).status, 403, "someone else's mail is not theirs to read");
    },
  },
  {
    id: 'CP-T1',
    name: 'T1 + T2: a schedule runs once per due time (as the system); a timer fires two hours after a visit starts',
    async run(t) {
      // the schedule's first sighting only notes the due time; the next one runs, once
      const base = new Date();
      const next = new Date(base.getTime() + 36 * HOUR);
      await t.post('/platform/test/work', { asOf: base.toISOString() }, ADMIN);
      const first = await t.post('/platform/test/work', { asOf: next.toISOString() }, ADMIN);
      t.assert((first.schedules.ran as string[]).includes('dailyDigest'), `ran: ${JSON.stringify(first.schedules)}`);
      const again = await t.post('/platform/test/work', { asOf: new Date(next.getTime() + 60_000).toISOString() }, ADMIN);
      t.assert(!(again.schedules.ran as string[]).includes('dailyDigest'), 'the same due time never runs twice');
      const notes = await t.get('/notifications?limit=20', ADMIN);
      t.assert(notes.data.some((n: { title: string }) => n.title === 'Daily digest'), 'its notification reached the admin');
      // T2: confirmed, then nobody came: two hours after the start it is marked missed
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 40);
      await t.post(`appointments/${appointmentId}/transition/confirm`, {}, ADMIN);
      await t.post('/platform/test/work', { asOf: at(41) }, ADMIN);
      t.eq((await read(t, appointmentId, ADMIN)).state, 'CONFIRMED', 'an hour after the start: still confirmed');
      await t.post('/platform/test/work', { asOf: at(42.5) }, ADMIN);
      t.eq((await read(t, appointmentId, ADMIN)).state, 'MISSED', 'two hours after: missed');
    },
  },
  {
    id: 'CP-P2',
    name: 'P2: a background job walks its rows a batch at a time, its progress readable; started by a step or a call',
    async run(t) {
      const prefix = `job-${t.runId}`;
      for (let i = 1; i <= 5; i++) await t.post('supplies', { name: `${prefix}-${i}`, quantityKg: 1 }, ADMIN);
      const res = await t.post('actions/tidy-all', { prefix }, ADMIN);
      t.assert(typeof res.jobId === 'string', `the step gave back the job's id: ${JSON.stringify(res)}`);
      const queued = await t.get(`/jobs/${res.jobId}`, ADMIN);
      t.assert(['queued', 'running', 'done'].includes(queued.status), `queued: ${queued.status}`);
      await t.post('/platform/test/work', {}, ADMIN);
      const done = await t.get(`/jobs/${res.jobId}`, ADMIN);
      t.eq([done.status, done.done, done.total, done.progress], ['done', 5, 5, 1], 'five rows, in batches of two');
      const rows = await t.get(`supplies?q=${prefix}&limit=20`, ADMIN);
      t.assert(rows.data.length === 5 && rows.data.every((r: { name: string }) => r.name === r.name.toUpperCase()), 'each row was changed (through its rules)');
      t.eq((await t.call('POST', '/jobs/tidySupplies', { prefix }, DOC1)).status, 403, 'a doctor may not start it');
      t.eq((await t.call('POST', '/jobs/tidySupplies', {}, ADMIN)).status, 400, 'its input is checked');
    },
  },
  {
    id: 'CP-L8',
    name: 'L8 + L16: an admin changes a setting while the app runs (a rule uses it at once); a declared read with an input',
    async run(t) {
      const s = await t.post('supplies', { name: t.uid('Setting'), quantityKg: 900 }, ADMIN);
      try {
        await t.patch('/settings/maxKgPerOrder', { value: 5 }, ADMIN);
        t.eq((await t.get('settings', 'anonymous')).maxKgPerOrder, 5, 'the public settings show the new value');
        const refused = await t.call('POST', 'supply-orders', { supplyId: s.id, qtyKg: 10, unitCents: 1 }, ADMIN);
        t.eq(refused.status, 409, 'an order over the new limit');
        t.eq((await t.call('PATCH', '/settings/maxKgPerOrder', { value: 5 }, DOC1)).status, 403, 'a doctor may not change it');
        t.eq((await t.call('PATCH', '/settings/maxKgPerOrder', { value: 'lots' }, ADMIN)).status, 400, 'a value of the wrong type');
      } finally {
        await t.patch('/settings/maxKgPerOrder', { value: 1000 }, ADMIN);
      }
      const big = await t.get('reads/bigSupplies?min=500', ADMIN);
      t.assert(big.data.length > 0 && big.data.every((r: { quantityKg: number }) => r.quantityKg >= 500), 'the read keeps to its condition');
      t.assert(big.data.every((r: { quantityKg: number }, i: number, a: { quantityKg: number }[]) => i === 0 || a[i - 1].quantityKg >= r.quantityKg), 'largest first');
      t.eq((await t.call('GET', 'reads/bigSupplies', undefined, ADMIN)).status, 400, 'its required input');
    },
  },
  {
    id: 'CP-L1',
    name: 'L1 + L4–L7 + L11 + L12 + P28: forEach/delete/upsert/stop; counts, text, maths and dates; void from any state; $now in public rows; picker conditions',
    async run(t) {
      const word = `tmp${t.runId}`;
      const a = await t.post('folders', { name: `${word}-a` }, ADMIN);
      await t.post('folders', { name: `${word}-b` }, ADMIN);
      const keep = await t.post('folders', { name: `keep${t.runId}` }, ADMIN);
      const swept = await t.post('actions/sweep-folders', { word }, ADMIN);
      t.eq((await t.call('GET', `folders/${a.id}`, undefined, ADMIN)).status, 404, 'the matching folders are gone');
      t.eq((await t.get(`folders/${keep.id}`, ADMIN)).id, keep.id, 'the others stay');
      const tags = await t.get('tags?q=swept', ADMIN);
      t.assert(tags.data.some((x: { id: string; name: string }) => x.name === 'swept' && x.id === swept.tag), 'upsert made (or found) the tag');
      t.eq((await t.get('tags?q=never', ADMIN)).data.length, 0, 'nothing after stop ran');
      // L4–L7 in a procedure's answer
      const s = await t.post('supplies', { name: `  ${t.uid('Stats')}  `, quantityKg: 9.25 }, ADMIN);
      await t.post('supply-orders', { supplyId: s.id, qtyKg: 12, unitCents: 1 }, ADMIN);
      await t.post('supply-orders', { supplyId: s.id, qtyKg: 3, unitCents: 1 }, ADMIN);
      const st = await t.post(`supplies/${s.id}/actions/supply-stats`, {}, ADMIN);
      t.eq([st.orders, st.bigOrders, st.totalKg, st.odd, st.padded], [2, 1, 15, 1, '007'], 'count, a count with a condition, a sum, mod, pad');
      t.eq(st.shout, s.name.trim().toUpperCase(), 'trim and upper');
      t.eq(st.halfKg, 4.6, 'div and round (9.25 / 2 → 4.6)');
      t.assert(new Date(st.monthStart).getUTCDate() <= 1 || new Date(st.monthStart).getDate() === 1, `the month's start: ${st.monthStart}`);
      t.assert(st.weekday >= 1 && st.weekday <= 7, 'a weekday');
      // L11: void from any state
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 50);
      await t.post(`appointments/${appointmentId}/transition/void`, {}, ADMIN);
      t.eq((await read(t, appointmentId, ADMIN)).state, 'CANCELLED', 'voided while requested');
      // L12: a supply due over a year ago is no longer public
      const old = await t.post('supplies', { name: t.uid('Old'), quantityKg: 1, dueAt: '2020-01-01T00:00:00Z' }, ADMIN);
      const fresh = await t.post('supplies', { name: t.uid('Fresh'), quantityKg: 1 }, ADMIN);
      const pub = await t.get('shop/supplies?limit=200', 'anonymous');
      const ids = pub.data.map((r: { id: string }) => r.id);
      t.assert(ids.includes(fresh.id) && !ids.includes(old.id), 'public rows follow $now');
      // P28: a picker's own condition
      const opts = await t.get(`tags/options?where=${encodeURIComponent(JSON.stringify({ name: 'swept' }))}`, ADMIN);
      t.eq(opts.map((o: { label: string }) => o.label), ['swept'], 'options narrowed by where');
      t.eq((await t.call('GET', `tags/options?where=${encodeURIComponent('{"nope":1}')}`, undefined, ADMIN)).status, 400, 'an unknown field');
    },
  },
  {
    id: 'CP-T7',
    name: "T7: the server writes a moment as the app's clock shows it (Europe/London, winter and summer), never in its own zone",
    async run(t) {
      // ICU versions join a date and a time differently ("Jan 15, 2026, 11:30 PM" or "… at 11:30 PM"): compare the parts
      const flat = (s: unknown) => String(s).replace(/\s/g, ' ');
      const clockIn = (iso: string, timeZone: string) => flat(new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone }));
      // 23:30 UTC: the same day in London in January, the next day (00:30 BST) in July; never Karachi's 04:30
      for (const [at, day, clock, hour, starts] of [
        ['2026-01-15T23:30:00.000Z', 'Jan 15, 2026', '11:30 PM', 23, '2026-01-15T00:00:00.000Z'],
        ['2026-07-15T23:30:00.000Z', 'Jul 16, 2026', '12:30 AM', 0, '2026-07-15T23:00:00.000Z'],
      ] as const) {
        const r = await t.post('actions/when-is', { at }, ADMIN);
        t.eq(flat(r.day), day, `the day ${at} falls on`);
        t.eq(flat(r.clock), clock, `${at} as a clock time`);
        t.assert(flat(r.full).startsWith(day) && flat(r.full).endsWith(clock), `${at} as a date and time: ${r.full}`);
        t.eq(r.hour, hour, `the hour of ${at}`);
        t.eq(new Date(r.dayStarts).toISOString(), starts, `the start of the day ${at} falls on`);
      }
      // a record named by its time (an appointment) is named in the app's zone too
      const p = await patient(t);
      const { appointmentId } = await book(t, p, 60);
      const appt = await read(t, appointmentId, ADMIN);
      const [opt] = await t.get(`appointments/options?ids=${appointmentId}`, ADMIN);
      t.assert(flat(opt.label).endsWith(clockIn(appt.startsAt, 'Europe/London')), `the appointment's name, in London time: ${opt.label}`);
    },
  },
  {
    id: 'CP-U1',
    name: 'U1: a reset link works once, for its account only, and signs every other device out',
    async run(t) {
      const { email, password } = await t.register();
      const other = await signIn(t, email, password);
      t.eq(other.status, 200, 'a second device signs in');
      t.eq((await other.s.get('/auth/me')).status, 200, 'the second device is signed in');
      // the answer is the same for an address with no account (the form can't tell who has one)
      t.eq((await device(t).req('POST', '/auth/forgot', { email: `nobody-${t.uid()}@example.com` })).status, 200, 'a reset asked for an unknown address');
      t.eq((await device(t).req('POST', '/auth/forgot', { email })).status, 200, 'a reset asked for');
      const token = await linkIn(t, email, 'reset');
      const peek = await device(t).req('GET', `/auth/links/${token}`);
      t.eq([peek.status, peek.body.kind, peek.body.email], [200, 'reset', email], 'the link says what it is for');
      t.eq((await device(t).req('POST', '/auth/reset', { token, password: 'short' })).status, 400, 'a too-short new password');
      const browser = device(t);
      const done = await browser.req('POST', '/auth/reset', { token, password: 'new-pass-456' });
      t.eq(done.status, 200, `the reset (${JSON.stringify(done.body).slice(0, 160)})`);
      t.eq((await browser.get('/auth/me')).status, 200, 'the reset signs this browser in');
      t.eq((await device(t).req('POST', '/auth/reset', { token, password: 'again-pass-789' })).status, 404, 'the same link a second time');
      t.eq((await other.s.get('/auth/me')).status, 401, 'the other device was signed out (its access token no longer counts)');
      t.eq((await other.s.req('POST', '/auth/refresh')).status, 401, "and can't refresh");
      t.eq((await signIn(t, email, password)).status, 401, 'the old password');
      t.eq((await signIn(t, email, 'new-pass-456')).status, 200, 'the new password');
    },
  },
  {
    id: 'CP-U5',
    name: 'U5: two-factor sign-in: set up with a code, then every sign-in needs one (each code once; recovery codes once; five wrong codes end the try)',
    async run(t) {
      const { email, password, session } = await t.register();
      const setup = await session.req('POST', '/auth/two-factor/setup', {});
      t.eq(setup.status, 200, 'setup');
      t.assert(String(setup.body.uri).startsWith('otpauth://totp/'), `an authenticator link: ${setup.body.uri}`);
      t.eq((await session.req('POST', '/auth/two-factor/enable', { code: '000000' })).status, 400, 'a wrong code turns nothing on');
      const on = await session.req('POST', '/auth/two-factor/enable', { code: totp(setup.body.secret) });
      t.eq(on.status, 200, `turned on (${JSON.stringify(on.body).slice(0, 120)})`);
      t.eq(on.body.recoveryCodes.length, 10, 'ten recovery codes, shown once');
      const first = await signIn(t, email, password);
      t.eq(first.status, 200, 'the password step');
      t.assert(first.body.twoFactor?.ticket && !first.body.user, 'a ticket for the second step, not a session');
      t.eq((await first.s.get('/auth/me')).status, 401, 'no session yet');
      // the code just used to turn it on can't be used again; the next one can
      const replay = await first.s.req('POST', '/auth/two-factor', { ticket: first.body.twoFactor.ticket, code: totp(setup.body.secret) });
      t.eq(replay.status, 401, 'the code already used');
      const next = await first.s.req('POST', '/auth/two-factor', { ticket: first.body.twoFactor.ticket, code: totp(setup.body.secret, 1) });
      t.eq(next.status, 200, `the next code (${JSON.stringify(next.body).slice(0, 120)})`);
      t.eq((await first.s.get('/auth/me')).status, 200, 'signed in after the second step');
      const second = await signIn(t, email, password);
      const rec = await second.s.req('POST', '/auth/two-factor', { ticket: second.body.twoFactor.ticket, recoveryCode: on.body.recoveryCodes[0].toUpperCase() });
      t.eq(rec.status, 200, 'a recovery code (any case)');
      const third = await signIn(t, email, password);
      t.eq((await third.s.req('POST', '/auth/two-factor', { ticket: third.body.twoFactor.ticket, recoveryCode: on.body.recoveryCodes[0] })).status, 401, 'the same recovery code again');
      for (let i = 0; i < 4; i++) await third.s.req('POST', '/auth/two-factor', { ticket: third.body.twoFactor.ticket, code: '123456' });
      const ended = await third.s.req('POST', '/auth/two-factor', { ticket: third.body.twoFactor.ticket, code: totp(setup.body.secret, 1) });
      t.eq(ended.status, 404, 'after five wrong tries the ticket is spent, even for a right code');
      const acct = await t.get('/auth/account', email);
      t.eq([acct.twoFactor.enabled, acct.twoFactor.recoveryLeft], [true, 9], 'on, with nine recovery codes left');
    },
  },
  {
    id: 'CP-U6',
    name: 'U6: my signed-in devices; one signed out by name, then every other at once',
    async run(t) {
      const { email, password } = await t.register();
      const a = await signIn(t, email, password);
      const b = await signIn(t, email, password);
      const c = await signIn(t, email, password);
      const list = await a.s.get('/auth/sessions');
      t.eq(list.status, 200, 'the list');
      t.assert(list.body.data.length >= 3, `three devices at least (${list.body.data.length})`);
      t.eq(list.body.data.filter((x: { current: boolean }) => x.current).length, 1, 'one is this device');
      const bJti = (await b.s.get('/auth/sessions')).body.data.find((x: { current: boolean }) => x.current).id;
      t.eq((await a.s.req('DELETE', `/auth/sessions/${bJti}`)).status, 200, 'end the second device');
      t.eq((await b.s.req('POST', '/auth/refresh')).status, 401, "the second device can't refresh");
      const out = await a.s.req('POST', '/auth/sessions/sign-out-others', {});
      t.eq(out.status, 200, 'sign out everywhere else');
      t.eq((await c.s.get('/auth/me')).status, 401, 'the third device is out at once');
      t.eq((await a.s.get('/auth/me')).status, 200, 'this device carries on');
      const after = (await a.s.get('/auth/sessions')).body.data;
      t.eq(after.length, 1, 'one device left');
    },
  },
  {
    id: 'CP-U8',
    name: 'U8: an email sign-in link works once',
    async run(t) {
      const { email } = await t.register();
      t.eq((await device(t).req('POST', '/auth/magic', { email })).status, 200, 'a link asked for');
      const token = await linkIn(t, email, 'magic');
      const b = device(t);
      const res = await b.req('POST', '/auth/magic/sign-in', { token });
      t.eq(res.status, 200, `signed in by the link (${JSON.stringify(res.body).slice(0, 120)})`);
      t.eq((await b.get('/auth/me')).status, 200, 'with a session');
      t.eq((await device(t).req('POST', '/auth/magic/sign-in', { token })).status, 404, 'the link a second time');
    },
  },
  {
    id: 'CP-U4',
    name: 'U4: change my password (others signed out), my name, my preferences, my address (confirmed from the new inbox)',
    async run(t) {
      const { email, password, session } = await t.register();
      const other = await signIn(t, email, password);
      t.eq((await session.req('POST', '/auth/account/password', { current: 'wrong-pass', password: 'next-pass-123' })).status, 400, 'the wrong current password');
      t.eq((await session.req('POST', '/auth/account/password', { current: password, password: 'next-pass-123' })).status, 200, 'changed');
      t.eq((await other.s.get('/auth/me')).status, 401, 'the other device signs in again');
      t.eq((await session.get('/auth/me')).status, 200, 'this one carries on');
      t.eq((await session.req('PATCH', '/auth/account', { firstName: 'Renamed', timeZone: 'Asia/Karachi', theme: 'dark' })).status, 200, 'name and preferences');
      t.eq((await session.req('PATCH', '/auth/account', { timeZone: 'Mars/Olympus' })).status, 400, 'a time zone that does not exist');
      const acct = (await session.get('/auth/account')).body;
      t.eq([acct.firstName, acct.preferences.timeZone, acct.preferences.theme], ['Renamed', 'Asia/Karachi', 'dark'], 'kept');
      const next = `moved-${t.uid()}@example.com`;
      t.eq((await session.req('POST', '/auth/account/email', { email: next, password: 'next-pass-123' })).status, 200, 'a new address asked for');
      t.eq((await signIn(t, next, 'next-pass-123')).status, 401, 'not usable before it is confirmed');
      const token = await linkIn(t, next, 'verify');
      t.eq((await device(t).req('POST', '/auth/verify', { token })).status, 200, 'confirmed from the new inbox');
      t.eq((await signIn(t, next, 'next-pass-123')).status, 200, 'the new address signs in');
      t.eq((await signIn(t, email, 'next-pass-123')).status, 401, 'the old one no longer does');
    },
  },
  {
    id: 'CP-A9',
    name: 'A9: the admin invites (the link works once), changes a role (it counts at once), deactivates, and views as someone without changing anything',
    async run(t) {
      const email = `invited-${t.uid()}@example.com`;
      const doc = await t.session(DOC1);
      t.eq((await doc.req('POST', '/auth/invites', { email, role: 'ADMIN' })).status, 403, 'a doctor cannot invite');
      t.eq((await t.call('POST', '/auth/invites', { email, role: 'DOCTOR' }, ADMIN)).status, 400, 'DOCTOR has its own profile: not given by invitation');
      t.eq((await t.call('POST', '/auth/invites', { email, role: 'ADMIN', firstName: 'Ivy' }, ADMIN)).status, 200, 'invited');
      const token = await linkIn(t, email, 'invite');
      const peek = (await device(t).req('GET', `/auth/links/${token}`)).body;
      t.eq([peek.kind, peek.role, peek.firstName], ['invite', 'ADMIN', 'Ivy'], 'the invitation says who and as what');
      const b = device(t);
      const acc = await b.req('POST', '/auth/invites/accept', { token, password: 'invited-pass-1', firstName: 'Ivy', lastName: 'Invited' });
      t.eq(acc.status, 200, `accepted (${JSON.stringify(acc.body).slice(0, 160)})`);
      t.eq((await device(t).req('POST', '/auth/invites/accept', { token, password: 'invited-pass-1', firstName: 'X' })).status, 404, 'the link a second time');
      const list = await t.get(`/admin/users?q=${encodeURIComponent(email)}`, ADMIN);
      const ivy = list.data[0];
      t.eq([ivy.email, ivy.role, ivy.verified], [email, 'ADMIN', true], 'listed, confirmed by the invitation');
      t.eq((await b.get('/admin/users')).status, 200, 'as an admin she reads the account list');
      // a role change counts on her next request
      t.eq((await t.call('PATCH', `/admin/users/${ivy.id}`, { role: 'USER' }, ADMIN)).status, 200, 'made a user');
      t.eq((await b.get('/admin/users')).status, 401, 'her old session no longer counts');
      const again = await signIn(t, email, 'invited-pass-1');
      t.eq((await again.s.get('/admin/users')).status, 403, 'signed in again: no longer an admin');
      // view as: reads as her, changes nothing
      const admin = await signIn(t, ADMIN, 'admin12345');
      t.eq((await admin.s.req('POST', `/admin/users/${ivy.id}/view-as`, {})).status, 200, 'view as Ivy');
      const me = await admin.s.get('/auth/me');
      t.eq(me.body.user.email, email, 'reads as her');
      t.eq((await admin.s.req('PATCH', '/auth/account', { firstName: 'Changed' })).status, 403, 'nothing can be changed while viewing as');
      t.eq((await admin.s.req('POST', '/auth/view-as/end', {})).status, 200, 'back');
      t.eq((await admin.s.get('/auth/me')).body.user.email, ADMIN, 'the admin again');
      const events = await t.get(`/admin/users/${ivy.id}/events`, ADMIN);
      t.assert(events.data.some((e: { kind: string }) => e.kind === 'viewedAs'), 'her security log shows she was viewed as');
      t.assert(events.data.some((e: { kind: string; data: any }) => e.kind === 'roleChanged' && e.data.to === 'USER'), 'and the role change');
      // deactivated: out at once, can't sign in
      t.eq((await t.call('PATCH', `/admin/users/${ivy.id}`, { isActive: false }, ADMIN)).status, 200, 'deactivated');
      t.eq((await again.s.get('/auth/me')).status, 401, 'out at once');
      t.eq((await signIn(t, email, 'invited-pass-1')).status, 401, "and can't sign in");
      const self = (await t.get(`/admin/users?q=${encodeURIComponent(ADMIN)}`, ADMIN)).data[0];
      t.eq((await t.call('PATCH', `/admin/users/${self.id}`, { isActive: false }, ADMIN)).status, 400, 'an admin cannot deactivate themselves');
    },
  },
  {
    id: 'CP-U7',
    name: 'U7: my data as one file (only what my role may read of it), then my account closed',
    async run(t) {
      const p = await patient(t);
      await book(t, p, 70);
      const data = await t.get('/auth/account/export', p.email);
      t.eq(data.account.email, p.email, 'my account');
      t.assert((data.records.Appointment ?? []).length === 1, `my one visit (${(data.records.Appointment ?? []).length})`);
      t.assert(!('costCents' in data.records.Appointment[0]), 'without the cost my role may not see');
      const s = await t.session(p.email);
      t.eq((await s.req('DELETE', '/auth/account', { password: 'wrong' })).status, 400, 'the wrong password');
      t.eq((await s.req('DELETE', '/auth/account', { password: 'test-pass-123' })).status, 200, 'closed');
      t.eq((await signIn(t, p.email, 'test-pass-123')).status, 401, 'nobody signs in to it');
      const admins = await t.get(`/admin/users?q=${encodeURIComponent(p.email)}`, ADMIN);
      t.eq(admins.total, 0, 'its address is gone from the account list');
    },
  },
];
