import { cn } from '@/kit';

/**
 * The painted line of a band line: the first thing inside every band's Container,
 * spanning its full width, with the band's one- or two-word tracked label.
 *   <BandLine label="Overview" />
 * The h2 follows straight after it.
 */
export function BandLine({ label, className }: { label: string; className?: string }) {
  return (
    <div className={cn('mb-4 border-t-4 border-dashed border-rule pt-4', className)}>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
    </div>
  );
}
