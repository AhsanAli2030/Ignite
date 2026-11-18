import { cn } from '@/lib/utils';

/** Kiln Kbd: one cap per key (⌘ K). `hint` caps hide in Simple (the keys still work). */
export function Kbds({ keys, hint, className }: { keys: string[]; hint?: boolean; className?: string }) {
  return (
    <span className={cn('k-kbds', hint && 'k-kbds--hint', className)}>
      {keys.map((k) => <span key={k} className="k-kbd">{k}</span>)}
    </span>
  );
}
