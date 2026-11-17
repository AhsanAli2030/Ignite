import Link from 'next/link';
import { cn } from '@/kit';

/** One end-credit line: a tracked role over a title in the heading face, one muted line beneath. Use inside a ul with divide-y divide-rule. */
export function CreditRow({
  role,
  title,
  line,
  href,
  className,
}: {
  role: string;
  title: string;
  line?: string;
  href?: string;
  className?: string;
}) {
  return (
    <li className={cn('py-6 text-center', className)}>
      <p className="text-xs uppercase tracking-[0.3em] text-muted">{role}</p>
      <h3 className="mx-auto mt-3 max-w-[22ch] font-heading text-title font-normal tracking-tight">
        {href ? (
          <Link href={href} className="underline decoration-accent underline-offset-8 hover:text-mark-text">
            {title}
          </Link>
        ) : (
          title
        )}
      </h3>
      {line ? <p className="mx-auto mt-2 max-w-xl text-muted">{line}</p> : null}
    </li>
  );
}
