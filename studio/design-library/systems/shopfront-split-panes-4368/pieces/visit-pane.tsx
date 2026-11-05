import { LinkButton, Reveal, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export type OpeningTime = { days: string; times: string };

/**
 * The right-hand half painted in the shopfront's gloss, like the door card by the entrance.
 * Pass only details the site really holds: empty address, hours or phone simply don't show.
 */
export function VisitPane({
  heading,
  invitation,
  address,
  hours,
  phone,
  ctaLabel,
  ctaHref,
  className,
}: {
  heading: string;
  invitation: string;
  address?: string;
  hours?: OpeningTime[];
  phone?: string;
  ctaLabel?: string;
  ctaHref?: string;
  className?: string;
}) {
  return (
    <div
      data-tone="accent"
      className={cn('bg-canvas px-6 py-14 text-ink md:border-l-[6px] md:border-accent md:px-12 md:py-20', className)}
    >
      <Reveal className="max-w-[34rem]">
        <IdeaMark pairs={4} className="h-20 w-auto text-ink" />
        <h2 className="mt-6 max-w-[18ch] font-heading text-title">{heading}</h2>
        <p className="mt-4 text-lede">{invitation}</p>
        {address ? <p className="mt-8 whitespace-pre-line font-heading text-lede">{address}</p> : null}
        {hours && hours.length > 0 ? (
          <ul className="mt-8 divide-y divide-rule border-y border-rule">
            {hours.map((row) => (
              <li key={row.days} className="flex items-baseline justify-between gap-6 py-3">
                <span>{row.days}</span>
                <span className="text-right tabular-nums">{row.times}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {phone ? (
          <p className="mt-6">
            <a href={`tel:${phone.replace(/\s+/g, '')}`} className="tabular-nums underline underline-offset-4">
              {phone}
            </a>
          </p>
        ) : null}
        {ctaLabel && ctaHref ? (
          <LinkButton href={ctaHref} size="lg" className="mt-8">
            {ctaLabel}
          </LinkButton>
        ) : null}
      </Reveal>
    </div>
  );
}
