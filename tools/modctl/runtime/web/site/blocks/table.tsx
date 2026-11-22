// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import type { ReactNode } from 'react';
import { cn } from '../cn';
import { Stagger, StaggerItem } from '../Stagger';

export type TableColumn = { label: string; align?: 'left' | 'right' | 'center'; highlight?: boolean };

const ALIGN = { left: 'md:text-left', right: 'md:text-right', center: 'md:text-center' } as const;

/**
 * A real table on a wide screen, stacked rows on a phone, its rows arriving one after another if the section has that move.
 * A phone reads each cell beside its column's name, so nothing has to scroll sideways.
 */
export function RowTable({ columns, rows, caption, lines = true, stagger, rowHeading = true, className, cellClassName }: {
  columns: TableColumn[]; rows: ReactNode[][]; caption?: string; lines?: boolean; stagger?: boolean; rowHeading?: boolean; className?: string; cellClassName?: string;
}) {
  const Body = stagger ? Stagger : 'tbody';
  const Row = stagger ? StaggerItem : 'tr';
  return (
    <table className={cn('w-full border-collapse text-left', className)}>
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead className="sr-only md:not-sr-only">
        <tr className={cn(lines && 'md:border-b md:border-border')}>
          {columns.map((c, i) => (
            <th key={i} scope="col" className={cn('pb-3 pr-6 text-sm font-medium text-muted-foreground last:pr-0', ALIGN[c.align ?? 'left'], c.highlight && 'md:rounded-t-site md:bg-card md:px-4 md:pt-3 md:text-foreground')}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <Body {...(stagger ? { as: 'tbody' as const } : {})}>
        {rows.map((cells, r) => (
          <Row key={r} {...(stagger ? { as: 'tr' as const } : {})} className={cn('block py-4 transition-colors duration-200 md:table-row md:py-0 md:hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)]', lines ? 'border-b border-border' : 'mb-2')}>
            {cells.map((cell, c) => {
              const col = columns[c];
              const Cell = rowHeading && c === 0 ? 'th' : 'td';
              return (
                <Cell key={c} {...(Cell === 'th' ? { scope: 'row' as const } : {})} className={cn('flex items-baseline justify-between gap-6 py-1 font-normal md:table-cell md:py-4 md:pr-6 md:align-top md:last:pr-0', ALIGN[col?.align ?? 'left'], col?.highlight && 'md:bg-card md:px-4 md:text-foreground', cellClassName)}>
                  {c > 0 && <span aria-hidden="true" className="text-sm text-muted-foreground md:hidden">{col?.label}</span>}
                  <span className={cn('min-w-0', c === 0 ? 'text-[length:var(--type-lede)] leading-[1.45] md:text-base md:font-medium' : 'text-right md:text-inherit')}>{cell}</span>
                </Cell>
              );
            })}
          </Row>
        ))}
      </Body>
    </table>
  );
}
