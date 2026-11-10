import type { BrowserContext, Page } from '@playwright/test';

/**
 * What the browser DREW, not what the page says it will: the frames of Chromium's screencast (one per frame that changed anything on screen) while a step
 * runs, and the mean luminance of a rectangle in each. A thing that is dark for a moment between two light pictures shows here whatever its styles say.
 */
export type Shot = { t: number; data: string };   // t: ms, the browser's own stamp (the page's `performance.timeOrigin + performance.now()` is on the same clock)

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Runs `run` with the screencast on, and a `tail` of ms after it; the frames drawn in that time. */
export async function film(page: Page, run: () => Promise<void>, tail = 150): Promise<Shot[]> {
  const cdp = await page.context().newCDPSession(page);
  const shots: Shot[] = [];
  cdp.on('Page.screencastFrame', (f) => {
    shots.push({ t: (f.metadata.timestamp ?? Date.now() / 1000) * 1000, data: f.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  try {
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
    await run();
    await sleep(tail);
  } finally {   // a step that throws must not leave the screencast running and the session attached for the rest of the test
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
  }
  return shots;
}

/** The mean luminance (0 to 255) of each rectangle (CSS px of the viewport) in each frame, read by decoding the frame on a canvas of a page of its own. */
export async function luma(context: BrowserContext, shots: Shot[], rects: { x: number; y: number; w: number; h: number }[], viewport: { width: number; height: number }): Promise<number[][]> {
  const scratch = await context.newPage();
  try {
    await scratch.setContent('<canvas id="c"></canvas>');
    const out: number[][] = [];
    for (let i = 0; i < shots.length; i += 20) {
      out.push(...(await scratch.evaluate(async ([datas, rects, vw]) => {
        const res: number[][] = [];
        for (const d of datas as string[]) {
          const img = new Image();
          img.src = 'data:image/jpeg;base64,' + d;
          await img.decode();
          const k = img.naturalWidth / (vw as number), c = document.getElementById('c') as HTMLCanvasElement, g = c.getContext('2d', { willReadFrequently: true })!;
          res.push((rects as { x: number; y: number; w: number; h: number }[]).map((r) => {
            c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
            g.drawImage(img, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, c.width, c.height);
            const px = g.getImageData(0, 0, c.width, c.height).data;
            let sum = 0;
            for (let j = 0; j < px.length; j += 4) sum += 0.2126 * px[j] + 0.7152 * px[j + 1] + 0.0722 * px[j + 2];
            return sum / (px.length / 4);
          }));
        }
        return res;
      }, [shots.slice(i, i + 20).map((s) => s.data), rects, viewport.width] as const)));
    }
    return out;
  } finally {
    await scratch.close();
  }
}
