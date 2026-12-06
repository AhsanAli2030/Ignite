// Studio (local) API helper: signs in as the seeded local admin (password in STUDIO_ADMIN_PW; see studio/api seed), then calls the API.
const API = 'http://localhost:3201/apis/v1';
export async function login() {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@studio.dev', password: process.env.STUDIO_ADMIN_PW }) });
  if (!r.ok) throw new Error('login ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const set = r.headers.getSetCookie();
  return set.map((c) => c.split(';')[0]).join('; ');
}
export async function call(cookie, method, path, body) {
  const r = await fetch(API + path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
if (import.meta.main) {
  const [method, path, body] = process.argv.slice(2);
  const cookie = await login();
  const res = await call(cookie, method || 'GET', path, body ? JSON.parse(body) : undefined);
  console.log(res.status);
  console.log(typeof res.body === 'string' ? res.body.slice(0, 4000) : JSON.stringify(res.body, null, 1).slice(0, 6000));
}
