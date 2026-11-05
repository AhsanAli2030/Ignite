import { cn } from '../cn';
import { MapEmbed } from '../MapEmbed';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';

export interface MapBlockProps extends BlockBase {
  variant?: 'split' | 'full';
  address: string;
  /** Hours and the like. */
  items?: { title: string; text?: string }[];
}

/** Where to find the place: the map, the address, and any hours. */
export function MapBlock(p: MapBlockProps) {
  const { variant = 'split', address, items = [], classes } = p;
  const stagger = moves(p, 'stagger');
  const facts = (
    <div>
      <p className={cn('text-lede', classes?.title)}>{address}</p>
      {items.length > 0 && (
        <BlockList stagger={stagger} as="dl" className="mt-6 space-y-3">
          {items.map((item, i) => (
            <BlockItem key={i} stagger={stagger} as="div" className={classes?.item}>
              <dt className={cn('text-muted', classes?.text)}>{item.title}</dt>
              <dd>{item.text}</dd>
            </BlockItem>
          ))}
        </BlockList>
      )}
    </div>
  );
  const map = <MapEmbed address={address} aspect={variant === 'full' ? '21/9' : '4/3'} className="rounded-site" />;
  return (
    <Frame {...p}>
      {variant === 'full' ? <div className="space-y-8">{map}{facts}</div> : <div className="grid gap-8 md:grid-cols-2 md:gap-16">{facts}{map}</div>}
    </Frame>
  );
}
