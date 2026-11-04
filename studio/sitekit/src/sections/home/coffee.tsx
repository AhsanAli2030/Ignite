import { Container, Reveal, Section, Stagger, StaggerItem } from '@/kit';

const COFFEES = [
  { name: 'Guji natural', origin: 'Ethiopia', notes: 'Bergamot, apricot, black tea', price: '£13.50' },
  { name: 'La Palma washed', origin: 'Colombia', notes: 'Red apple, cane sugar, cocoa', price: '£12.00' },
  { name: 'Gatomboya AA', origin: 'Kenya', notes: 'Blackcurrant, grapefruit, tomato vine', price: '£15.50' },
  { name: 'Fazenda Pedra', origin: 'Brazil', notes: 'Hazelnut, milk chocolate, orange peel', price: '£10.50' },
];

export function Coffee() {
  return (
    <Section id="coffee" pad="lg">
      <Container width="wide">
        <Reveal as="h2" className="max-w-[18ch] text-title font-semibold">
          This week’s list, in 250 g bags
        </Reveal>
        <Stagger as="ul" className="mt-12 border-t border-rule">
          {COFFEES.map((coffee) => (
            <StaggerItem as="li" key={coffee.name} className="grid gap-x-8 gap-y-1 border-b border-rule py-6 md:grid-cols-12 md:items-baseline">
              <h3 className="font-heading text-[clamp(1.5rem,1.2rem+1.2vw,2.25rem)] font-medium md:col-span-5">{coffee.name}</h3>
              <p className="text-muted md:col-span-2">{coffee.origin}</p>
              <p className="text-muted md:col-span-4">{coffee.notes}</p>
              <p className="font-medium tabular-nums md:col-span-1 md:text-right">{coffee.price}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
