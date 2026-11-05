import { cn } from '@/lib/utils';

/** Kiln Kbd: one cap per key (⌘ K). `hint` caps hide in Simple (the keys still work). */
export function Kbds({ keys, hint }: { keys: string[]; hint?: boolean }) {
  return (
    <span className={cn('k-kbds', hint && 'k-kbds--hint')}>
      {keys.map((k) => <span key={k} className="k-kbd">{k}</span>)}
    </span>
  );
}
