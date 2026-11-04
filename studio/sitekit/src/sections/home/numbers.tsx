import { Container, CountUp, Section, Stagger, StaggerItem } from '@/kit';

const FIGURES = [
  { value: '38', label: 'farms and co-ops we buy from directly' },
  { value: '2,400', label: 'kilos of green coffee roasted last year' },
  { value: '24 h', label: 'from the cooling tray to the post' },
  { value: '£13.50', label: 'for a typical 250 g bag, about 15 cups' },
];

export function Numbers() {
  return (
    <Section tone="ink" pad="lg">
      <Container width="wide">
        <Stagger as="ul" className="grid gap-y-10 md:grid-cols-2 md:gap-x-16 md:gap-y-16">
          {FIGURES.map((figure) => (
            <StaggerItem as="li" key={figure.label} className="border-t border-rule pt-6">
              <p className="text-display font-semibold">
                <CountUp value={figure.value} />
              </p>
              <p className="mt-3 max-w-[22rem] text-lede text-muted">{figure.label}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
