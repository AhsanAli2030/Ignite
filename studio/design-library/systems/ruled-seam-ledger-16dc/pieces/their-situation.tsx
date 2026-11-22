import { Reveal } from '@/kit';

export function TheirSituation({
  level = 'h2',
  text,
  line,
}: {
  level?: 'h1' | 'h2';
  text: string;
  /** One line beneath the heading, in the same half of the page. */
  line?: string;
}) {
  return (
    <Reveal y={8} className="md:pr-16">
      {level === 'h1' ? (
        <h1 className="max-w-[18ch] font-heading text-display font-normal text-ink">{text}</h1>
      ) : (
        <h2 className="max-w-[18ch] font-heading text-title font-normal text-ink">{text}</h2>
      )}
      {line ? <p className="mt-6 max-w-[46ch] text-lede text-muted">{line}</p> : null}
    </Reveal>
  );
}
