import { Reveal, RollingNumber, Stagger, StaggerItem, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export type HeadToHeadSubject = { name: string; label?: string };

export type HeadToHeadRow = {
  stat: string;
  unit?: string;
  first: string;
  second: string;
  better?: 'first' | 'second';
};

function Figure({ value, plate, rolling }: { value: string; plate: boolean; rolling: boolean }) {
  const rolls = rolling && /^[£$€]?\d[\d,.]*$/.test(value);
  return (
    <span
      className={cn(
        'inline-block max-w-full break-words font-heading text-2xl font-normal tabular-nums md:text-5xl',
        plate && 'bg-accent px-2 text-accent-ink',
      )}
    >
      {rolls ? <RollingNumber value={value} /> : value}
    </span>
  );
}

function SubjectHead({ subject, from }: { subject: HeadToHeadSubject; from: number }) {
  return (
    <Reveal x={from} y={0}>
      {subject.label ? (
        <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.18em] text-muted">
          {subject.label}
        </span>
      ) : null}
      <span className="block break-words font-heading text-xl font-normal uppercase leading-none md:text-4xl">
        {subject.name}
      </span>
    </Reveal>
  );
}

/**
 * The signature table: the first entry on the left, the second on the right, on the same row.
 * Figures go in as plain strings ("649"), units in `unit`, so they can roll.
 * `better` puts a figure on the highlight plate: only where the plan says which.
 * `rolling` once a page, on the head-to-head that matters.
 */
export function HeadToHead({
  first,
  second,
  rows,
  statLabel,
  caption,
  rolling = false,
  className,
}: {
  first: HeadToHeadSubject;
  second: HeadToHeadSubject;
  rows: HeadToHeadRow[];
  statLabel: string;
  caption?: string;
  rolling?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('overflow-x-clip', className)}>
      <table className="w-full table-fixed border-collapse text-left">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b-2 border-ink">
            <th scope="col" className="w-[28%] py-3 pr-3 align-bottom font-normal">
              <span className="sr-only">{statLabel}</span>
              <IdeaMark size={44} />
            </th>
            <th scope="col" className="py-3 pr-3 align-bottom text-left font-normal">
              <SubjectHead subject={first} from={-40} />
            </th>
            <th scope="col" className="py-3 pr-3 align-bottom text-left font-normal">
              <SubjectHead subject={second} from={40} />
            </th>
          </tr>
        </thead>
        <Stagger as="tbody" gap={0.06}>
          {rows.map((row) => (
            <StaggerItem as="tr" key={row.stat} className="border-b border-rule">
              <th scope="row" className="py-3 pr-3 text-left align-baseline font-normal">
                <span className="block break-words text-xs font-semibold uppercase tracking-[0.18em] text-muted">
                  {row.stat}
                  {row.unit ? <span className="block font-normal normal-case tracking-normal">{row.unit}</span> : null}
                </span>
              </th>
              <td className="py-3 pr-3 text-left align-baseline">
                <Figure value={row.first} plate={row.better === 'first'} rolling={rolling} />
              </td>
              <td className="py-3 pr-3 text-left align-baseline">
                <Figure value={row.second} plate={row.better === 'second'} rolling={rolling} />
              </td>
            </StaggerItem>
          ))}
        </Stagger>
      </table>
    </div>
  );
}
