/**
 * Chat and calls against the running element gallery (`specs/elements`, API :4401, `backend.chat` on):
 *
 *   - a conversation is its members': anyone else gets 404, its files too;
 *   - a message sent twice with the same clientId is kept once; unread counts; reading;
 *   - groups (who may start one, who may be in it), replies, reactions, edits (own, for a while), removal;
 *   - a record's chat: staff who may see the record join it;
 *   - the live channel tells members, and only members;
 *   - calls: a ring reaches the others, answering makes it active, signals reach the exact tab, hanging up records the
 *     call in the conversation, declining a direct call ends it, a fifth person is refused.
 *
 *   bun tools/modctl/test/app/chat.api.ts [--api http://localhost:4401]
 *
 * The conversations it makes stay (they are the gallery's demo conversations).
 */
const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const API = `${arg('api') ?? 'http://localhost:4401'}/apis/v1`;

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

interface Who {
  cookie: string;
  id: string;
  name: string;
}
async function signIn(email: string): Promise<Who> {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'studio1234' }) });
  if (!res.ok) throw new Error(`sign-in ${email}: ${res.status}`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const me = await (await fetch(`${API}/auth/me`, { headers: { cookie } })).json();
  const u = me.user ?? me;
  return { cookie, id: u.id, name: `${u.firstName} ${u.lastName}` };
}
async function call(w: Who, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${API}${path}`, { method, headers: { cookie: w.cookie, ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
  const text = await res.text();
  let json: any = text;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}
async function listen(w: Who) {
  const ctl = new AbortController();
  const res = await fetch(`${API}/live`, { headers: { cookie: w.cookie }, signal: ctl.signal });
  const heard: { type: string; topic: string; data: any }[] = [];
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
          const data = /^data: (.*)$/m.exec(buf.slice(0, cut))?.[1];
          buf = buf.slice(cut + 2);
          if (data) heard.push(JSON.parse(data));
          for (const f of waiters.splice(0)) f();
        }
      }
    } catch {
      /* closed */
    }
  })();
  const waitFor = async (pred: (m: (typeof heard)[number]) => boolean, ms = 3000) => {
    const until = Date.now() + ms;
    for (;;) {
      const hit = heard.find(pred);
      if (hit) return hit;
      const left = until - Date.now();
      if (left <= 0) return undefined;
      await new Promise<void>((r) => (waiters.push(r), setTimeout(r, left)));
    }
  };
  const hello = await waitFor((m) => m.type === 'hello');
  return { heard, waitFor, connId: hello?.data?.connId as string, close: () => ctl.abort() };
}

async function main() {
  const [noor, lena, sam, iris] = await Promise.all(['studio@elements.dev', 'lena@elements.dev', 'sam@elements.dev', 'iris@elements.dev'].map(signIn));

  console.log('direct conversations');
  const lenaLive = await listen(lena);
  const samLive = await listen(sam);
  const people = (await call(noor, 'GET', '/chat/people')).json as any[];
  ok(people.some((p) => p.id === lena.id) && !people.some((p) => p.id === noor.id), 'the directory lists who you may talk to, not you', people.map((p) => p.name));
  const dm = await call(noor, 'POST', '/chat/conversations', { kind: 'direct', userId: lena.id });
  ok(dm.status === 201 && dm.json.id, 'a direct conversation starts', dm);
  const again = await call(lena, 'POST', '/chat/conversations', { kind: 'direct', userId: noor.id });
  ok(again.json.id === dm.json.id, 'there is one per pair, whoever starts it', again.json);
  const clientId = `t${Date.now()}`;
  const first = await call(noor, 'POST', `/chat/conversations/${dm.json.id}/messages`, { body: 'Morning! Are the signage proofs back from the printer?', clientId });
  const twice = await call(noor, 'POST', `/chat/conversations/${dm.json.id}/messages`, { body: 'Morning! Are the signage proofs back from the printer?', clientId });
  ok(first.status === 201 && twice.json.id === first.json.id && twice.json.repeated, 'a message sent twice (a retry) is kept once', twice.json);
  ok(!!(await lenaLive.waitFor((m) => m.type === 'chat.message' && m.data?.conversationId === dm.json.id)), 'the other member hears of it live');
  ok(!(await samLive.waitFor((m) => m.topic === `chat:${dm.json.id}`, 800)), 'and nobody else does');
  const unread = (await call(lena, 'GET', '/chat/unread')).json;
  ok((unread.byConversation?.[dm.json.id] ?? 0) >= 1, 'it counts as unread for her', unread);
  const peek = await call(sam, 'GET', `/chat/conversations/${dm.json.id}/messages`);
  ok(peek.status === 404, 'someone else can\'t read it', peek.status);
  const butt = await call(sam, 'POST', `/chat/conversations/${dm.json.id}/messages`, { body: 'hi', clientId: 'x1' });
  ok(butt.status === 404, 'or write into it', butt.status);
  await call(lena, 'POST', `/chat/conversations/${dm.json.id}/read`, {});
  ok(((await call(lena, 'GET', '/chat/unread')).json.byConversation?.[dm.json.id] ?? 0) === 0, 'reading clears it');
  const replied = await call(lena, 'POST', `/chat/conversations/${dm.json.id}/messages`, { body: 'Yes, this morning. The A1 poster is cropped though; I sent it back.', replyTo: first.json.id, clientId: `t${Date.now()}b` });
  const thread = (await call(noor, 'GET', `/chat/conversations/${dm.json.id}/messages`)).json;
  const r = thread.data.find((m: any) => m.id === replied.json.id);
  ok(r?.replyTo?.id === first.json.id && r.replyTo.senderName, 'a reply carries what it answers', r?.replyTo);
  const react = await call(noor, 'PUT', `/chat/messages/${replied.json.id}/reactions/${encodeURIComponent('👍')}`);
  const reacted = (await call(lena, 'GET', `/chat/conversations/${dm.json.id}/messages`)).json.data.find((m: any) => m.id === replied.json.id);
  ok(react.status === 200 && reacted.reactions[0]?.emoji === '👍' && reacted.reactions[0].count === 1, 'a reaction shows to both', reacted?.reactions);
  const bogus = await call(noor, 'PUT', `/chat/messages/${replied.json.id}/reactions/${encodeURIComponent('<b>')}`);
  ok(bogus.status === 400, 'a reaction is an emoji, nothing else', bogus.status);
  const notMine = await call(noor, 'PATCH', `/chat/messages/${replied.json.id}`, { body: 'changed' });
  ok(notMine.status === 403, 'nobody edits another\'s message', notMine.status);
  const edited = await call(lena, 'PATCH', `/chat/messages/${replied.json.id}`, { body: 'Yes, this morning. The A1 poster is cropped, so I sent it back for the full margin.' });
  ok(edited.status === 200, 'the writer can edit it', edited);

  console.log('groups');
  const group = await call(noor, 'POST', '/chat/conversations', { kind: 'group', title: 'Harbour launch crew', userIds: [lena.id, sam.id] });
  ok(group.status === 201, 'a group starts', group);
  await call(sam, 'POST', `/chat/conversations/${group.json.id}/messages`, { body: 'Venue confirmed the terrace for the 23rd. Load-in from 2pm.', clientId: `g${Date.now()}` });
  await call(lena, 'POST', `/chat/conversations/${group.json.id}/messages`, { body: '120 RSVPs so far. I\'ll send the final list on Friday.', clientId: `g${Date.now()}b` });
  const out = await call(iris, 'GET', `/chat/conversations/${group.json.id}`);
  ok(out.status === 404, 'someone outside the group can\'t see it', out.status);
  const tooMany = await call(noor, 'POST', '/chat/conversations', { kind: 'group', userIds: ['nobody-1'] });
  ok(tooMany.status === 400, 'a group of people you can\'t reach is refused', tooMany.status);

  console.log('a record\'s chat');
  const rec = await call(noor, 'POST', '/chat/records/Task/tsk-03');
  ok(rec.status === 200 && rec.json.id, 'staff who may see the task join its chat', rec);
  await call(noor, 'POST', `/chat/conversations/${rec.json.id}/messages`, { body: 'Guest list is at 120. Can we cap the plus-ones at one each?', clientId: `r${Date.now()}` });
  const lenaRec = await call(lena, 'POST', '/chat/records/Task/tsk-03');
  ok(lenaRec.json.id === rec.json.id, 'everyone on it reaches the same conversation', lenaRec.json);
  const detail = (await call(noor, 'GET', `/chat/conversations/${rec.json.id}`)).json;
  ok(detail.kind === 'RECORD' && /Guest list/.test(detail.title ?? ''), 'it is named after the task', detail.title);
  const nothing = await call(noor, 'POST', '/chat/records/Place/whatever');
  ok(nothing.status === 404, 'an entity with no chat has none', nothing.status);

  console.log('files in a conversation');
  const fd = new FormData();
  fd.append('file', new Blob(['%PDF-1.4 run sheet'], { type: 'application/pdf' }), 'run-sheet.pdf');
  const up = await call(noor, 'POST', `/attachments?chat=${group.json.id}`, fd);
  ok(up.status === 201, 'a file is staged for the conversation', up);
  const strangerUp = await call(iris, 'POST', `/attachments?chat=${group.json.id}`, (() => { const f = new FormData(); f.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'x.pdf'); return f; })());
  ok(strangerUp.status === 404, 'someone outside can\'t send one into it', strangerUp.status);
  const withFile = await call(noor, 'POST', `/chat/conversations/${group.json.id}/messages`, { body: 'Run sheet for the night.', attachmentIds: [up.json.id], clientId: `f${Date.now()}` });
  ok(withFile.status === 201, 'and sent with a message', withFile);
  const seen = (await call(sam, 'GET', `/chat/conversations/${group.json.id}/messages`)).json.data.find((m: any) => m.id === withFile.json.id);
  ok(seen?.files?.[0]?.name === 'run-sheet.pdf', 'members see the file on it', seen?.files);
  const fileFor = async (w: Who) => (await fetch(`${API}/attachments/${up.json.id}/file`, { headers: { cookie: w.cookie } })).status;
  ok((await fileFor(sam)) === 200 && (await fileFor(iris)) === 404, 'members can read the file; others can\'t');

  console.log('calls');
  const noorLive = await listen(noor);
  const start = await call(noor, 'POST', `/chat/conversations/${dm.json.id}/call`, { video: true, connId: noorLive.connId });
  ok(start.status === 200 && start.json.state === 'ringing' && Array.isArray(start.json.ice), 'a call starts ringing, with how to reach each other', start.json?.state);
  ok(!!(await lenaLive.waitFor((m) => m.type === 'call.ring' && m.data?.callId === start.json.callId)), 'the other side is rung');
  const stolen = await call(sam, 'POST', `/chat/calls/${start.json.callId}/join`, { connId: samLive.connId });
  ok(stolen.status === 404, 'someone outside the conversation can\'t join', stolen.status);
  const notMyTab = await call(lena, 'POST', `/chat/calls/${start.json.callId}/join`, { connId: noorLive.connId });
  ok(notMyTab.status === 403, 'nobody joins with another person\'s tab', notMyTab.status);
  const join = await call(lena, 'POST', `/chat/calls/${start.json.callId}/join`, { connId: lenaLive.connId });
  ok(join.status === 200 && join.json.state === 'active' && join.json.seats.length === 2, 'answering makes it active', join.json?.state);
  const sig = await call(lena, 'POST', `/chat/calls/${start.json.callId}/signal`, { from: lenaLive.connId, to: noorLive.connId, description: { type: 'offer', sdp: 'v=0' } });
  ok(sig.status === 200, 'a signal is accepted', sig);
  ok(!!(await noorLive.waitFor((m) => m.type === 'call.signal' && m.data?.from === lenaLive.connId)), 'and reaches that exact tab');
  ok(!samLive.heard.some((m) => m.type === 'call.signal'), 'nobody else hears it');
  await new Promise((r) => setTimeout(r, 1200));
  await call(lena, 'POST', `/chat/calls/${start.json.callId}/leave`, { connId: lenaLive.connId });
  const ended = await noorLive.waitFor((m) => m.type === 'call.state' && m.data?.callId === start.json.callId && m.data?.state === 'ended');
  ok(!!ended, 'when one of two leaves, the call ends');
  const callMsg = (await call(noor, 'GET', `/chat/conversations/${dm.json.id}/messages`)).json.data.find((m: any) => m.id === start.json.callId);
  ok(callMsg?.kind === 'CALL' && /Video call · 0:0\d/.test(callMsg.body), 'the call is in the conversation with how long it took', callMsg?.body);
  const ring2 = await call(noor, 'POST', `/chat/conversations/${dm.json.id}/call`, { video: false, connId: noorLive.connId });
  await call(lena, 'POST', `/chat/calls/${ring2.json.callId}/decline`);
  ok(!!(await noorLive.waitFor((m) => m.type === 'call.state' && m.data?.callId === ring2.json.callId && m.data?.state === 'declined')), 'a direct call declined is over');
  // four seats: noor, lena, sam and a second tab of noor's; a fifth (iris's not in the group, so a second tab of lena's) is refused
  const gcall = await call(noor, 'POST', `/chat/conversations/${group.json.id}/call`, { video: true, connId: noorLive.connId });
  const lena2 = await listen(lena);
  const noor2 = await listen(noor);
  const seats = [await call(lena, 'POST', `/chat/calls/${gcall.json.callId}/join`, { connId: lenaLive.connId }), await call(sam, 'POST', `/chat/calls/${gcall.json.callId}/join`, { connId: samLive.connId }), await call(noor, 'POST', `/chat/calls/${gcall.json.callId}/join`, { connId: noor2.connId })];
  ok(seats.every((s) => s.status === 200) && seats[2].json.seats.length === 4, 'four people fit in a call', seats.map((s) => s.status));
  const fifth = await call(lena, 'POST', `/chat/calls/${gcall.json.callId}/join`, { connId: lena2.connId });
  ok(fifth.status === 409, 'a fifth is refused', fifth.status);
  for (const [w, c] of [[noor, noorLive.connId], [lena, lenaLive.connId], [sam, samLive.connId], [noor, noor2.connId]] as const) await call(w, 'POST', `/chat/calls/${gcall.json.callId}/leave`, { connId: c });

  for (const l of [lenaLive, samLive, noorLive, lena2, noor2]) l.close();
  console.log(`\n${failed ? '✗' : '✓'} chat and calls: ${passed}/${passed + failed} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
