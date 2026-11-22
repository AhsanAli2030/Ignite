import { ImageReveal, Photo, cn } from '@/kit';
import type { Era } from '@/components/idea-mark';

const RIM: Record<Era, { count: number; dot: number }> = {
  early: { count: 24, dot: 0.35 },
  classic: { count: 36, dot: 0.4 },
  modern: { count: 10, dot: 0.8 },
};

const SIZES = {
  small: { box: 'w-[min(62vw,16rem)]', sizes: '(min-width: 640px) 16rem, 62vw' },
  large: { box: 'w-[min(84vw,20rem)] md:w-[30rem]', sizes: '(min-width: 768px) 30rem, 84vw' },
  fill: { box: 'w-full', sizes: '(min-width: 768px) 30rem, 70vw' },
};

/**
 * The only way a photograph appears on this site: inside a round frame.
 * `era` studs the rim with a ring of dots. `small` and `large` alternate down the road;
 * `fill` takes the width of its parent, for the opening pile-up (pass `sizes` then).
 * `reveal` wipes the picture open: for the round frames that matter.
 */
export function RoundFrame({
  src,
  alt,
  size = 'small',
  era,
  reveal = false,
  direction = 'up',
  sizes,
  position,
  priority,
  className,
}: {
  src: string;
  alt: string;
  size?: 'small' | 'large' | 'fill';
  era?: Era;
  reveal?: boolean;
  direction?: 'up' | 'down' | 'left' | 'right';
  sizes?: string;
  position?: string;
  priority?: boolean;
  className?: string;
}) {
  const box = SIZES[size];
  const pictureSizes = sizes ?? box.sizes;
  const rim = era ? RIM[era] : null;

  return (
    <div className={cn('relative mx-auto max-w-full rounded-full border-4 border-ink bg-canvas p-2 md:p-3', box.box, className)}>
      <div className="overflow-hidden rounded-full">
        {reveal ? (
          <ImageReveal src={src} alt={alt} aspect="1/1" direction={direction} sizes={pictureSizes} position={position} priority={priority} />
        ) : (
          <Photo src={src} alt={alt} aspect="1/1" sizes={pictureSizes} position={position} priority={priority} />
        )}
      </div>
      {rim ? (
        <svg viewBox="0 0 100 100" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full text-ink">
          {Array.from({ length: rim.count }, (_, i) => {
            const a = (i / rim.count) * Math.PI * 2;
            return (
              <circle
                key={i}
                cx={(50 + 48.6 * Math.cos(a)).toFixed(2)}
                cy={(50 + 48.6 * Math.sin(a)).toFixed(2)}
                r={rim.dot}
                fill="currentColor"
              />
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}
