import { Marquee, Section } from '@/kit';

const ORIGINS = ['Guji, Ethiopia', 'Huila, Colombia', 'Nyeri, Kenya', 'Cerrado, Brazil', 'Santa Ana, El Salvador', 'Kayanza, Burundi'];

export function Origins() {
  return (
    <Section tone="accent" pad="none" aria-label="Where this season’s coffee comes from" className="py-5">
      <Marquee speed={56} gap={64}>
        {ORIGINS.map((origin) => (
          <span key={origin} className="font-heading text-[clamp(1.5rem,3vw,2.5rem)] font-medium whitespace-nowrap">
            {origin}
          </span>
        ))}
      </Marquee>
    </Section>
  );
}
