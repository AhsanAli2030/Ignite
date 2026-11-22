import { Reveal, cn } from '@/kit';

/**
 * The detail sheet: steps, fees and at-a-glance answers, as a two- or
 * three-column table at full Container width. On a phone a third column folds in
 * beneath the second, so nothing gets squeezed.
 *
 * <DetailSheet
 *   lead="number"
 *   columns={['Step', 'What you do', 'What happens next']}
 *   rows={[['1', '…', '…'], ['2', '…', '…']]}
 * />
 * `lead="number"` sets a narrow first column in the heading face; `lead="word"` a wider one for short phrases.
 */
export function DetailSheet({
  columns,
  rows,
  lead = 'number',
  className,
}: {
  columns: string[];
  rows: string[][];
  lead?: 'number' | 'word';
  className?: string;
}) {
  const th = 'border-b border-rule pb-3 pr-4 align-bottom text-xs font-semibold uppercase tracking-[0.18em] text-muted';
  const hasThird = columns.length > 2;
  return (
    <Reveal className={className}>
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr>
            <th scope="col" className={cn(th, lead === 'number' ? 'w-16 md:w-24' : 'w-1/3 md:w-1/4')}>{columns[0]}</th>
            <th scope="col" className={th}>{columns[1]}</th>
            {hasThird ? <th scope="col" className={cn(th, 'hidden md:table-cell')}>{columns[2]}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join('|')} className="border-b border-rule align-top">
              <td className={cn('py-4 pr-4 font-heading tabular-nums', lead === 'number' ? 'text-3xl' : 'text-xl')}>{r[0]}</td>
              <td className="py-4 pr-4">
                <p>{r[1]}</p>
                {hasThird ? <p className="mt-2 text-muted md:hidden">{r[2]}</p> : null}
              </td>
              {hasThird ? <td className="hidden py-4 pr-4 text-muted md:table-cell">{r[2]}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </Reveal>
  );
}
