// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { CountUp } from '../CountUp';
import { cn } from '../cn';
import { LinkButton } from '../Button';
import { StackCards } from '../effects/StackCards';
import { Photo } from '../Photo';
import { Section } from '../Section';
import { TiltCard } from '../TiltCard';
import { BlockItem, BlockList, Frame, moves, type BlockBase, type BlockLink } from './Frame';
import { ROW_LINE, columnsOf } from './styles';

export type FeatureItem = { title: string; text?: string; price?: string; photo?: { src: string; alt: string }; link?: BlockLink };

export interface FeatureListProps extends BlockBase {
  variant?: 'columns' | 'numbered' | 'rows' | 'cards' | 'tiles' | 'big' | 'line' | 'stack';
  items: FeatureItem[];
  columns?: 2 | 3 | 4;
  /** The share of a picture, for items that have one. */
  aspect?: string;
}

/** How wide each tile is in a run of six columns: unequal on purpose, and never the same pair twice in a row. */
const TILE = ['md:col-span-4', 'md:col-span-2', 'md:col-span-2', 'md:col-span-4', 'md:col-span-3', 'md:col-span-3'];

/** What a site offers, the steps of something, the reasons to choose it: a list drawn the way this site draws lists. */
export function FeatureList(p: FeatureListProps) {
  const { variant = 'columns', items, columns = 3, aspect = '4/3', classes } = p;
  const stagger = moves(p, 'stagger');
  const Title = ({ item, className }: { item: FeatureItem; className?: string }) => <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title, className)}>{item.title}</h3>;
  const Text = ({ item, className }: { item: FeatureItem; className?: string }) => (item.text ? <p className={cn('text-muted-foreground', classes?.text, className)}>{item.text}</p> : null);
  const Price = ({ item }: { item: FeatureItem }) => (item.price ? <p className={cn('whitespace-nowrap tabular-nums', classes?.figure)}>{item.price}</p> : null);
  const Pic = ({ item }: { item: FeatureItem }) => (item.photo ? <Photo src={item.photo.src} alt={item.photo.alt} aspect={aspect} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="mb-4 rounded-[var(--radius-site-value)]" /> : null);
  const Link = ({ item }: { item: FeatureItem }) => (item.link ? <LinkButton href={item.link.href} variant="ghost" size="sm" className="mt-3 -ml-4">{item.link.label}</LinkButton> : null);

  const body = (() => {
    switch (variant) {
      case 'stack':
        return (
          <StackCards
            cardClassName={classes?.item}
            items={items.map((item, i) => (
              <div key={i}>
                <Title item={item} />
                <Text item={item} className="mt-2 max-w-[56ch]" />
                {item.price && <div className="mt-3"><Price item={item} /></div>}
                <Link item={item} />
              </div>
            ))}
          />
        );
      case 'numbered':
        return (
          <BlockList stagger={stagger} as="ol" className={cn('grid gap-x-8 gap-y-12', columnsOf(columns))}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger}>
                <p aria-hidden="true" className={cn('font-[family-name:var(--font-heading,var(--font-primary))] text-[clamp(3rem,6vw,5.5rem)] leading-none text-[color:var(--mark)]', classes?.figure)}>
                  {moves(p, 'count-up') ? <CountUp value={i + 1} /> : i + 1}
                </p>
                <Title item={item} className="mt-4" />
                <Text item={item} className="mt-2" />
                <Link item={item} />
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'rows':
        return (
          <BlockList stagger={stagger} className={p.lines ? cn(ROW_LINE) : 'grid gap-y-2'}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('grid gap-x-8 gap-y-1 py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]', p.lines && 'border-b border-border', classes?.item)}>
                <Title item={item} />
                <div className="flex items-baseline justify-between gap-6">
                  <Text item={item} />
                  <Price item={item} />
                </div>
                {item.link && <div className="md:col-start-2"><Link item={item} /></div>}
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'cards':
        return (
          <BlockList stagger={stagger} className={cn('grid gap-4', columnsOf(columns))}>
            {items.map((item, i) => {
              const card = (
                <div className={cn('flex h-full flex-col rounded-[var(--radius-site-value)] bg-card p-6 md:p-8', classes?.item)}>
                  <Pic item={item} />
                  <Title item={item} />
                  <Text item={item} className="mt-2" />
                  {item.price && <div className="mt-auto pt-4"><Price item={item} /></div>}
                  <Link item={item} />
                </div>
              );
              return <BlockItem key={i} stagger={stagger}>{moves(p, 'tilt') ? <TiltCard className="h-full">{card}</TiltCard> : card}</BlockItem>;
            })}
          </BlockList>
        );
      case 'tiles':
        return (
          <BlockList stagger={stagger} className="grid gap-1 md:grid-cols-6">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={TILE[i % TILE.length]}>
                <Section as="div" tone={i === 0 ? (p.tone === 'accent' ? 'ink' : 'accent') : 'surface'} pad="none" className={cn('flex h-full min-h-40 flex-col justify-between gap-6 rounded-[var(--radius-site-value)] p-5 md:p-8', classes?.item)}>
                  <Title item={item} />
                  <div>
                    <Text item={item} />
                    <Price item={item} />
                    <Link item={item} />
                  </div>
                </Section>
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'big':
        return (
          <BlockList stagger={stagger} className="space-y-12 md:space-y-20">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                <h3 className={cn('font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] md:text-[length:var(--type-display)] md:leading-[1.02] md:tracking-[-0.025em]', classes?.title)}>{item.title}</h3>
                <Text item={item} className="mt-4 max-w-[46ch] text-[length:var(--type-lede)] leading-[1.45]" />
                <Price item={item} />
                <Link item={item} />
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'line':
        return (
          <BlockList stagger={stagger} className="border-l-2 border-border pl-6 md:pl-8">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn(i ? 'pt-8 md:pt-10' : '', classes?.item)}>
                <Title item={item} />
                <Text item={item} className="mt-2 max-w-[56ch]" />
                <Price item={item} />
                <Link item={item} />
              </BlockItem>
            ))}
          </BlockList>
        );
      default:
        return (
          <BlockList stagger={stagger} className={cn('grid gap-x-8 gap-y-10', columnsOf(columns))}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                <Pic item={item} />
                <Title item={item} />
                <Text item={item} className="mt-2" />
                {item.price && <div className="mt-3"><Price item={item} /></div>}
                <Link item={item} />
              </BlockItem>
            ))}
          </BlockList>
        );
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
