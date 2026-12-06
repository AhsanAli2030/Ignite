import { browser, as, api, API, users } from './app.mjs';
const A = await as('janetachterberg'); const plans = (await api(A, 'GET', '/opsgrade/plans?limit=10')).body.data;
const N = await as('alinavarga');
const b0 = (await api(N, 'GET', '/opsgrade/payments?limit=1')).body.total;
const out = await N.evaluate(async ([Api, plan]) => { const go = () => fetch(Api + '/opsgrade/actions/buy-plan', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'Idempotency-Key': 'qa-key-777' }, body: JSON.stringify({ plan, cardLast4: '4242' }) }).then(async (r) => r.status + ' ' + (await r.text()).slice(0, 60)); return Promise.all([go(), go(), go()]); }, [API, plans[0].id]);
console.log('with the same key, three at once →', JSON.stringify(out), '| payments', b0, '→', (await api(N, 'GET', '/opsgrade/payments?limit=1')).body.total);
await browser.close();
