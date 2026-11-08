import { cn } from '@/kit';

export type FigureCoat = 'solid' | 'lit' | 'hollow';
export type FigureMarkings = 'none' | 'striped' | 'panel' | 'patch' | 'base';

const BARE = [
  '.##......##.',
  '.###....###.',
  '.##########.',
  '.##e####e##.',
  '.##e####e##.',
  '.####nn####.',
  '..########..',
  '...######...',
  '..########.#',
  '..########.#',
  '..##########',
  '..###..###..',
];

const HELMETED = [
  '...HHHHHH...',
  '..H......H..',
  '.H.#....#.H.',
  'H..######..H',
  'H.##e##e##.H',
  'H.##e##e##.H',
  'H.###nn###.H',
  'H..######..H',
  '.H..####..H.',
  '..HHHHHHHH..',
  '..########..',
  '..###..###..',
];

const MARKED: Record<FigureMarkings, (x: number, y: number, helmet: boolean) => boolean> = {
  none: () => false,
  striped: (x, y, h) =>
    h ? (y === 3 && x % 2 === 0) || (y === 10 && x % 2 === 1) : (y === 2 && x % 2 === 1) || ((y === 8 || y === 10) && (x < 4 || x > 7)),
  panel: (x, y, h) => (h ? (y === 7 && x > 3 && x < 8) || (y >= 10 && x > 4 && x < 7) : y >= 6 && y <= 10 && x > 3 && x < 8),
  patch: (x, y, h) => (h ? x >= 6 && y >= 3 && y <= 7 : x >= 6 && y >= 2 && y <= 5),
  base: (_x, y) => y === 11,
};

type Cell = { x: number; y: number };

function isBody(map: string[], x: number, y: number) {
  const c = map[y]?.[x];
  return c === '#' || c === 'e' || c === 'n';
}

function Pixels({ cells }: { cells: Cell[] }) {
  return (
    <>
      {cells.map(({ x, y }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" />
      ))}
    </>
  );
}

/** A subject as a 12×12 sprite. Plainly a drawing, never a record of a real subject. */
export function IdeaMark({
  coat = 'solid',
  markings = 'none',
  helmet = false,
  title,
  className,
}: {
  coat?: FigureCoat;
  markings?: FigureMarkings;
  helmet?: boolean;
  title?: string;
  className?: string;
}) {
  const map = helmet ? HELMETED : BARE;
  const plain: Cell[] = [];
  const lit: Cell[] = [];
  const coatIsLit = coat === 'lit';

  map.forEach((row, y) => {
    row.split('').forEach((c, x) => {
      if (c === '.') return;
      if (c === 'H') {
        lit.push({ x, y });
        return;
      }
      if (c === 'e') {
        if (coat === 'hollow') plain.push({ x, y });
        return;
      }
      if (c === 'n') {
        (coatIsLit ? plain : lit).push({ x, y });
        return;
      }
      if (MARKED[markings](x, y, helmet)) {
        (coatIsLit ? plain : lit).push({ x, y });
        return;
      }
      if (coat === 'hollow') {
        const inner = isBody(map, x - 1, y) && isBody(map, x + 1, y) && isBody(map, x, y - 1) && isBody(map, x, y + 1);
        if (inner) return;
      }
      (coatIsLit ? lit : plain).push({ x, y });
    });
  });

  return (
    <svg
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      className={cn('mx-auto h-auto w-full', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g>
        <Pixels cells={plain} />
      </g>
      <g className="text-mark">
        <Pixels cells={lit} />
      </g>
    </svg>
  );
}
