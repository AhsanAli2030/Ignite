import { Reveal, cn } from '@/kit';

export function BigAnswer({
  title,
  text,
  as = 'h3',
  className,
}: {
  title: string;
  text: string;
  as?: 'h2' | 'h3' | 'h4' | 'p';
  className?: string;
}) {
  return (
    <Reveal y={40} scale={0.97} className={cn('mx-auto max-w-3xl text-center', className)}>
      <div>
        <Reveal as={as} className="font-heading text-display font-semibold tracking-tight text-balance">
          {title}
        </Reveal>
        <p className="mx-auto mt-6 max-w-[34ch] text-lede text-muted">{text}</p>
      </div>
    </Reveal>
  );
}