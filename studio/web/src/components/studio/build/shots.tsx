'use client';

import { AppThumb } from '../app-thumb';
import type { Of } from './describe';

const MODE: Record<string, string> = { desktop: 'desktop', mobile: 'phone', dark: 'dark' };

/** The crawl's screens as they arrive, drawn in the app's accent. */
export function ShotGrid({ shots, accent }: { shots: Of<'screenshot'>[]; accent: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
      {shots.map((s) => (
        <li key={s.seq} className="studio-rise">
          <figure>
            <div className="grid aspect-[16/10] place-items-center overflow-hidden rounded-md border border-border bg-card p-2">
              {s.mode === 'mobile' ? (
                <AppThumb accent={accent} page={s.page} phone className="h-full w-auto" />
              ) : (
                <AppThumb accent={accent} page={s.page} dark={s.mode === 'dark'} />
              )}
            </div>
            <figcaption className="studio-num mt-2 text-[0.75rem] text-muted-foreground">{MODE[s.mode] ?? s.mode} · {s.page}</figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
