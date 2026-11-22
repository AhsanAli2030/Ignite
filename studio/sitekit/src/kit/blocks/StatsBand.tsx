import { cn } from '../cn';
import { CountUp } from '../CountUp';
import { RollingNumber } from '../effects/RollingNumber';
import { Section } from '../Section';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';
import { ROW_LINE, columnsOf } from './styles';

export interface StatsBandProps extends BlockBase {
  variant?: 'figures' | 'tiles' | 'big' | 'facts';
  /** A figure and what it counts, or for facts a name and its value. */
  items: { title: string; text?: string }[];
  columns?: 2 | 3 | 4;
}

/** Figures that tell the story at a glance, or a few plain facts: hours, an address, a phone number. */
export function StatsBand(p: StatsBandProps) {
  const { variant = 'figures', items, columns, classes } = p;
  const stagger = moves(p, 'stagger');
  const Figure = ({ value }: { value: string }) => (moves(p, 'rolling-number') ? <RollingNumber value={value} /> : moves(p, 'count-up') ? <CountUp value={value} /> : <>{value}</>);
  const n = columns ?? (items.length >= 4 ? 4 : items.length === 2 ? 2 : 3);
  const body = (() => {
    switch (variant) {
      case 'tiles':
        return (
          <BlockList stagger={stagger} className={cn('grid gap-1', columnsOf(n))}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger}>
                <Section as="div" tone="surface" pad="none" className={cn('flex h-full flex-col justify-between gap-8 rounded-site p-5 md:p-8', classes?.item)}>
                  <p className={cn('font-heading text-title tabular-nums', classes?.figure)}><Figure value={item.title} /></p>
                  {item.text && <p className={cn('text-muted', classes?.text)}>{item.text}</p>}
                </Section>
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'big':
        return (
          <BlockList stagger={stagger} className="space-y-10 md:space-y-14">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                <p className={cn('font-heading text-display tabular-nums', classes?.figure)}><Figure value={item.title} /></p>
                {item.text && <p className={cn('mt-2 max-w-[46ch] text-lede text-muted', classes?.text)}>{item.text}</p>}
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'facts':
        return (
          <BlockList stagger={stagger} as="dl" className={cn('grid gap-x-8 gap-y-6', columnsOf(n), p.lines && ROW_LINE, p.lines && 'pt-6')}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} as="div" className={classes?.item}>
                <dt className={cn('text-muted', classes?.title)}>{item.title}</dt>
                <dd className={cn('mt-1 text-lede', classes?.text)}>{item.text}</dd>
              </BlockItem>
            ))}
          </BlockList>
        );
      default:
        return (
          <BlockList stagger={stagger} className={cn('grid gap-x-8 gap-y-10', columnsOf(n))}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                <p className={cn('font-heading text-title tabular-nums md:text-[clamp(2.5rem,4.5vw,4.5rem)] md:leading-none', classes?.figure)}><Figure value={item.title} /></p>
                {item.text && <p className={cn('mt-2 text-muted', classes?.text)}>{item.text}</p>}
              </BlockItem>
            ))}
          </BlockList>
        );
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
