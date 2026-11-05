import { cn } from '@/lib/utils';

const SIZE = { sm: 'k-i--sm', md: '', lg: 'k-i--lg' } as const;

/** A Phosphor Light glyph from Kiln's sprite (`#ph-<name>`, injected by the runtime). Decorative: the control around it carries the label. */
export function Icon({ name, size = 'md', className }: { name: string; size?: keyof typeof SIZE; className?: string }) {
  return (
    <svg className={cn('k-i', SIZE[size], className)} aria-hidden="true">
      <use href={`#ph-${name}`} />
    </svg>
  );
}
