/**
 * Tiny HTTP client for a running generated app: one cookie jar per session,
 * JSON in/out, the API prefix applied. Used by scenario replay and app:test.
 */

export interface Res<T = any> {
  status: number;
  body: T;
}

export class Session {
  private cookies = new Map<string, string>();

  constructor(
    readonly base: string, // http://localhost:3301/apis/v1
    readonly label = 'anonymous',
  ) {}

  private store(res: Response): void {
    const raw = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const c of raw) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value || /Max-Age=0/i.test(c) || /Expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async req<T = any>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<Res<T>> {
    const headers: Record<string, string> = { Accept: 'application/json', ...extraHeaders };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${this.base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    this.store(res);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* keep text */
    }
    return { status: res.status, body: parsed as T };
  }

  get<T = any>(path: string) {
    return this.req<T>('GET', path);
  }
  post<T = any>(path: string, body?: unknown) {
    return this.req<T>('POST', path, body ?? {});
  }
  patch<T = any>(path: string, body?: unknown) {
    return this.req<T>('PATCH', path, body ?? {});
  }
  del<T = any>(path: string) {
    return this.req<T>('DELETE', path);
  }

  /** A multipart upload (`file` field), as a browser's file input sends it. */
  async upload<T = any>(path: string, bytes: Uint8Array, filename: string, mime: string): Promise<Res<T>> {
    const form = new FormData();
    form.append('file', new Blob([bytes as BlobPart], { type: mime }), filename);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${this.base}${path}`, { method: 'POST', headers, body: form });
    this.store(res);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* keep text */
    }
    return { status: res.status, body: parsed as T };
  }

  /** A download: the status, the type and the bytes. */
  async fetchRaw(path: string): Promise<{ status: number; type: string | null; bytes: Uint8Array }> {
    const headers: Record<string, string> = {};
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${this.base}${path.replace(/^\/apis\/v1/, '')}`, { headers });
    return { status: res.status, type: res.headers.get('content-type'), bytes: new Uint8Array(await res.arrayBuffer()) };
  }

  async login(email: string, password: string): Promise<Res> {
    const r = await this.post('/auth/login', { email, password });
    if (r.status >= 300) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
    return r;
  }
}

/** Throw unless the response has the expected status (default: any 2xx). */
export function ok<T>(r: Res<T>, what: string, expect?: number): T {
  const good = expect !== undefined ? r.status === expect : r.status >= 200 && r.status < 300;
  if (!good) throw new Error(`${what}: expected ${expect ?? '2xx'}, got ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

export async function waitForHttp(url: string, timeoutMs = 120_000): Promise<void> {
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() - t0 > timeoutMs) throw new Error(`timed out waiting for ${url}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
