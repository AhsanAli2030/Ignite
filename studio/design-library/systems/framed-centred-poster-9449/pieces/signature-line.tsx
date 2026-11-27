import { Reveal, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export function SignatureLine({
  line,
  email,
  className,
}: {
  line: string;
  email?: string;
  className?: string;
}) {
  return (
    <Reveal className={cn('mx-auto max-w-3xl text-center', className)}>
      <div>
        <IdeaMark trail={false} className="mx-auto mb-6 w-16" />
        <p className="text-lede text-ink text-balance">{line}</p>
        {email ? (
          <p className="mt-3 text-lede">
            <a href={`mailto:${email}`} className="underline underline-offset-4 decoration-2 hover:decoration-mark">
              {email}
            </a>
          </p>
        ) : null}
      </div>
    </Reveal>
  );
}