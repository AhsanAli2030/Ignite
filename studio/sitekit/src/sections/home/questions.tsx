import { Accordion, Container, Section } from '@/kit';

const QUESTIONS = [
  {
    title: 'Whole bean or ground?',
    content: 'Whole bean unless you ask otherwise. Ground coffee loses most of what you paid for within a couple of days, so we grind to order and only for filter or cafetière.',
  },
  {
    title: 'How long does a bag keep?',
    content: 'It’s at its best between one and four weeks after the roast date printed on the bag. Keep it sealed, somewhere cool, and out of the fridge.',
  },
  {
    title: 'Do you post?',
    content: 'Yes, anywhere in the UK, on the day after each roast. Postage is free on two bags or more.',
  },
  {
    title: 'Can I buy for my café?',
    content: 'We supply about a dozen cafés and offices, and we come and set up the grinder ourselves. Send an enquiry from the Visit page and we’ll send our current list.',
  },
];

export function Questions() {
  return (
    <Section id="questions" pad="lg" tone="surface">
      <Container width="wide" className="grid gap-10 md:grid-cols-12">
        <h2 className="text-title font-semibold md:col-span-5">Questions people ask at the bar</h2>
        <Accordion items={QUESTIONS} single defaultOpen={0} className="md:col-span-7" />
      </Container>
    </Section>
  );
}
