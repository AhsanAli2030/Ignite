/** Helpers shared by the STUDIO mock routes. */
import { NextResponse } from 'next/server';
import { NOTES_MAX, noteSchema, targetSchema, type Note, type Target } from 'studio-shared';

/**
 * Every handler under /api/mock is wrapped in this, and it is the gate: a route is a test double (fixtures, a read of specs/tidemark
 * from disk) that answers only in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1). In any other build the handler never runs and the answer is a
 * plain 404 with no body, however the request path was spelt (next.config.ts rewrites the plain paths first, but Next also tries a
 * percent-decoded path, so `/api/%6Dock/…` gets past a rule on the raw one). src/lib/mock/gate.test.ts runs every route.ts under
 * /api/mock with the flag off and expects 404, so a route that skips the wrapper fails it.
 */
export const mockRoute = <A extends unknown[]>(handler: (...args: A) => Response | Promise<Response>) =>
  (...args: A): Response | Promise<Response> => (process.env.NEXT_PUBLIC_STUDIO_MOCK === '1' ? handler(...args) : new Response(null, { status: 404 }));

export const ok = (data: unknown, init?: number) => NextResponse.json(data, { status: init ?? 200 });
export const notFound = (what = 'Not found') => NextResponse.json({ message: what }, { status: 404 });
export const bad = (message: string) => NextResponse.json({ message }, { status: 400 });
export const conflict = (message: string) => NextResponse.json({ message }, { status: 409 });
/** An answer by a refusal's own status and sentence (lib/mock/studio/assets.ts). */
export const refused = (r: { status: number; message: string }) => NextResponse.json({ message: r.message }, { status: r.status });
/** A request's `target` (what the person pointed at), checked as the API checks it: undefined when none was sent or it is not a target (dropped with a warning, and the request goes on: pointing never fails a request). */
export const targetOf = (raw: unknown): Target | undefined => {
  if (raw === undefined || raw === null) return undefined;
  const t = targetSchema.safeParse(raw);
  if (!t.success) console.warn('Mock: dropped a target that is not one:', t.error.issues[0]?.message);
  return t.success ? t.data : undefined;
};
/** A request's `notes` (what the person wrote at parts of the app), checked as the API checks them: each one that is not a note is dropped with a warning, the rest go on. */
export const notesOf = (raw: unknown): Note[] => {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const n = noteSchema.safeParse(x);
    if (!n.success) console.warn('Mock: dropped a note that is not one:', n.error.issues[0]?.message);
    return n.success ? [n.data] : [];
  }).slice(0, NOTES_MAX);
};
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A text/event-stream response fed by an async writer; `send` frames one event. */
export function sse(run: (send: (data: unknown, id?: number) => void, signal: AbortSignal) => Promise<void>, signal: AbortSignal) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (data: unknown, id?: number) => {
        if (signal.aborted) return;
        ctrl.enqueue(enc.encode(`${id !== undefined ? `id: ${id}\n` : ''}data: ${JSON.stringify(data)}\n\n`));
      };
      try { await run(send, signal); } catch { /* client went away */ }
      try { ctrl.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' } });
}
