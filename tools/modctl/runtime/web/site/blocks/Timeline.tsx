// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from '../cn';
import { StickySteps } from '../StickySteps';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';
import { ROW_LINE, columnsOf } from './styles';

export interface TimelineProps extends BlockBase {
  variant?: 'line' | 'steps' | 'rows' | 'sticky';
  items: { title: string; text?: string; media?: string }[];
}

/** A real sequence: the history of a place, how a job runs from start to finish. */
export function Timeline(p: TimelineProps) {
  const { variant = 'line', items, classes } = p;
  const stagger = moves(p, 'stagger');
  const body = (() => {
    switch (variant) {
      case 'sticky':
        return <StickySteps steps={items.map((i) => ({ title: i.title, text: i.text ?? '', ...(i.media ? { media: i.media } : {}) }))} />;
      case 'steps':
        return (
          <BlockList stagger={stagger} as="ol" className={cn('grid gap-8 md:gap-6', columnsOf(Math.min(items.length, 4)))}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={classes?.item}>
                <div aria-hidden="true" className="mb-5 flex items-center gap-3">
                  <span className="size-3 shrink-0 rounded-[var(--radius-site-value)] bg-[var(--mark)]" />
                  <span className="h-0.5 min-w-0 flex-1 bg-border" />
                </div>
                <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
                {item.text && <p className={cn('mt-2 text-muted-foreground', classes?.text)}>{item.text}</p>}
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'rows':
        return (
          <BlockList stagger={stagger} as="ol" className={p.lines ? ROW_LINE : 'grid gap-y-2'}>
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('grid gap-2 py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]', p.lines && 'border-b border-border', classes?.item)}>
                <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
                {item.text && <p className={cn('text-muted-foreground', classes?.text)}>{item.text}</p>}
              </BlockItem>
            ))}
          </BlockList>
        );
      default:
        return (
          <BlockList stagger={stagger} as="ol" className="border-l-2 border-border">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('relative pl-6 md:pl-8', i ? 'pt-8 md:pt-10' : '', classes?.item)}>
                <span aria-hidden="true" className={cn('absolute -left-[7px] size-3 rounded-[var(--radius-site-value)] bg-[var(--mark)]', i ? 'top-[calc(2rem+0.5em)] md:top-[calc(2.5rem+0.5em)]' : 'top-[0.5em]')} />
                <h3 className={cn('text-[length:var(--type-lede)] leading-[1.45]', classes?.title)}>{item.title}</h3>
                {item.text && <p className={cn('mt-2 max-w-[56ch] text-muted-foreground', classes?.text)}>{item.text}</p>}
              </BlockItem>
            ))}
          </BlockList>
        );
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
