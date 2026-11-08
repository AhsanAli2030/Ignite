import { LinkButton, cn } from '@/kit';

/** The site's one button, with a slow pulse behind it. */
export function InviteButton({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <span className={cn('relative inline-block', className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-2 rounded-full bg-accent/40 blur-xl motion-safe:animate-pulse"
        style={{ animationDuration: '2.7s' }}
      />
      <LinkButton href={href} size="lg" className="relative -rotate-1 transition-transform hover:rotate-0">
        {label}
      </LinkButton>
    </span>
  );
}
