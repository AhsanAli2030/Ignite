import { Container, Reveal, Section, StickySteps } from '@/kit';

const STEPS = [
  {
    title: 'Green coffee arrives in jute',
    text: 'We buy from 38 farms and co-ops, mostly the same ones each year. Every lot is sample-roasted and cupped before we commit to a sack.',
    media: 'unsplash:1447933601403-0c6688de566e',
  },
  {
    title: 'Fourteen minutes on the drum',
    text: 'Our 1950s Probat is slow by modern standards. It takes longer to bring the heat through, which is what keeps these coffees sweet.',
    media: 'unsplash:1514432324607-a09d9b4aefdd',
  },
  {
    title: 'Three days of rest',
    text: 'Fresh coffee is full of gas and tastes thin. We hold each roast for three days, cup it again, and only then does it go on the list.',
    media: 'unsplash:1509042239860-f550ce710b93',
  },
  {
    title: 'Dated, bagged, gone within the week',
    text: 'Every bag carries its roast date. What hasn’t sold after three weeks goes to our own bar and doesn’t go back on the shelf.',
    media: 'unsplash:1495474472287-4d71bcdd2085',
  },
];

export function Roast() {
  return (
    <Section id="roast" tone="surface" pad="lg">
      <Container width="wide">
        <Reveal as="h2" className="max-w-[16ch] text-title font-semibold">
          How a sack becomes a bag
        </Reveal>
        <StickySteps steps={STEPS} className="mt-12 md:mt-0" />
      </Container>
    </Section>
  );
}
