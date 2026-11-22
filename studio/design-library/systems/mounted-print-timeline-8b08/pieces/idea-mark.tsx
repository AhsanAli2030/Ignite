import { cn } from '@/kit';

const POINTS: [number, number][] = [
  [0, 40], [16, 35], [28, 37], [44, 27], [56, 30], [70, 19], [82, 23], [98, 7],
  [110, 14], [122, 11], [138, 24], [150, 21], [166, 31], [182, 28], [200, 38],
];

function heightAt(x: number): number {
  for (let i = 0; i < POINTS.length - 1; i++) {
    const [x1, y1] = POINTS[i];
    const [x2, y2] = POINTS[i + 1];
    if (x >= x1 && x <= x2) return y1 + ((x - x1) / (x2 - x1)) * (y2 - y1);
  }
  return POINTS[POINTS.length - 1][1];
}

type IdeaMarkProps = {
  /** Where the node sits along the line, 0 (start) to 1 (end). */
  at?: number;
  /** sm under a heading, lg across a frame. */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

export function IdeaMark({ at = 0.49, size = 'sm', className }: IdeaMarkProps) {
  const x = Math.min(1, Math.max(0, at)) * 200;
  const y = heightAt(x);
  const d = POINTS.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px} ${py}`).join(' ');
  const width = size === 'lg' ? 'w-full max-w-5xl' : size === 'md' ? 'w-64 max-w-full' : 'w-28';
  return (
    <svg
      aria-hidden="true"
      viewBox="-4 0 208 44"
      className={cn('mx-auto block h-auto', width, className)}
      fill="none"
    >
      <path d={d} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" className="text-muted" strokeLinejoin="round" />
      <circle cx={x} cy={y} r={size === 'lg' ? 2.2 : 3} fill="currentColor" className="text-mark" />
    </svg>
  );
}
