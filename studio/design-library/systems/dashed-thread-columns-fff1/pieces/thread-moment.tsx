import type { ReactNode } from 'react';
import { cn } from '@/kit';
import { Knot } from '@/components/idea-mark';

/**
 * One item, hanging from the thread by a knot.
 * Use it inside the thread column. `indent` moves the words only, so the flame stays on the line.
 * `fold` makes it a details element, for FAQs.
 */
export function ThreadMoment({
  title,
  text,
  indent = false,
  fold = false,
  children,
  className,
}: {
  title: string;
  text?: string;
  indent?: boolean;
  fold?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const body = (
    <>
      {text ? <p className="mt-3 max-w-lg text-muted">{text}</p> : null}
      {children}
    </>
  );

  return (
    <div className={cn('relative', className)}>
      <Knot className="absolute -left-[calc(2rem+7px)] top-1 size-3.5 md:-left-[calc(3.5rem+7px)]" />
      <div className={cn(indent && 'md:ml-16')}>
        {fold ? (
          <details className="group">
            <summary className="cursor-pointer list-none font-heading text-2xl font-normal decoration-dashed underline-offset-4 hover:underline group-open:italic [&::-webkit-details-marker]:hidden">
              {title}
            </summary>
            {body}
          </details>
        ) : (
          <>
            <h3 className="font-heading text-2xl font-normal">{title}</h3>
            {body}
          </>
        )}
      </div>
    </div>
  );
}
