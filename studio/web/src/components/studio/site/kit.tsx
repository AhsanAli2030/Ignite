'use client';

/**
 * The kit a website uses: film, depth and live 3D, chosen by Studio from what the organisation needs, why, and what
 * the person's own words said about it (which always win). Nothing here is a switch: the person says it in their words
 * (the interview, the Brief's Motion) or uploads their own clips and 3D models.
 */
import { Minus, Plus } from 'lucide-react';
import { PART_LABEL, partsLabel, stylesOf, type SiteBrief } from 'studio-shared';
import { cn } from '@/lib/utils';

export function KitSummary({ brief, className }: { brief: SiteBrief; className?: string }) {
  const parts = stylesOf(brief);
  const said = brief.kit.said.slice(-3);
  if (!brief.kit.decided && !parts.length && !said.length) return null;
  return (
    <div className={cn('space-y-2', className)}>
      <p className="text-[0.9375rem] leading-relaxed">
        <span className="text-foreground">{parts.length ? partsLabel(parts) : 'The ordinary moves only'}</span>
        {brief.kit.why ? <span className="text-muted-foreground"> — {brief.kit.why}</span> : null}
      </p>
      {said.length > 0 && (
        <ul className="space-y-1" aria-label="What you said about it">
          {said.map((s) => (
            <li key={s.text} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta text-muted-foreground">
              <span>“{s.text}”</span>
              {s.ask.map((x) => <span key={`a${x}`} className="inline-flex items-center gap-0.5 text-foreground"><Plus className="size-3" aria-hidden />{PART_LABEL[x]}</span>)}
              {s.refuse.map((x) => <span key={`r${x}`} className="inline-flex items-center gap-0.5"><Minus className="size-3" aria-hidden />{PART_LABEL[x]}</span>)}
              {s.plain && <span>a plain site</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Film added", "Live 3D taken out": what a save or an upload changed, or null. */
export function kitChange(before: SiteBrief['experience'], after: SiteBrief['experience']): string | null {
  const added = after.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !after.includes(x));
  if (!added.length && !removed.length) return null;
  return [added.length ? `${partsLabel(added)} added` : '', removed.length ? `${partsLabel(removed)} taken out` : ''].filter(Boolean).join(', ');
}
