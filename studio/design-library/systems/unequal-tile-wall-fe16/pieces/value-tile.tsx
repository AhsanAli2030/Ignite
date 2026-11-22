import { Section, cn } from '@/kit';

type ValueTileProps = {
  /** The quantity and its unit, in sentence case: 'Quantity, unit'. */
  label: string;
  /** The reading as it is read. A dash until live data is connected. */
  value?: string;
  /** Where it comes from or what it means, in a few plain words. */
  note?: string;
  tone?: 'surface' | 'ink' | 'accent';
  size?: 'regular' | 'large';
  /** Grid spans and heights in the wall. */
  className?: string;
};

/** One value in the wall: its name at the top, its figure pinned to the foot. */
export function ValueTile({ label, value = '—', note, tone = 'surface', size = 'regular', className }: ValueTileProps) {
  return (
    <Section as="div" tone={tone} pad="none" className={cn('col-span-2 min-w-0 rounded-site p-5 md:p-7', className)}>
      <div className="flex h-full flex-col justify-between gap-8">
        <p className="max-w-prose text-sm text-muted">{label}</p>
        <div>
          <p className={cn('font-heading font-medium tabular-nums', size === 'large' ? 'text-display' : 'text-title')}>{value}</p>
          {note ? <p className="mt-2 max-w-prose text-sm text-muted">{note}</p> : null}
        </div>
      </div>
    </Section>
  );
}
