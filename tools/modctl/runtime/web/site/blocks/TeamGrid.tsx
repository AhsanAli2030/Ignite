// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from '../cn';
import { Photo } from '../Photo';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';
import { columnsOf } from './styles';

export interface TeamGridProps extends BlockBase {
  variant?: 'cards' | 'list';
  /** A person's name, then what they do. */
  items: { title: string; text?: string; photo?: { src: string; alt: string } }[];
  columns?: 2 | 3 | 4;
}

/** The people. */
export function TeamGrid(p: TeamGridProps) {
  const { variant = 'cards', items, columns = 3, classes } = p;
  const stagger = moves(p, 'stagger');
  return (
    <Frame {...p}>
      <BlockList stagger={stagger} className={cn('grid', variant === 'list' ? 'gap-x-8 gap-y-6' : 'gap-x-6 gap-y-10', columnsOf(columns))}>
        {items.map((item, i) => (
          <BlockItem key={i} stagger={stagger} className={classes?.item}>
            {item.photo && <Photo src={item.photo.src} alt={item.photo.alt} aspect="4/5" sizes="(min-width: 1024px) 25vw, 50vw" className="mb-3 rounded-[var(--radius-site-value)]" />}
            <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
            {item.text && <p className={cn('mt-1 text-muted-foreground', classes?.text)}>{item.text}</p>}
          </BlockItem>
        ))}
      </BlockList>
    </Frame>
  );
}
