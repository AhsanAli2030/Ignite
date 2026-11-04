/**
 * The explorer's guard: a loopback forward proxy on node:net. Chrome and Bun fetch both go through it.
 *
 *  - CONNECT host:port  → decide → tunnel to the checked IP.
 *  - absolute-form HTTP → decide → one request per client socket: rewritten to origin form with Connection: close on both
 *    sides, because Chrome reuses a proxy socket across hosts; the guard must see every request, not just the first.
 *  - Every refusal is recorded (`refused`), because a plain-HTTP refusal otherwise looks like the site's own 403.
 *  - Refusal marker on plain HTTP: `x-studio-guard: refused`.
 */
import net from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';
import { canonHost, classify, dialable, localName } from 'studio-shared';

export type GuardEvent = { at: number; verdict: 'pass' | 'refuse' | 'fail'; via: 'CONNECT' | 'HTTP'; host: string; port: number; ip?: string; why?: string; target: string };

export type GuardOptions = {
  /** `host:port` pairs exempt from the address rule (local fixtures, never production). */
  allow?: string[];
  /** Analytics and the like: refused without a lookup. */
  blockedHost?: (host: string) => boolean;
  lookup?: (host: string) => Promise<{ address: string; family: number }[]>;
  lookupTimeoutMs?: number;
  connectTimeoutMs?: number;
  log?: (line: string) => void;
};

const HOP = new Set(['connection', 'proxy-connection', 'keep-alive', 'proxy-authorization', 'proxy-authenticate', 'te', 'trailer', 'upgrade', 'host']);
const MAX_HEAD = 64 * 1024;

