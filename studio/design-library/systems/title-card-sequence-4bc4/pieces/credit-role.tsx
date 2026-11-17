import { cn } from '@/kit';

/** The tracked credit role that sits above every heading. */
export function CreditRole({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn('text-xs uppercase tracking-[0.3em] text-muted', className)}>{text}</p>
  );
}
