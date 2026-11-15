import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

type PieceTicketProps = {
  /** The piece's name: its card is punched from it. */
  name: string;
  /** Who made it. */
  maker?: string;
  /** Its era or year, e.g. "1958" or "New, 2025". */
  era?: string;
  /** One line on why it lasts. */
  line: string;
  /** Where it sits: on a canvas band use 'surface', on a surface band use 'canvas'. */
  on?: 'surface' | 'canvas';
  className?: string;
};

/** The small story ticket under a piece's name, marked with the idea mark. */
export function PieceTicket({ name, maker, era, line, on = 'surface', className }: PieceTicketProps) {
  const meta = [maker, era].filter(Boolean).join(' · ');
  return (
    <div
      className={cn(
        'mx-auto mt-4 flex max-w-md items-center gap-4 rounded-site px-5 py-3 text-left text-muted',
        on === 'surface' ? 'bg-surface' : 'bg-canvas',
        className,
      )}
    >
      <IdeaMark pattern={name} columns={6} rows={3} className="w-14 shrink-0" />
      <div className="min-w-0">
        {meta ? <p className="text-sm italic text-mark-text tabular-nums">{meta}</p> : null}
        <p className="text-base leading-snug">{line}</p>
      </div>
    </div>
  );
}
