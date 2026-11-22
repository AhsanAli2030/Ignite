// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from '../cn';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';
import { columnsOf } from './styles';

export interface TestimonialsProps extends BlockBase {
  variant?: 'big' | 'columns' | 'cards';
  /** What was said, and who said it. */
  items: { title: string; text?: string }[];
  columns?: 2 | 3;
}

/** What people say. Only ever real words from real people, or marked as samples in the Plan. */
export function Testimonials(p: TestimonialsProps) {
  const { variant = 'columns', items, columns = 2, classes } = p;
  const stagger = moves(p, 'stagger');
  const Quote = ({ item, big }: { item: TestimonialsProps['items'][number]; big?: boolean }) => (
    <figure>
      <blockquote className={cn(big ? 'font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em]' : 'text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</blockquote>
      {item.text && <figcaption className={cn('mt-4 text-muted-foreground', classes?.text)}>{item.text}</figcaption>}
    </figure>
  );
  return (
    <Frame {...p}>
      {variant === 'big' ? (
        <BlockList stagger={stagger} className="space-y-12 md:space-y-16">
          {items.map((item, i) => <BlockItem key={i} stagger={stagger} className={classes?.item}><Quote item={item} big /></BlockItem>)}
        </BlockList>
      ) : (
        <BlockList stagger={stagger} className={cn('grid', variant === 'cards' ? 'gap-4' : 'gap-x-8 gap-y-10', columnsOf(columns))}>
          {items.map((item, i) => <BlockItem key={i} stagger={stagger} className={cn(variant === 'cards' && 'rounded-[var(--radius-site-value)] bg-card p-6 md:p-8', classes?.item)}><Quote item={item} /></BlockItem>)}
        </BlockList>
      )}
    </Frame>
  );
}
