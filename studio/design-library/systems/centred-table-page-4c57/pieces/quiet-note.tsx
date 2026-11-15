import { cn } from '@/kit';

type Props = {
  text: string;
  by?: string;
  className?: string;
};

export function QuietNote({ text, by, className }: Props) {
  return (
    <div className={cn('text-center', className)}>
      <div aria-hidden className="mx-auto mb-10 w-16 border-t border-rule" />
      <p className="mx-auto max-w-[56ch] text-lede text-muted">{text}</p>
      {by ? <p className="mt-4 font-mono text-sm text-muted">{by}</p> : null}
    </div>
  );
}
