import { Reveal } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/** The film's sign-off that ends every page: "Fin", one sentence with the email, the name with the cursor after it. */
export function FinCard({
  label = 'Fin',
  lead,
  email,
  name,
}: {
  label?: string;
  lead: string;
  email?: string;
  name: string;
}) {
  return (
    <Reveal className="mx-auto max-w-xl text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-muted">{label}</p>
      <p className="mt-8 text-lede text-muted">
        {lead}
        {email ? (
          <>
            {' '}
            <a
              href={`mailto:${email}`}
              className="break-words text-ink underline decoration-accent underline-offset-8 hover:text-mark-text"
            >
              {email}
            </a>
          </>
        ) : null}
      </p>
      <p className="mt-10 font-heading text-title font-normal tracking-tight">
        {name}
        <IdeaMark />
      </p>
    </Reveal>
  );
}
