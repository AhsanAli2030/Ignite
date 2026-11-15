import { cn } from '../cn';
import { seeded } from './camera';
import { H, W, landscape, stars, type LandscapeKind } from './world';

export interface SceneryProps {
  kind: LandscapeKind;
  /** Another seed, another view of the same world (the card's title makes each card its own). */
  seed: string;
  hour?: 'day' | 'dusk' | 'night';
  finish?: 'flat' | 'paper' | 'painted';
  className?: string;
}

/**
 * A small drawn view of the site's world, still: for a card, a frame or a panel with no photo, on a site whose depth is
 * a drawn landscape. Fills its box (give it a size or put it in one). Decoration: no words, nothing to click.
 */
export function Scenery({ kind, seed, hour = 'dusk', finish = 'flat', className }: SceneryProps) {
  const shapes = landscape(kind, seed, 4);
  const dark = hour === 'night';
  // each view its own sun: somewhere along the upper sky, a size that suits a card
  const rnd = seeded(`sun:${seed}`);
  const sun = { left: `${10 + rnd() * 70}%`, top: `${6 + rnd() * 18}%`, width: `${16 + rnd() * 8}%` };
  return (
    // its own tone: a dusk view keeps its pale sky inside a dark section, and a night view its dark one on a light page
    <div aria-hidden="true" data-fit-allow="" data-tone={dark ? 'cinema' : 'canvas'} data-hour={hour} data-dark={dark ? '' : undefined} className={cn('kit-landscape relative overflow-hidden', className)}>
      <div className="kit-ls-sky absolute inset-0" />
      {dark && <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" className="absolute inset-0 h-full w-full"><path d={stars(seed, 50)} className="kit-ls-stars" /></svg>}
      <div className="kit-ls-sun absolute" style={sun} />
      {shapes.map((s, i) => {
        const fill = `color-mix(in oklab, var(--ls-near) ${Math.round(14 + 86 * s.t ** 1.15)}%, var(--ls-haze))`;
        return (
          <svg key={i} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className={cn('absolute inset-0 h-full w-full', finish === 'paper' && 'kit-ls-paper')} style={{ transform: `translateY(${(1 - s.t) * 6}%)` }}>
            <path d={s.d} style={{ fill }} />
            {s.extra && <path d={s.extra} style={{ fill }} />}
            {s.lights && <path d={s.lights} className="kit-ls-lights" />}
          </svg>
        );
      })}
    </div>
  );
}
