import Link from 'next/link';
import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export function SignOff({
  before,
  address,
  href = '/visit',
  after,
  className,
}: {
  before?: string;
  address: string;
  href?: string;
  after?: string;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <IdeaMark at={6} />
      <p className="max-w-[24ch] text-title font-heading font-normal">
        {before ? <>{before} </> : null}
        <Link href={href} className="underline decoration-2 underline-offset-4 hover:text-mark-text">
          {address}
        </Link>
        {after ? <> {after}</> : null}
      </p>
    </div>
  );
}
