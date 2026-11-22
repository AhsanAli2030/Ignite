import { cn } from '@/kit';

type IdeaMarkProps = {
  /** Text the holes are punched from, e.g. the piece's name. */
  pattern: string;
  /** Columns of holes. */
  columns?: number;
  /** Rows of holes. */
  rows?: number;
  /** Accessible label; omit for decoration. */
  label?: string;
  className?: string;
};

function punched(pattern: string, columns: number, rows: number): boolean[][] {
  const grid: boolean[][] = [];
  let h = 2166136261;
  for (let i = 0; i < pattern.length; i++) {
    h ^= pattern.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  for (let r = 0; r < rows; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < columns; c++) {
      h ^= h << 13; h >>>= 0;
      h ^= h >>> 17;
      h ^= h << 5; h >>>= 0;
      row.push(h % 5 < 2);
    }
    grid.push(row);
  }
  return grid;
}

/** A drawn card of punched holes, generated from the piece's name. */
export function IdeaMark({ pattern, columns = 12, rows = 3, label, className }: IdeaMarkProps) {
  const grid = punched(pattern || 'Mark', columns, rows);
  const cell = 10;
  const padX = 14;
  const padY = 8;
  const w = columns * cell + padX * 2;
  const h = rows * cell + padY * 2;
  return (
    <span className={cn('inline-block text-mark', className)}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="block h-auto w-full max-w-full"
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <rect x="0.75" y="0.75" width={w - 1.5} height={h - 1.5} rx="2" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
        <circle cx={padX / 2} cy={h / 2} r="2.4" fill="none" stroke="currentColor" strokeOpacity="0.6" />
        <circle cx={w - padX / 2} cy={h / 2} r="2.4" fill="none" stroke="currentColor" strokeOpacity="0.6" />
        {grid.map((row, r) =>
          row.map((on, c) => (
            <circle
              key={`${r}-${c}`}
              cx={padX + c * cell + cell / 2}
              cy={padY + r * cell + cell / 2}
              r={on ? 2.8 : 1}
              fill="currentColor"
              fillOpacity={on ? 1 : 0.25}
            />
          )),
        )}
      </svg>
    </span>
  );
}
