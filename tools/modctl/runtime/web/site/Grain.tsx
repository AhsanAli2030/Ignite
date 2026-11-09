// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from './cn';

// Grey noise pushed to high contrast and fully opaque, so it shows as light specks on dark colours and dark specks on
// light ones. The opacity below is what makes it subtle. A blend mode would vanish on near-black.
const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='.33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 0 0 0 0 1'/%3E%3CfeComponentTransfer%3E%3CfeFuncR type='linear' slope='3.2' intercept='-1.1'/%3E%3CfeFuncG type='linear' slope='3.2' intercept='-1.1'/%3E%3CfeFuncB type='linear' slope='3.2' intercept='-1.1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export interface GrainProps {
  /** 0 to 1. */
  opacity?: number;
  className?: string;
}

/** A film-grain texture over its parent (which must be positioned; a Section is). Takes no clicks. */
export function Grain({ opacity = 0.1, className }: GrainProps) {
  return <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0', className)} style={{ opacity, backgroundImage: NOISE }} />;
}
