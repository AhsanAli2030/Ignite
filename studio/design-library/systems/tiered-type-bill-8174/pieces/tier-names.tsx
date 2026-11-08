import { Reveal, cn } from '@/kit';

type TierNamesProps = {
  names: string[];
  /** 1 and 2 stack one name per line; 3 runs inline, split by a slash. */
  tier?: 1 | 2 | 3;
  className?: string;
};

const SIZE = {
  1: 'text-[clamp(3.5rem,17vw,16rem)] leading-[0.84]',
  2: 'text-[clamp(2.5rem,10vw,9rem)] leading-[0.88]',
  3: 'text-[clamp(1.75rem,5.5vw,4.5rem)] leading-none',
} as const;

const NAME = 'inline-block max-w-full break-words transition-transform duration-200 hover:translate-x-3 hover:text-mark';

export function TierNames({ names, tier = 2, className }: TierNamesProps) {
  const inline = tier === 3;

  return (
    <ul
      className={cn(
        'font-heading font-normal uppercase text-left',
        SIZE[tier],
        inline ? 'flex flex-wrap gap-x-4 gap-y-1' : 'flex flex-col gap-0',
        className,
      )}
    >
      {names.map((name, i) => (
        <Reveal
          as="li"
          key={name}
          x={-96}
          y={0}
          delay={Math.min(i * 0.05, 0.3)}
          className={cn('min-w-0 max-w-full', inline && 'flex items-baseline gap-x-4')}
        >
          <span className={NAME}>{name}</span>
          {inline && i < names.length - 1 ? (
            <span aria-hidden="true" className="text-mark">
              /
            </span>
          ) : null}
        </Reveal>
      ))}
    </ul>
  );
}
