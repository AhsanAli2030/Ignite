import { Accordion } from '../Accordion';
import { cn } from '../cn';
import { Reveal } from '../Reveal';
import { BlockItem, BlockList, Frame, moves, type BlockBase } from './Frame';

export interface FaqListProps extends BlockBase {
  variant?: 'accordion' | 'pairs' | 'cards';
  items: { title: string; text: string }[];
}

/** Questions and answers. All of them are in the page's HTML, for search and for readers with no JavaScript. */
export function FaqList(p: FaqListProps) {
  const { variant = 'accordion', items, classes } = p;
  const stagger = moves(p, 'stagger');
  const body = (() => {
    switch (variant) {
      case 'pairs':
        return (
          <BlockList stagger={stagger} className="grid gap-8">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('grid gap-x-6 gap-y-2 md:grid-cols-2', classes?.item)}>
                <h3 className={cn('text-lede', classes?.title)}>{item.title}</h3>
                <p className={cn('text-muted', classes?.text)}>{item.text}</p>
              </BlockItem>
            ))}
          </BlockList>
        );
      case 'cards':
        return (
          <BlockList stagger={stagger} className="grid gap-4 md:grid-cols-2">
            {items.map((item, i) => (
              <BlockItem key={i} stagger={stagger} className={cn('rounded-site bg-surface p-6 md:p-8', classes?.item)}>
                <h3 className={cn('text-lede', classes?.title)}>{item.title}</h3>
                <p className={cn('mt-2 text-muted', classes?.text)}>{item.text}</p>
              </BlockItem>
            ))}
          </BlockList>
        );
      default: {
        const list = <Accordion items={items.map((item) => ({ title: item.title, content: <p>{item.text}</p> }))} defaultOpen={0} />;
        return moves(p, 'reveal') || stagger ? <Reveal>{list}</Reveal> : list;
      }
    }
  })();
  return <Frame {...p}>{body}</Frame>;
}
