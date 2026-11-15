import { cn } from '@/kit';

type Props = {
  /** e.g. "Sheet 02" */
  sheet: string;
  /** e.g. "Work" */
  title: string;
  className?: string;
};

/** The one line above a heading: a short accent rule and the sheet's reference, sentence case. */
export function SheetReference({ sheet, title, className }: Props) {
  return (
    <p className={cn('flex items-center gap-3 text-sm text-muted', className)}>
      <span aria-hidden="true" className="h-px w-6 shrink-0 bg-mark" />
      <span className="tabular-nums">
        {sheet}, {title}
      </span>
    </p>
  );
}
