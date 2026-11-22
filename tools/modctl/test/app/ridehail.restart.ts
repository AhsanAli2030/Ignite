/**
 * Restarting the API in the middle of matching loses nothing: the engine keeps its work in the database. An offer is made,
 * the API is restarted, and matching carries on with the next driver once that offer has run out.
 *
 *   bun test/app/ridehail.restart.ts [--api=URL]
 *
 * Needs the app running in dev mode (`bun --cwd gen-projects/ridehail dev`), which restarts its API when a source file is touched.
 */
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { ok, Session, waitForHttp } from '../../src/app/client';

const API = `${process.argv.find((a) => a.startsWith('--api='))?.slice(6) ?? 'http://localhost:4801'}/apis/v1`;
const APP = '/ridehail';
const stamp = Date.now().toString(36);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Nowhere near the seeded drivers. */
const AT = { lat: 57.1, lng: -2.1 };

const admin = new Session(API);
await admin.login('admin@farelane.dev', 'admin12345');
const standard = ok(await new Session(API).get(`${APP}/shop/ride-types/standard`), 'ride type') as { id: string };

async function signUp(kind: string, extra: object) {
  const s = new Session(API);
  const email = `${kind}.${stamp}.${Math.random().toString(36).slice(2, 6)}@example.com`;
  ok(await s.post(`${APP}/account/register${kind === 'driver' ? '/driver-signup' : ''}`, { email, password: 'test-pass-123', name: 'Test', phone: '+44 1', ...extra }), `sign up ${kind}`);
  return s;
}
async function driverOnline(dlat: number) {
  const s = await signUp('driver', { vehicleModel: 'Car', vehicleColour: 'Red', plate: 'AB1' });
  const me = ok(await s.get(`${APP}/me/driver`), 'me') as { id: string };
  ok(await admin.post(`${APP}/drivers/${me.id}/transition/approve`, { input: { rideType: standard.id } }), 'approve');
  ok(await s.post(`${APP}/drivers/${me.id}/transition/goOnline`, {}), 'online');
  const place = () => s.post(`${APP}/dispatch/position`, { lat: AT.lat + dlat, lng: AT.lng, heading: 0 });
  ok(await place(), 'position');
  return { s, place };
}
const pendingFor = async (s: Session) => (ok(await s.get(`${APP}/offers?state=PENDING&limit=5`), 'offers') as { total: number }).total;

const first = await driverOnline(0.001);
const second = await driverOnline(0.002);
const third = await driverOnline(0.003);
const rider = await signUp('rider', {});
ok(await rider.post(`${APP}/actions/request-ride`, { rideType: standard.id, pickupAddress: 'A', pickupLat: Math.round(AT.lat * 1e6), pickupLng: Math.round(AT.lng * 1e6), dropoffAddress: 'B', dropoffLat: Math.round((AT.lat + 0.02) * 1e6), dropoffLng: Math.round(AT.lng * 1e6) }), 'request');

for (let i = 0; i < 12 && !(await pendingFor(first.s)); i++) await sleep(500);
if (!(await pendingFor(first.s))) throw new Error('no offer was made before the restart');
console.log('  ✓ an offer is waiting for the nearest drivers');

// a source file touched: the dev server restarts the API process
const main = join(REPO, 'gen-projects', 'ridehail', 'api', 'src', 'main.ts');
const now = new Date();
utimesSync(main, now, now);
await sleep(3000);
await waitForHttp(`${API}/health`, 90_000);
console.log('  ✓ the API restarted');

// the third driver's turn comes when the first offers run out, with nothing in memory to say so
let reached = false;
for (let i = 0; i < 40 && !reached; i++) {
  await Promise.all([first.place(), second.place(), third.place()]);
  reached = (await pendingFor(third.s)) > 0;
  if (!reached) await sleep(1000);
}
if (!reached) throw new Error('matching did not continue after the restart');
console.log('  ✓ matching carried on after the restart: the next driver was offered the ride');
process.exit(0);
