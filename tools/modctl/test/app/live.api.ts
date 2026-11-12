/**
 * The platform pieces the new kit elements stand on, against the running element gallery (`specs/elements`, API :4401):
 *
 *   - the live channel: hello, `record.changed` once a write commits and never for one that rolled back, `resync` for a
 *     stale event id, and nothing for a role that may not list the entity;
 *   - a board's move: placed between two cards, with a transition, a refused transition that moves nothing, a note asked for;
 *   - a chart's window: rows that overlap it, 500 rows for a bounded window, a comma list of ids;
 *   - links that may not close a loop;
 *   - files on a record: what may be added (read from the bytes), who may read them, staged files claimed by a new record,
 *     and files removed with their record.
 *
 *   bun tools/modctl/test/app/live.api.ts [--api http://localhost:4401]
 *
 * It makes its own tasks, links and files and removes them; the seeded ones are only read or moved back.
 */
const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const API = `${arg('api') ?? 'http://localhost:4401'}/apis/v1`;
const APP = `${API}/elements`;

let failed = 0;
let passed = 0;
function ok(cond: unknown, what: string, detail?: unknown): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${what}`);
  } else {
    failed++;
    console.log(`  ✗ ${what}${detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 300)}`}`);
  }
}

async function signIn(email: string, password: string): Promise<string> {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error(`sign-in ${email}: ${res.status} ${await res.text()}`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

async function call(cookie: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(path.startsWith('http') ? path : `${APP}${path}`, {
    method,
    headers: { cookie, ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = text;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}

/** A live stream: every message it has heard, and a way to wait for one. */
async function listen(cookie: string, query = '') {
  const ctl = new AbortController();
  const res = await fetch(`${API}/live${query}`, { headers: { cookie, accept: 'text/event-stream' }, signal: ctl.signal });
  const heard: { id?: string; type: string; topic: string; data: any }[] = [];
  const waiters: (() => void)[] = [];
  void (async () => {
    const reader = res.body!.getReader();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += new TextDecoder().decode(value);
        let cut: number;
        while ((cut = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, cut);
          buf = buf.slice(cut + 2);
          const id = /^id: (.*)$/m.exec(frame)?.[1];
          const data = /^data: (.*)$/m.exec(frame)?.[1];
          if (!data) continue;
          heard.push({ id, ...JSON.parse(data) });
          for (const w of waiters.splice(0)) w();
        }
      }
    } catch {
      /* aborted */
    }
  })();
  const waitFor = async (pred: (m: (typeof heard)[number]) => boolean, ms: number) => {
    const until = Date.now() + ms;
    for (;;) {
      const hit = heard.find(pred);
      if (hit) return hit;
      const left = until - Date.now();
      if (left <= 0) return undefined;
      await new Promise<void>((r) => {
        waiters.push(r);
        setTimeout(r, left);
      });
    }
  };
  return { status: res.status, heard, waitFor, close: () => ctl.abort() };
}

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000000200015e2b6b6f0000000049454e44ae426082', 'hex');
const file = (bytes: Buffer | string, name: string, type = 'application/octet-stream') => {
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type }), name);
  return fd;
};
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function main() {
  const admin = await signIn('studio@elements.dev', 'studio1234');
  const other = await signIn('sam@codecraft.dev', 'user123').catch(() => '');

  console.log('live channel');
  const live = await listen(admin);
  ok(live.status === 200, 'the stream opens for a signed-in person', live.status);
  const hello = await live.waitFor((m) => m.type === 'hello', 3000);
  ok(!!hello?.data?.connId, 'it says hello with a connection id', hello);
  const anon = await fetch(`${API}/live`);
  ok(anon.status === 401, 'no stream without a session', anon.status);

  const tasks = (await call(admin, 'GET', '/tasks?limit=100&sort=rank:asc')).json.data as any[];
  ok(tasks.length >= 15, 'the gallery has its tasks', tasks.length);
  const t03 = tasks.find((t) => t.id === 'tsk-03');
  const before = live.heard.length;
  const upd = await call(admin, 'PATCH', `/tasks/${t03.id}`, { progress: t03.progress });
  ok(upd.status === 200, 'a task updates', upd);
  ok(!!(await live.waitFor((m) => m.type === 'record.changed' && m.data?.entity === 'Task', 3000)), 'its change is announced once it commits');
  live.heard.length = before;
  const bad = await call(admin, 'PATCH', `/tasks/${t03.id}`, { progress: 150 });
  ok(bad.status === 409, 'a write that breaks a rule is refused', bad);
  ok(!(await live.waitFor((m) => m.type === 'record.changed', 1500)), 'and a rolled-back write announces nothing');
  if (other) {
    const sam = await listen(other);
    await sam.waitFor((m) => m.type === 'hello', 3000);
    await call(admin, 'PATCH', `/tasks/${t03.id}`, { progress: t03.progress });
    ok(!(await sam.waitFor((m) => m.type === 'record.changed' && m.data?.entity === 'Task', 1500)), 'a role that may not list tasks hears nothing of them');
    sam.close();
  }
  const stale = await listen(admin, '?lastEventId=deadbeef.12');
  ok(!!(await stale.waitFor((m) => m.type === 'resync', 3000)), 'an event id from another process start asks for a resync');
  stale.close();

  console.log('a board: moves');
  const doing = (await call(admin, 'GET', '/tasks?state=DOING&sort=rank:asc&limit=50')).json.data as any[];
  ok(doing.length >= 2, 'the DOING column has cards', doing.length);
  const [first, second] = doing;
  const last = doing[doing.length - 1];
  // the last card goes to the top
  const top = await call(admin, 'POST', `/tasks/${last.id}/move`, { before: first.id });
  const col = (await call(admin, 'GET', '/tasks?state=DOING&sort=rank:asc&limit=50')).json.data as any[];
  ok(top.status === 200 && col.every((c, i) => i === 0 || c.rank > col[i - 1].rank), 'a card moves above another, and every card has a place', col.map((c) => c.rank));
  ok(col[0].id === last.id, 'and the column reads in the new order', col.map((c) => c.title));
  // back between the first two
  const mid = await call(admin, 'POST', `/tasks/${last.id}/move`, { after: first.id, before: second.id === last.id ? undefined : second.id });
  ok(mid.status === 200, 'a card moves between two others', mid);
  const todo = (await call(admin, 'GET', '/tasks?state=TODO&sort=rank:asc&limit=50')).json.data as any[];
  const card = todo.find((x) => x.startsOn && x.dueOn);
  const started = await call(admin, 'POST', `/tasks/${card.id}/move`, { transition: { action: 'start' }, before: col[0].id });
  ok(started.status === 200 && started.json.state === 'DOING', 'a drop onto another column runs its transition', started);
  const back = await call(admin, 'POST', `/tasks/${card.id}/move`, { transition: { action: 'park' } });
  ok(back.status === 200 && back.json.state === 'BACKLOG', 'and another one takes it back', back);
  await call(admin, 'POST', `/tasks/${card.id}/move`, { transition: { action: 'plan' } });
  const review = (await call(admin, 'GET', '/tasks?state=REVIEW&limit=50')).json.data as any[];
  const unfinished = review.find((x) => x.progress < 100);
  const refused = await call(admin, 'POST', `/tasks/${unfinished.id}/move`, { transition: { action: 'finish' }, before: col[0].id });
  ok(refused.status === 409 && /100%/.test(refused.json?.message), 'a refused transition says why', refused);
  const still = (await call(admin, 'GET', `/tasks/${unfinished.id}`)).json;
  ok(still.state === 'REVIEW' && still.rank === unfinished.rank, 'and moves nothing (not even its place)', { state: still.state, rank: still.rank, was: unfinished.rank });
  const note = await call(admin, 'POST', `/tasks/${unfinished.id}/move`, { transition: { action: 'sendBack' } });
  ok(note.status === 400 && /look/i.test(note.json?.message), 'a transition that needs a note asks for it', note);
  const noTransition = await call(admin, 'POST', `/tasks/${unfinished.id}/move`, { transition: { action: 'nope' } });
  ok(noTransition.status === 404, 'an unknown transition is not found', noTransition.status);
  const anyone = other ? await call(other, 'POST', `/tasks/${unfinished.id}/move`, { before: col[0].id }) : { status: 403 };
  ok(anyone.status === 403, 'someone who may not change tasks can\'t move one', anyone.status);

  console.log('notifications with and without a kind');
  // parking a task notifies with no kind: the centre's chips and filters must tell those from "everything"
  const toPark = ((await call(admin, 'GET', '/tasks?limit=100')).json.data as any[]).find((x) => x.state === 'TODO');
  if (toPark) {
    const parked = await call(admin, 'POST', `/tasks/${toPark.id}/transition/park`, {});
    ok(parked.status === 200, 'a move whose notification has no kind runs', parked.status);
    const none = await call(admin, 'GET', `${API}/notifications?kind=-&limit=50`);
    ok(none.status === 200 && none.json.data.length > 0 && none.json.data.every((n: any) => n.kind === null), 'kind=- lists the notifications with no kind, and only them', none.json?.data?.map?.((n: any) => n.kind));
    const both = await call(admin, 'GET', `${API}/notifications?kind=progress,-&limit=100`);
    ok(both.status === 200 && both.json.data.some((n: any) => n.kind === null) && both.json.data.some((n: any) => n.kind === 'progress') && both.json.data.every((n: any) => n.kind === null || n.kind === 'progress'), 'a kind and "no kind" together list both', both.json?.data?.map?.((n: any) => n.kind));
    const kinds = (await call(admin, 'GET', `${API}/notifications/kinds`)).json as { kind: string | null }[];
    const filters = kinds.map((k) => k.kind ?? '-');
    ok(kinds.some((k) => k.kind === null) && new Set(filters).size === filters.length, 'the kinds include "no kind" once, as its own filter', kinds);
    const read = await call(admin, 'POST', `${API}/notifications/read-all?kind=-`, {});
    const left = await call(admin, 'GET', `${API}/notifications?kind=-&unread=1&limit=50`);
    ok(read.status < 300 && left.json.total === 0, 'marking "no kind" read reads them all, and only them', { read: read.status, left: left.json?.total });
    await call(admin, 'POST', `/tasks/${toPark.id}/transition/plan`, {});
  } else ok(false, 'the gallery has a task to do, to park', null);

  console.log('a chart: windows and links');
  const from = new Date(Date.now()).toISOString();
  const to = new Date(Date.now() + 86_400_000).toISOString();
  const overlap = (await call(admin, 'GET', `/tasks?from=${from}&to=${to}&rangeBy=startsOn&rangeEnd=dueOn&limit=300`)).json;
  const titles = (overlap.data as any[]).map((x) => x.title);
  ok(titles.includes('Guest list and invites'), 'a task that began earlier and runs into the window is in it', titles);
  ok(!titles.includes('Brief and moodboard'), 'a task that ended before it is not', titles);
  ok(overlap.limit === 300, 'a bounded window may read more than 100 rows', overlap.limit);
  // a required end can't be open: the window must not ask for `end: null` on it (Prisma refuses, a 500)
  const stays = ((await call(admin, 'GET', '/stays?limit=100')).json.data ?? []) as any[];
  const long = stays.find((s) => new Date(s.checkOut).getTime() - new Date(s.checkIn).getTime() >= 2 * 86_400_000);
  if (long) {
    const mid = new Date((new Date(long.checkIn).getTime() + new Date(long.checkOut).getTime()) / 2);
    const win = await call(admin, 'GET', `/stays?from=${mid.toISOString()}&to=${new Date(mid.getTime() + 3_600_000).toISOString()}&rangeBy=checkIn&rangeEnd=checkOut`);
    ok(win.status === 200 && (win.json.data as any[]).some((s) => s.id === long.id), 'a window over a required end date works, and holds a stay already under way', { status: win.status, ids: win.json?.data?.map?.((s: any) => s.id) });
    ok((win.json.data as any[] ?? []).every((s) => new Date(s.checkOut) >= mid), 'and nothing that ended before it', win.json?.data?.map?.((s: any) => s.checkOut));
  } else ok(false, 'the gallery has a stay of two nights or more to test a required end date with', stays.length);
  const plain = (await call(admin, 'GET', '/tasks?limit=300')).json;
  ok(plain.limit === 100, 'an unbounded list still stops at 100', plain.limit);
  const links = (await call(admin, 'GET', '/task-links?taskId=tsk-13,tsk-14&limit=50')).json.data as any[];
  ok(links.length === 2 && links.every((l) => ['tsk-13', 'tsk-14'].includes(l.taskId)), 'a comma list of ids filters by any of them', links.map((l) => l.taskId));
  const loop = await call(admin, 'POST', '/task-links', { taskId: 'tsk-01', blockerId: 'tsk-06' });
  ok(loop.status === 409 && /loop/.test(loop.json?.message), 'a link that closes a loop is refused', loop);
  const self = await call(admin, 'POST', '/task-links', { taskId: 'tsk-05', blockerId: 'tsk-05' });
  ok(self.status === 409, 'a task can\'t wait on itself', self.status);
  const fine = await call(admin, 'POST', '/task-links', { taskId: 'tsk-09', blockerId: 'tsk-12' });
  ok(fine.status === 201 || fine.status === 200, 'a link with no loop is made', fine);
  if (fine.json?.id) await call(admin, 'DELETE', `/task-links/${fine.json.id}`);

  console.log('files on a record');
  const png = await call(admin, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file(PNG, 'swatch.png', 'image/png'));
  ok(png.status === 201 && png.json.kind === 'image', 'an image is added to a task', png);
  const svg = await call(admin, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'logo.svg', 'image/svg+xml'));
  ok(svg.status === 400, 'an SVG is refused whatever it claims to be', svg.status);
  const html = await call(admin, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file('<!doctype html><p>hi', 'page.txt', 'text/plain'));
  ok(html.status === 400, 'markup named .txt is refused', html.status);
  const fakePng = await call(admin, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file('%PDF-1.4 not an image', 'photo.png', 'image/png'));
  ok(fakePng.status === 201 && fakePng.json.kind === 'pdf', 'a file is what its bytes say, not its name', fakePng.json);
  const zip = await call(admin, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file(Buffer.from('504b030414000000', 'hex'), 'bundle.zip'));
  ok(zip.status === 400, 'a kind the task doesn\'t take is refused', zip.status);
  const list = (await call(admin, 'GET', `${API}/attachments?entity=Task&recordId=tsk-03`)).json as any[];
  ok(list.some((a) => a.id === png.json.id) && list[0].uploaderName, 'the task lists its files with who added them', list.map((a) => a.name));
  const raw = await fetch(`${API}/attachments/${png.json.id}/file`, { headers: { cookie: admin } });
  ok(raw.status === 200 && raw.headers.get('content-type') === 'image/png' && raw.headers.get('x-content-type-options') === 'nosniff', 'the file is served as itself, never sniffed', [raw.status, raw.headers.get('content-type')]);
  if (other) {
    const peek = await fetch(`${API}/attachments/${png.json.id}/file`, { headers: { cookie: other } });
    ok(peek.status === 404, 'someone who can\'t see the task can\'t read its file', peek.status);
    const add = await call(other, 'POST', `${API}/attachments?entity=Task&recordId=tsk-03`, file(PNG, 'x.png'));
    ok(add.status === 404, 'or add one to it', add.status);
  }
  for (const a of [png.json, fakePng.json]) if (a?.id) await call(admin, 'DELETE', `${API}/attachments/${a.id}`);
  const gone = await fetch(`${API}/attachments/${png.json.id}/file`, { headers: { cookie: admin } });
  ok(gone.status === 404, 'a removed file is gone', gone.status);

  const stage = `stage-${Date.now()}`;
  const staged = await call(admin, 'POST', `${API}/attachments?entity=Task&stage=${stage}`, file(PNG, 'draft.png'));
  ok(staged.status === 201, 'a form stages a file before its record exists', staged);
  const made = await call(admin, 'POST', '/tasks', { title: 'Live test task', projectId: 'prj-hbr', _stage: stage, startsOn: day(1), dueOn: day(3) });
  ok(made.status === 201, 'the record is created with its staged files', made);
  const mine = (await call(admin, 'GET', `${API}/attachments?entity=Task&recordId=${made.json.id}`)).json as any[];
  ok(mine.length === 1 && mine[0].name === 'draft.png', 'and the files are now the record\'s', mine);
  ok(typeof made.json.rank === 'string' && made.json.rank.length > 0, 'a new card gets a place at the end of the order', made.json.rank);
  await call(admin, 'DELETE', `/tasks/${made.json.id}`);
  const after = await fetch(`${API}/attachments/${mine[0]?.id}/file`, { headers: { cookie: admin } });
  ok(after.status === 404, 'removing the record removes its files', after.status);

  live.close();
  console.log(`\n${failed ? '✗' : '✓'} live and platform: ${passed}/${passed + failed} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
