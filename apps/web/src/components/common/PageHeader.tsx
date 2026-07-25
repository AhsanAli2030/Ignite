/**
 * Page header — the standard top-of-page band for every workroom screen.
 * Title in DESIGN heading-lg (18px/700), description in ink-mute, hairline underline.
 */

import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex items-start justify-between gap-4 border-b border-border px-6 py-4', className)}>
      <div className="space-y-0.5">
        <h1 className="text-[18px] font-bold leading-tight text-foreground">{title}</h1>
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
