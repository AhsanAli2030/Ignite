/** Helpers shared by the STUDIO mock routes. */
import { NextResponse } from 'next/server';

export const ok = (data: unknown, init?: number) => NextResponse.json(data, { status: init ?? 200 });
export const notFound = (what = 'Not found') => NextResponse.json({ message: what }, { status: 404 });
export const bad = (message: string) => NextResponse.json({ message }, { status: 400 });
export const conflict = (message: string) => NextResponse.json({ message }, { status: 409 });
/** An answer by a refusal's own status and sentence (lib/mock/studio/assets.ts). */
export const refused = (r: { status: number; message: string }) => NextResponse.json({ message: r.message }, { status: r.status });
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
