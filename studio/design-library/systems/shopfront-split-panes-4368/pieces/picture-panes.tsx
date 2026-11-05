import { ImageReveal, Photo, cn } from '@/kit';

export type PicturePane = { src: string; alt: string; position?: string };

const WIDE_SIZES = '(min-width: 768px) 50vw, 100vw';
const SMALL_SIZES = '(min-width: 768px) 25vw, 50vw';

/**
 * The picture half: panes of glass with the shopfront's paint showing between them.
 * Always fills the grid with no hole, and shows at most three panes on a phone.
 * `stretch` fills the height of the section (the home window). `sticky` holds the panes while a long list passes.
 * `reveal` wipes the first pane open; use it on one section at most per page, never with `stretch`.
 */
export function PicturePanes({
  panes,
  stretch = false,
  sticky = false,
  priority = false,
  reveal = false,
  className,
}: {
  panes: PicturePane[];
  stretch?: boolean;
  sticky?: boolean;
  priority?: boolean;
  reveal?: boolean;
  className?: string;
}) {
  const shown = panes.slice(0, 5);
  const n = shown.length;
  const isWide = (i: number) => n !== 2 && (i === 0 || (n % 2 === 0 && i === n - 1));

  return (
    <div
      className={cn(
        'grid grid-cols-2 content-stretch gap-1.5 bg-accent',
        stretch && 'md:h-full md:auto-rows-fr',
        sticky && 'md:sticky md:top-20 md:self-start',
        className,
      )}
    >
      {shown.map((pane, i) => {
        const wide = isWide(i);
        const hideOnPhone = i >= 3 ? 'hidden md:block' : '';
        const sizes = wide ? WIDE_SIZES : SMALL_SIZES;

        if (reveal && !stretch && i === 0) {
          return (
            <div key={pane.src} className={cn('relative overflow-hidden', wide && 'col-span-2')}>
              <ImageReveal
                src={pane.src}
                alt={pane.alt}
                aspect={wide ? '4/3' : '4/5'}
                sizes={sizes}
                position={pane.position}
                priority={priority}
              />
            </div>
          );
        }

        const shape = wide ? 'col-span-2 aspect-[4/3]' : Math.floor((i - 1) / 2) % 2 === 0 ? 'aspect-[4/5]' : 'aspect-square';

        return (
          <div
            key={pane.src}
            className={cn('relative overflow-hidden', shape, n === 2 && !wide && 'aspect-[4/5]', stretch && 'md:aspect-auto md:min-h-40', hideOnPhone)}
          >
            <Photo fill src={pane.src} alt={pane.alt} sizes={sizes} position={pane.position} priority={priority && i === 0} />
          </div>
        );
      })}
    </div>
  );
}
