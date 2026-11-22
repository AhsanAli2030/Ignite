import { cn } from '@/kit';

export type Era = 'early' | 'classic' | 'modern';

function point(radius: number, degrees: number) {
  const a = (degrees * Math.PI) / 180;
  return {
    x: (100 + radius * Math.cos(a)).toFixed(2),
    y: (100 + radius * Math.sin(a)).toFixed(2),
  };
}

function Spoke({ from, to, width }: { from: { x: string; y: string }; to: { x: string; y: string }; width: number }) {
  return <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={width} strokeLinecap="round" />;
}

function EarlySpokes() {
  return (
    <>
      {Array.from({ length: 24 }, (_, i) => {
        const angle = i * 15;
        return <Spoke key={i} from={point(6, angle)} to={point(84, angle)} width={1.5} />;
      })}
    </>
  );
}

function ClassicSpokes() {
  return (
    <>
      {Array.from({ length: 36 }, (_, i) => {
        const angle = i * 10;
        const lace = i % 2 === 0 ? 62 : -62;
        return <Spoke key={i} from={point(11, angle + lace)} to={point(82, angle)} width={1.3} />;
      })}
    </>
  );
}

function ModernSpokes() {
  return (
    <>
      <circle cx="100" cy="100" r="50" strokeWidth="2" />
      {Array.from({ length: 18 }, (_, i) => {
        const hole = point(42, i * 20);
        return <circle key={i} cx={hole.x} cy={hole.y} r="1.9" fill="currentColor" stroke="none" />;
      })}
      {Array.from({ length: 5 }, (_, i) => {
        const angle = i * 72 - 90;
        return (
          <g key={i}>
            <Spoke from={point(14, angle)} to={point(78, angle - 13)} width={6} />
            <Spoke from={point(14, angle)} to={point(78, angle + 13)} width={6} />
          </g>
        );
      })}
    </>
  );
}

const TYRE: Record<Era, { width: number; radius: number; hub: number }> = {
  early: { width: 5, radius: 92, hub: 6 },
  classic: { width: 9, radius: 90, hub: 11 },
  modern: { width: 14, radius: 88, hub: 15 },
};

/**
 * The site's idea, drawn: a mark whose details tell you its era.
 * One variant for each era.
 * Takes its colour from the text colour: pass `text-ink`, `text-muted` or `text-accent`.
 * Reads from `size-12` up; can run as large as the road allows.
 */
export function IdeaMark({
  era,
  label,
  className,
}: {
  era: Era;
  label?: string;
  className?: string;
}) {
  const tyre = TYRE[era];
  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      stroke="currentColor"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('block size-16 shrink-0 rounded-full bg-canvas text-ink', className)}
    >
      <circle cx="100" cy="100" r={tyre.radius} strokeWidth={tyre.width} />
      <circle cx="100" cy="100" r={tyre.radius - tyre.width / 2 - 3} strokeWidth="1.5" />
      {era === 'early' ? <EarlySpokes /> : null}
      {era === 'classic' ? <ClassicSpokes /> : null}
      {era === 'modern' ? <ModernSpokes /> : null}
      <circle cx="100" cy="100" r={tyre.hub} fill="currentColor" stroke="none" />
    </svg>
  );
}
