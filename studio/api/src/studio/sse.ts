/** Server-sent events over an Express response: headers that defeat buffering, one frame per write. */
import type { Response } from 'express';

export function openSse(res: Response) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  let open = true;
  res.on('close', () => { open = false; });
  const keepAlive = setInterval(() => { if (open) res.write(': keep-alive\n\n'); }, 15000);
  return {
    get open() { return open; },
    send(data: unknown, id?: number) {
      if (!open) return;
      res.write(`${id !== undefined ? `id: ${id}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      clearInterval(keepAlive);
      if (open) res.end();
      open = false;
    },
    onClose(fn: () => void) { res.on('close', () => { clearInterval(keepAlive); fn(); }); },
  };
}
export type Sse = ReturnType<typeof openSse>;
