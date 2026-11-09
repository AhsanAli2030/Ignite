// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from '../cn';
import { LinkButton } from '../Button';
import { Reveal } from '../Reveal';
import { Section } from '../Section';
import { TiltCard } from '../TiltCard';
import { BlockItem, BlockList, Frame, moves, type BlockBase, type BlockLink } from './Frame';
import { RowTable } from './table';
import { columnsOf } from './styles';

export type PriceItem = { title: string; text?: string; price: string; link?: BlockLink };

export interface PriceTableProps extends BlockBase {
  variant?: 'table' | 'cards' | 'rows';
  items: PriceItem[];
  /** The plan to draw attention to, by index. */
  highlight?: number;
  /** The headings of the table's three columns. */
  columns?: string[];
}

/** What things cost. */
export function PriceTable(p: PriceTableProps) {
  const { variant = 'table', items, highlight, columns = ['', '', ''], classes } = p;
  const stagger = moves(p, 'stagger');
  const body = (() => {
    switch (variant) {
      case 'cards':
        return (
          <BlockList stagger={stagger} className={cn('grid gap-4', columnsOf(Math.min(items.length, 4)))}>
            {items.map((item, i) => {
              const card = (
                <Section as="div" tone={i === highlight ? (p.tone === 'accent' ? 'ink' : 'accent') : 'surface'} pad="none" className={cn('flex h-full flex-col rounded-[var(--radius-site-value)] p-6 md:p-8', classes?.item)}>
                  <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
                  <p className={cn('mt-4 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] tabular-nums', classes?.figure)}>{item.price}</p>
                  {item.text && <p className={cn('mt-4 text-muted-foreground', classes?.text)}>{item.text}</p>}
                  {item.link && <div className="mt-auto pt-6"><LinkButton href={item.link.href} variant={i === highlight ? 'solid' : 'outline'}>{item.link.label}</LinkButton></div>}
                </Section>
              );
              return <BlockItem key={i} stagger={stagger}>{moves(p, 'tilt') ? <TiltCard className="h-full">{card}</TiltCard> : card}</BlockItem>;
            })}
          </BlockList>
        );
      case 'rows':
        return (
          <BlockList stagger={stagger} className={p.lines ? 'border-t border-border' : 'grid gap-y-2'}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('grid gap-x-8 gap-y-1 py-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]', p.lines && 'border-b border-border', classes?.item)}>
                <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
                <p className={cn('text-muted-foreground', classes?.text)}>{item.text}</p>
                <p className={cn('tabular-nums md:text-right', classes?.figure)}>{item.price}</p>
              </BlockItem>
            ))}
          </BlockList>
        );
      default: {
        const table = (
          <RowTable
            caption={p.heading}
            lines={p.lines !== false}
            stagger={stagger}
            columns={[{ label: columns[0] || 'Item' }, { label: columns[1] || 'Details' }, { label: columns[2] || 'Price', align: 'right' }]}
            rows={items.map((item) => [item.title, <span key="t" className="text-muted-foreground">{item.text}</span>, <span key="p" className={cn('tabular-nums', classes?.figure)}>{item.price}</span>])}
          />
        );
        return moves(p, 'reveal') && !stagger ? <Reveal>{table}</Reveal> : table;
      }
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