const raceTimeout = <T>(p: Promise<T>, ms: number, what: string) =>
  new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${what} timed out after ${ms} ms`)), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });

/** host:port from a CONNECT authority, IPv6 brackets respected. */
export function splitAuthority(a: string): { host: string; port: number } | null {
  const m = /^(\[[^\]]+\]|[^:]+):(\d{1,5})$/.exec(a);
  return m && Number(m[2]) > 0 && Number(m[2]) < 65536 ? { host: m[1], port: Number(m[2]) } : null;
}

export async function startGuard(o: GuardOptions = {}) {
  const allow = new Set((o.allow ?? []).map((x) => x.toLowerCase()));
  const lookup = o.lookup ?? ((h: string) => dnsLookup(h, { all: true }));
  const lookupMs = o.lookupTimeoutMs ?? 5000;
  const connectMs = o.connectTimeoutMs ?? 8000;
  const events: GuardEvent[] = [];
  const live = new Set<net.Socket>();

  type Decision = { ok: true; ips: string[]; host: string } | { ok: false; why: string; host: string; unresolved?: boolean };

  async function decide(rawHost: string, port: number): Promise<Decision> {
    const c = canonHost(rawHost);
    if (!c) return { ok: false, why: 'not a host', host: rawHost };
    if (o.blockedHost?.(c.host)) return { ok: false, why: 'blocked host', host: c.host };
    const allowed = allow.has(`${c.host}:${port}`);
    if (c.ip) {
      const k = classify(c.ip);
      if (k !== 'public' && !allowed) return { ok: false, why: k, host: c.host };
      return { ok: true, ips: [dialable(c.ip)], host: c.host };
    }
    if (localName(c.host) && !allowed) return { ok: false, why: 'local name', host: c.host };
    let answers: { address: string; family: number }[];
    try {
      answers = await raceTimeout(lookup(c.host), lookupMs, 'lookup');
    } catch (e) {
      return { ok: false, why: `lookup: ${(e as Error).message}`, host: c.host, unresolved: true };
    }
    if (!answers.length) return { ok: false, why: 'no address', host: c.host, unresolved: true };
    if (!allowed) {
      const bad = answers.find((a) => classify(a.address) !== 'public');
      if (bad) return { ok: false, why: `${classify(bad.address)} (${bad.address})`, host: c.host };
    }
    return { ok: true, ips: answers.map((a) => dialable(a.address)), host: c.host };
  }

  /** The first checked address that answers. Never a name: nothing is looked up again after the check. */
  function dial(ips: string[], port: number): Promise<{ sock: net.Socket; ip: string } | { error: string }> {
    return new Promise((resolve) => {
      let i = 0;
      let last = 'no address';
      const next = () => {
        if (i >= ips.length) return resolve({ error: last });
        const ip = ips[i++];
        const sock = net.connect({ host: ip, port, allowHalfOpen: true });
        const t = setTimeout(() => { last = `connect ${ip} timed out`; sock.destroy(); cleanup(); next(); }, connectMs);
        const cleanup = () => { clearTimeout(t); sock.removeAllListeners('connect'); sock.removeAllListeners('error'); };
        sock.once('connect', () => { cleanup(); resolve({ sock, ip }); });
        sock.once('error', (e) => { last = `${ip}: ${(e as NodeJS.ErrnoException).code ?? e.message}`; cleanup(); next(); });
      };
      next();
    });
  }

  const say = (e: Omit<GuardEvent, 'at'>) => {
    const ev = { at: Date.now(), ...e };
    events.push(ev);
    o.log?.(`${e.verdict.padEnd(6)} ${e.via.padEnd(7)} ${e.target}${e.ip ? ` → ${e.ip}` : ''}${e.why ? ` (${e.why})` : ''}`);
  };

  const answer = (client: net.Socket, status: string, marker: string) => {
    const body = `${status}\n`;
    client.end(`HTTP/1.1 ${status}\r\nContent-Type: text/plain\r\nContent-Length: ${body.length}\r\nConnection: close\r\nProxy-Connection: close\r\nx-studio-guard: ${marker}\r\n\r\n${body}`);
  };

  async function onConnect(client: net.Socket, target: string, rest: Buffer) {
    const a = splitAuthority(target);
    if (!a) { say({ verdict: 'refuse', via: 'CONNECT', host: target, port: 0, why: 'bad authority', target }); return answer(client, '400 Bad Request', 'refused'); }
    const d = await decide(a.host, a.port);
    if (!d.ok) {
      say({ verdict: 'refuse', via: 'CONNECT', host: d.host, port: a.port, why: d.why, target });
      return answer(client, d.unresolved ? '502 Bad Gateway' : '403 Forbidden', d.unresolved ? 'unresolved' : 'refused');
    }
    const up = await dial(d.ips, a.port);
    if ('error' in up) {
      say({ verdict: 'fail', via: 'CONNECT', host: d.host, port: a.port, why: up.error, target });
      return answer(client, '502 Bad Gateway', 'unreachable');
    }
    say({ verdict: 'pass', via: 'CONNECT', host: d.host, port: a.port, ip: up.ip, target });
    tune(up.sock);
    client.write('HTTP/1.1 200 Connection established\r\n\r\n');
    if (rest.length) up.sock.write(rest);
    pipeBoth(client, up.sock);
  }

  function tune(s: net.Socket) {
    live.add(s);
    s.once('close', () => live.delete(s));
    s.setNoDelay?.(true);
  }

  /** A tunnel. One side gone takes the other with it: a paused pipe never notices on its own, so an abort would leak the upstream. */
  function pipeBoth(a: net.Socket, b: net.Socket) {
    const down = () => { a.destroy(); b.destroy(); };
    a.on('error', down);
    b.on('error', down);
    a.on('close', down);
    b.on('close', down);
    // browsers don't half-close a tunnel; give an honest close a moment, then drop both
    const soon = () => { setTimeout(down, 2000).unref?.(); };
    a.on('end', soon);
    b.on('end', soon);
    a.pipe(b);
    b.pipe(a);
  }

  async function onHttp(client: net.Socket, method: string, target: string, headerLines: string[], rest: Buffer) {
    let url: URL;
    try {
      url = new URL(target);
    } catch {
      say({ verdict: 'refuse', via: 'HTTP', host: target, port: 0, why: 'not absolute-form', target });
      return answer(client, '400 Bad Request', 'refused');
    }
    if (url.protocol !== 'http:') {
      say({ verdict: 'refuse', via: 'HTTP', host: url.hostname, port: 0, why: `scheme ${url.protocol}`, target });
      return answer(client, '400 Bad Request', 'refused');
    }
    const port = Number(url.port || 80);
    const d = await decide(url.hostname, port);
    if (!d.ok) {
      say({ verdict: 'refuse', via: 'HTTP', host: d.host, port, why: d.why, target });
      return answer(client, d.unresolved ? '502 Bad Gateway' : '403 Forbidden', d.unresolved ? 'unresolved' : 'refused');
    }
    const headers = new Map<string, string>();
    for (const l of headerLines) {
      const i = l.indexOf(':');
      if (i > 0) headers.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
    }
    if (headers.has('transfer-encoding')) {
      say({ verdict: 'refuse', via: 'HTTP', host: d.host, port, why: 'chunked request', target });
      return answer(client, '411 Length Required', 'refused');
    }
    let remaining = Number(headers.get('content-length') ?? 0) || 0;
    const up = await dial(d.ips, port);
    if ('error' in up) {
      say({ verdict: 'fail', via: 'HTTP', host: d.host, port, why: up.error, target });
      return answer(client, '502 Bad Gateway', 'unreachable');
    }
    say({ verdict: 'pass', via: 'HTTP', host: d.host, port, ip: up.ip, target });
    tune(up.sock);
    const kept = headerLines.filter((l) => !HOP.has(l.slice(0, l.indexOf(':')).trim().toLowerCase()));
    const head = [`${method} ${url.pathname}${url.search} HTTP/1.1`, `Host: ${url.host}`, ...kept, 'Connection: close', '', ''].join('\r\n');
    up.sock.write(head, 'latin1');
    const forwardBody = (d2: Buffer) => {
      if (remaining <= 0) return; // anything after this request's body is not forwarded: the socket serves one request
      const piece = d2.subarray(0, remaining);
      remaining -= piece.length;
      up.sock.write(piece);
    };
    if (rest.length) forwardBody(rest);
    client.on('data', forwardBody);
    client.resume();
    const down = () => { client.destroy(); up.sock.destroy(); };
    client.on('error', down);
    client.on('close', () => up.sock.destroy());
    client.on('end', () => { setTimeout(down, 2000).unref?.(); });
    up.sock.on('error', down);
    // the response's head gets Connection: close, so Chrome won't send this socket another request whatever upstream says
    let pending: Buffer | null = Buffer.alloc(0);
    const onUp = (chunk: Buffer) => {
      pending = Buffer.concat([pending!, chunk]);
      for (;;) {
        const end = pending!.indexOf('\r\n\r\n');
        if (end < 0) {
          if (pending!.length > MAX_HEAD) down();
          return;
        }
        const raw = pending!.subarray(0, end).toString('latin1');
        const lines = raw.split('\r\n');
        const after = pending!.subarray(end + 4);
        const status = Number(lines[0].split(' ')[1]);
        if (status >= 100 && status < 200 && status !== 101) {
          client.write(`${raw}\r\n\r\n`, 'latin1');
          pending = after;
          continue;
        }
        const out = [lines[0], ...lines.slice(1).filter((l) => !['connection', 'proxy-connection', 'keep-alive'].includes(l.slice(0, l.indexOf(':')).trim().toLowerCase())), 'Connection: close', 'Proxy-Connection: close', '', ''].join('\r\n');
        client.write(out, 'latin1');
        if (after.length) client.write(after);
        pending = null;
        up.sock.off('data', onUp);
        up.sock.pipe(client);
        return;
      }
    };
    up.sock.on('data', onUp);
    up.sock.on('end', () => { if (pending) client.destroy(); });
  }

  const server = net.createServer({ allowHalfOpen: true }, (client) => {
    live.add(client);
    client.once('close', () => live.delete(client));
    client.setNoDelay?.(true);
    let buf: Buffer = Buffer.alloc(0);
    const idle = setTimeout(() => client.destroy(), 30_000);
    const onData = (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      const end = buf.indexOf('\r\n\r\n');
      if (end < 0) {
        if (buf.length > MAX_HEAD) client.destroy();
        return;
      }
      clearTimeout(idle);
      client.off('data', onData);
      client.pause();
      const lines = buf.subarray(0, end).toString('latin1').split('\r\n');
      const rest = buf.subarray(end + 4);
      const [method, target] = lines[0].split(' ');
      const go = method === 'CONNECT' ? onConnect(client, target, rest) : onHttp(client, method, target, lines.slice(1), rest);
      go.catch((e) => { o.log?.(`proxy error: ${(e as Error).message}`); client.destroy(); });
    };
    client.on('data', onData);
    client.on('error', () => { clearTimeout(idle); client.destroy(); });
    client.once('close', () => clearTimeout(idle));
  });

  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res));
  const port = (server.address() as net.AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    events,
    refused: () => events.filter((e) => e.verdict === 'refuse'),
    /** The last refusal for a host, for a crawler deciding between `unreachable` and `blocked`. */
    refusalFor: (host: string) => [...events].reverse().find((e) => e.verdict !== 'pass' && e.host === host),
    liveSockets: () => live.size,
    close: () => new Promise<void>((res) => { for (const s of live) s.destroy(); server.close(() => res()); }),
  };
}

export type Guard = Awaited<ReturnType<typeof startGuard>>;

/**
 * The runner's only network call besides Chrome: through the guard, http(s) only on every hop, never decompressed by
 * the client (a small gzip can be a huge body), stopped at `maxBytes`.
 */
export async function safeFetch(guard: { url: string }, start: string, o: { maxBytes?: number; timeoutMs?: number; hops?: number } = {}): Promise<{ ok: true; bytes: Buffer; type: string; url: string; encoding: string } | { ok: false; why: string; status?: number }> {
  const maxBytes = o.maxBytes ?? 8 * 1024 * 1024;
  const signal = AbortSignal.timeout(o.timeoutMs ?? 20_000);
  let url = start;
  for (let hop = 0; hop <= (o.hops ?? 5); hop++) {
    let u: URL;
    try { u = new URL(url); } catch { return { ok: false, why: 'not a URL' }; }
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return { ok: false, why: `scheme ${u.protocol}` };
    let res: Response;
    try {
      res = await fetch(url, { proxy: guard.url, redirect: 'manual', decompress: false, signal, headers: { 'accept-encoding': 'identity' } } as RequestInit);
    } catch (e) {
      return { ok: false, why: (e as Error).message.slice(0, 120) };
    }
    if (res.headers.get('x-studio-guard')) return { ok: false, why: 'refused by the guard', status: res.status };
    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get('location');
      void res.body?.cancel();
      if (!to) return { ok: false, why: 'a redirect to nowhere', status: res.status };
      url = new URL(to, url).toString();
      continue;
    }
    if (!res.ok || !res.body) { void res.body?.cancel(); return { ok: false, why: `status ${res.status}`, status: res.status }; }
    const chunks: Uint8Array[] = [];
    let got = 0;
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (got > maxBytes) { await reader.cancel(); return { ok: false, why: `over ${maxBytes} bytes` }; }
        chunks.push(value);
      }
    } catch (e) {
      return { ok: false, why: (e as Error).message.slice(0, 120) };
    }
    return { ok: true, bytes: Buffer.concat(chunks), type: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url, encoding: (res.headers.get('content-encoding') ?? '').toLowerCase() };
  }
  return { ok: false, why: 'too many redirects' };
}

/* ---------- self-test: bun studio/builder/src/site/explore/guard.ts --self-test ---------- */

async function selfTest() {
  setTimeout(() => { console.log('hard stop'); process.exit(9); }, 30_000);
  const http = await import('node:http');
  let failed = 0;
  const check = (name: string, ok: boolean, detail = '') => { if (!ok) { failed++; console.log(`FAIL ${name} ${detail}`); } };
  const refused = ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::ffff:7f00:1', 'fe80::1', 'fc00::1', '224.0.0.1', '2130706433', '0x7f.0.0.1', '127.1', '[::ffff:127.0.0.1]', '192.0.0.192', '168.63.129.16'];
  for (const h of refused) { const c = canonHost(h); check(`refuses ${h}`, !!c && !!c.ip && classify(c.ip) !== 'public', JSON.stringify(c)); }
  for (const h of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) { const c = canonHost(h); check(`allows ${h}`, !!c?.ip && classify(c.ip) === 'public'); }
  for (const h of ['localhost', 'localhost.', 'x.localhost', 'printer.local', 'db.internal', 'intranet']) { const c = canonHost(h); check(`local name ${h}`, !!c && localName(c.host)); }
  let hits = 0;
  const secret = http.createServer((_, res) => { hits++; res.end('SECRET'); });
  await new Promise<void>((r) => secret.listen(0, '127.0.0.1', r));
  const secretPort = (secret.address() as { port: number }).port;
  const site = http.createServer((req, res) => {
    if (req.url === '/hop') { res.writeHead(302, { location: `http://127.0.0.1:${secretPort}/` }); return res.end(); }
    if (req.url === '/big') { res.writeHead(200); return res.end(Buffer.alloc(2_000_000)); }
    res.end('hello');
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  const port = (site.address() as { port: number }).port;
  const guard = await startGuard({ allow: [`127.0.0.1:${port}`] });
  const base = `http://127.0.0.1:${port}`;
  const ok = await safeFetch(guard, `${base}/`);
  check('an allowed host loads', ok.ok && ok.bytes.toString() === 'hello', JSON.stringify(ok));
  const direct = await safeFetch(guard, `http://127.0.0.1:${secretPort}/`);
  check('a private address is refused', !direct.ok);
  const hop = await safeFetch(guard, `${base}/hop`);
  check('a redirect to a private address is refused', !hop.ok);
  check('the private server was never reached', hits === 0, `hits=${hits}`);
  const big = await safeFetch(guard, `${base}/big`, { maxBytes: 1000 });
  check('a big body stops at the limit', !big.ok);
  const file = await safeFetch(guard, 'file:///etc/passwd');
  check('file: is refused', !file.ok);
  await guard.close();
  secret.close();
  site.close();
  console.log(failed ? `${failed} failed` : 'guard self-test passed');
  process.exit(failed ? 1 : 0);
}

if (import.meta.main && process.argv.includes('--self-test')) void selfTest();
