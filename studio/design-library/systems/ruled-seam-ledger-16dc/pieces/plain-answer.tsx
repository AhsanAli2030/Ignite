import Link from 'next/link';
import { LinkButton, Reveal } from '@/kit';

export function PlainAnswer({
  text,
  action,
  link,
}: {
  text: string;
  /** The section's one solid button. */
  action?: { label: string; href: string };
  /** A quiet text link beneath the answer. */
  link?: { label: string; href: string };
}) {
  return (
    <Reveal y={8} delay={0.12} className="md:pl-16">
      <p className="max-w-[46ch] text-lede text-ink">{text}</p>
      {action ? (
        <LinkButton
          href={action.href}
          size="lg"
          className="mt-8 h-auto max-w-full whitespace-normal text-left transition-opacity hover:opacity-90"
        >
          {action.label}
        </LinkButton>
      ) : null}
      {link ? (
        <p className="mt-6">
          <Link
            href={link.href}
            className="text-mark-text underline underline-offset-4 hover:decoration-2"
          >
            {link.label}
          </Link>
        </p>
      ) : null}
    </Reveal>
  );
}
