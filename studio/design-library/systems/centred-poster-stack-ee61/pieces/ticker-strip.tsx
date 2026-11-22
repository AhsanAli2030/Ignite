import { Marquee, Section } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/**
 * The breather between tall posters: a racing accent strip of poster phrases,
 * names or dates, with the idea mark between each one.
 */
export function TickerStrip({
  phrases,
  speed = 140,
  reverse = false,
}: {
  phrases: string[];
  speed?: number;
  reverse?: boolean;
}) {
  return (
    <Section tone="accent" pad="sm" className="overflow-hidden">
      <Marquee speed={speed} reverse={reverse} gap={32}>
        {phrases.map((phrase) => (
          <span key={phrase} className="flex items-center gap-8 whitespace-nowrap font-heading text-title uppercase">
            {phrase}
            <IdeaMark still className="h-[0.8em]" />
          </span>
        ))}
      </Marquee>
    </Section>
  );
}
