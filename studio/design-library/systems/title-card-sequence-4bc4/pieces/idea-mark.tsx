import { cn } from '@/kit';

/** The lamp-gold block cursor that ends every title card. Sized in em, so it follows the heading it sits in. */
export function IdeaMark({ blink = true, className }: { blink?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'ml-[0.12em] inline-block h-[0.82em] w-[0.42em] translate-y-[0.08em] rounded-[1px] bg-mark align-baseline',
        blink && 'motion-safe:animate-pulse',
        className,
      )}
    />
  );
}
