import type { Metadata } from 'next';
import { CardStack3D, Carousel3D, Container, DepthDolly, DepthFloor, DepthScene, LinkButton, Photo, Section, TiltReveal, Type3D } from '@/kit';

export const metadata: Metadata = { title: 'Kit depth', robots: { index: false } };

const ROOMS = [
  { title: 'The courtyard', text: 'Olive trees, a long table, and the evening sun on the stone.', media: 'unsplash:1600585154340-be6161a56a0c' },
  { title: 'The library', text: 'Four thousand books and a fire that is lit every night from October.', media: 'unsplash:1497366216548-37526070297c' },
  { title: 'The kitchen', text: 'A wood oven, a copper bar, and bread at seven.', media: 'unsplash:1495474472287-4d71bcdd2085' },
  { title: 'The roof', text: 'Twelve loungers, a plunge pool and the whole valley below.' },
];

/** The 3D parallax pieces, for depth sites only: what kit-fit measures (`--pages /kit/depth`). */
export default function KitDepth() {
  return (
    <div data-gallery-tone="canvas">
      <div data-gallery-piece="DepthScene">
        <DepthScene layers={[{ src: 'unsplash:1600585154340-be6161a56a0c', z: 800 }, { src: 'unsplash:1497366216548-37526070297c', z: 260, className: 'right-[8%] bottom-[10%] hidden w-[30%] aspect-[3/4] overflow-hidden rounded-site md:block' }]} priority className="min-h-[92svh]">
          <Container className="pb-[clamp(3rem,8vw,6rem)]">
            <h1 className="max-w-4xl font-heading text-display">A house built around a courtyard</h1>
            <p className="mt-6 max-w-xl text-lede">Nine rooms in the hills above Lucca, open from April to October.</p>
            <div className="mt-8"><LinkButton href="/stay" size="lg">See the rooms</LinkButton></div>
          </Container>
        </DepthScene>
      </div>
      <Section tone="canvas" data-gallery-piece="Type3D">
        <Container><Type3D as="h2" text="Slow mornings, long evenings, nothing in between" className="max-w-4xl font-heading text-display" /></Container>
      </Section>
      <Section tone="surface" data-gallery-piece="TiltReveal">
        <Container className="grid gap-10 md:grid-cols-2 md:items-center">
          <div><h2 className="font-heading text-title">Every room faces the valley</h2><p className="mt-4 text-lede text-muted">Shutters, linen, a desk by the window and nothing else.</p></div>
          <TiltReveal><Photo src="unsplash:1497366216548-37526070297c" alt="A room with a long window" aspect="4/3" className="rounded-site" /></TiltReveal>
        </Container>
      </Section>
      <div data-gallery-piece="DepthDolly"><DepthDolly frames={ROOMS} /></div>
      <Section tone="canvas" pad="sm" data-gallery-piece="CardStack3D">
        <Container><h2 className="mb-8 font-heading text-title">How a stay works</h2></Container>
        <CardStack3D items={[{ eyebrow: 'Step 1', title: 'Choose your dates', text: 'Two nights at least, from April to October.' }, { eyebrow: 'Step 2', title: 'We plan the days', text: 'Walks, cellars, a cooking morning: as much or as little as you like.', media: 'unsplash:1495474472287-4d71bcdd2085' }, { eyebrow: 'Step 3', title: 'Arrive by the old road', text: 'We meet you at Lucca station with the car.' }]} />
      </Section>
      <div data-gallery-piece="Carousel3D">
        <Carousel3D heading="The nine rooms" items={['Olive', 'Fig', 'Laurel', 'Cypress', 'Juniper', 'Myrtle'].map((t, i) => ({ title: t, text: `${2 + (i % 3)} guests · from €${190 + i * 20}`, media: i % 2 ? 'unsplash:1600585154340-be6161a56a0c' : 'unsplash:1497366216548-37526070297c' }))} />
      </div>
      <Section tone="ink" pad="lg" data-gallery-piece="DepthFloor">
        <DepthFloor />
        <Container className="relative"><h2 className="max-w-2xl font-heading text-title">Forty minutes from the sea, an hour from Florence</h2></Container>
      </Section>
    </div>
  );
}
