import { Carousel } from '../Carousel';
import { cn } from '../cn';
import { ImageReveal } from '../ImageReveal';
import { Lightbox } from '../Lightbox';
import { Photo } from '../Photo';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';
import { columnsOf } from './styles';

export type GalleryPhoto = { src: string; alt: string; title?: string; text?: string; price?: string };

export interface GalleryGridProps extends BlockBase {
  variant?: 'cards' | 'lightbox' | 'mosaic' | 'carousel';
  photos: GalleryPhoto[];
  columns?: 2 | 3 | 4;
  aspect?: string;
}

const MOSAIC = ['md:col-span-4', 'md:col-span-2', 'md:col-span-2', 'md:col-span-2', 'md:col-span-2', 'md:col-span-3', 'md:col-span-3'];

/** Pictures: of the work, the place, the things for sale. */
export function GalleryGrid(p: GalleryGridProps) {
  const { variant = 'cards', photos, columns = 3, aspect = '4/3', classes } = p;
  const stagger = moves(p, 'stagger');
  const Words = ({ photo }: { photo: GalleryPhoto }) => (photo.title || photo.text ? (
    <div className="mt-3">
      {photo.title && <h3 className={cn('text-lede', classes?.title)}>{photo.title}</h3>}
      {photo.text && <p className={cn('mt-1 text-muted', classes?.text)}>{photo.text}</p>}
      {photo.price && <p className={cn('mt-1 tabular-nums', classes?.figure)}>{photo.price}</p>}
    </div>
  ) : null);
  const body = (() => {
    switch (variant) {
      case 'lightbox':
        return <Lightbox photos={photos.map(({ src, alt }) => ({ src, alt }))} columns={columns} aspect={aspect} />;
      case 'carousel':
        return (
          <Carousel label={p.heading ?? 'Pictures'}>
            {photos.map((photo, i) => (
              <figure key={i}>
                <Photo src={photo.src} alt={photo.alt} aspect="4/5" sizes="(min-width: 1024px) 33vw, 84vw" className="rounded-site" />
                <Words photo={photo} />
              </figure>
            ))}
          </Carousel>
        );
      case 'mosaic':
        return (
          <BlockList stagger={stagger} className="grid gap-2 md:grid-cols-6">
            {photos.map((photo, i) => (
              <BlockItem key={i} stagger={stagger} className={MOSAIC[i % MOSAIC.length]}>
                <Photo src={photo.src} alt={photo.alt} aspect={i % 7 === 0 || i % 7 >= 5 ? '16/10' : '1/1'} sizes="(min-width: 768px) 50vw, 100vw" className="rounded-site" />
              </BlockItem>
            ))}
          </BlockList>
        );
      default:
        return (
          <BlockList stagger={stagger} className={cn('grid gap-x-6 gap-y-10', columnsOf(columns))}>
            {photos.map((photo, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                {moves(p, 'image-reveal') && i === 0
                  ? <ImageReveal src={photo.src} alt={photo.alt} aspect={aspect} sizes="(min-width: 1024px) 33vw, 100vw" className="rounded-site" />
                  : <Photo src={photo.src} alt={photo.alt} aspect={aspect} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="rounded-site" />}
                <Words photo={photo} />
              </BlockItem>
            ))}
          </BlockList>
        );
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
