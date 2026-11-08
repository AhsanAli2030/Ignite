import { cn } from '@/kit';

type IdeaMarkProps = {
  /** Lights one tine in the mark colour: the part this band belongs to. */
  day?: 1 | 2 | 3;
  /** `bar` is the standard printer's bar; `poster` doubles its weight. */
  size?: 'bar' | 'poster';
  className?: string;
};

const TINES = [1, 2, 3] as const;

export function IdeaMark({ day, size = 'bar', className }: IdeaMarkProps) {
  const poster = size === 'poster';
  const tine = poster ? 'h-4 md:h-7' : 'h-2 md:h-3.5';

  return (
    <div
      aria-hidden="true"
      className={cn('flex w-full items-center', poster ? 'h-20 md:h-[140px]' : 'h-10 md:h-[70px]', className)}
    >
      <div
        className={cn(
          'min-w-0 flex-1 border-current',
          poster ? 'border-t-[16px] md:border-t-[28px]' : 'border-t-8 md:border-t-[14px]',
        )}
      />
      <div className={cn('h-full shrink-0 bg-current', poster ? 'w-4 md:w-7' : 'w-2 md:w-3.5')} />
      <div className="flex h-full w-[22%] shrink-0 flex-col justify-between md:w-[14%]">
        {TINES.map((t) => (
          <div key={t} className={cn(tine, 'w-full', day === t ? 'bg-mark' : 'bg-current')} />
        ))}
      </div>
    </div>
  );
}
