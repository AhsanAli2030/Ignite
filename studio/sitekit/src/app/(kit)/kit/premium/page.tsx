import type { Metadata } from 'next';
import { Container, Landscape, LinkButton, PartsBreakdown, ProductViewer, Section, Showreel, TitleKnockout } from '@/kit';

export const metadata: Metadata = { title: 'Kit premium', robots: { index: false } };

/**
 * A Premium page: the three styles' pieces in one sequence, a calm section between each, the way a Premium plan places
 * them. It proves they live together: one page-wide pause switch for the clips, pinned film and depth pieces one after
 * another, live 3D beside them, the same model taken apart and then held. What kit-fit measures (`--pages /kit/premium`).
 * `?only=` shows some of them, by piece name.
 */
export default async function KitPremium({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  const only = (await searchParams).only?.split(',');
  const show = (...names: string[]) => !only || names.some((n) => only.includes(n));
  const calm = (id: string, text: string) => (
    <Section tone="canvas" data-gallery-piece="Calm" id={id}>
      <Container><p className="max-w-2xl text-lede">{text}</p></Container>
    </Section>
  );
  return (
    <div data-gallery-tone="canvas">
      {show('Showreel') && (
        <div data-gallery-piece="Showreel">
          <Showreel src="video:reel" priority film>
            <h1 className="font-heading text-display">The Mark II, made by hand</h1>
            <p className="mt-4 max-w-xl text-lede text-muted">A rangefinder milled from one block of brass, in a workshop by the river.</p>
            <div className="mt-8"><LinkButton href="/order" size="lg">Order yours</LinkButton></div>
          </Showreel>
        </div>
      )}
      {calm('story', 'Every camera is built by one person, start to finish, in about three weeks.')}
      {show('PartsBreakdown') && (
        <div data-gallery-piece="PartsBreakdown">
          <PartsBreakdown
            model="model:camera"
            eyebrow="Inside the Mark II"
            heading="Five parts, nothing you don't need"
            items={[
              { title: 'Fast 50 mm lens', text: 'Sharp wide open at f/1.4, with a long, smooth focus throw.', part: 1 },
              { title: 'Leather strap', text: 'Hand-stitched, and long enough to wear across you.', part: 2 },
              { title: 'Glass', text: 'Six elements in four groups, coated against flare.', part: 3 },
              { title: 'Body cap', text: 'Keeps the dust out when the lens is off.', part: 4 },
              { title: 'Brass body', text: 'Milled from one block, then wrapped in leatherette.', part: 5 },
            ]}
          />
        </div>
      )}
      {calm('weight', 'It weighs 640 grams with the lens on: heavy enough to hold still, light enough to carry all day.')}
      {show('ProductViewer') && (
        <Section tone="canvas" data-gallery-piece="ProductViewer">
          <Container>
            <h2 className="font-heading text-title">Now hold it</h2>
            <p className="mt-3 max-w-xl text-lede text-muted">Turn it round, zoom in on the dials.</p>
            <ProductViewer model="model:camera" className="mt-10" />
          </Container>
        </Section>
      )}
      {calm('workshop', 'The workshop is open on Saturdays: come and see one being made.')}
      {show('TitleKnockout') && (
        <div data-gallery-piece="TitleKnockout">
          <TitleKnockout src="video:fire" word="Forge" line="The brass is annealed by hand, over fire." zoom>
            <Container><h3 className="max-w-2xl font-heading text-title">Into the workshop</h3><p className="mt-3 max-w-xl text-lede text-muted">Three people, two lathes, one camera at a time.</p></Container>
          </TitleKnockout>
        </div>
      )}
      {calm('promise', 'Every Mark II is repaired free for as long as you own it.')}
      {show('Landscape') && (
        <div data-gallery-piece="Landscape">
          <Landscape kind="hills" finish="painted" hour="dusk" height="tall" atmosphere="dust">
            <Container className="pt-[clamp(6rem,14vh,9rem)]">
              <h2 className="max-w-3xl font-heading text-title">Take it where the light is</h2>
              <div className="mt-8"><LinkButton href="/order" size="lg">Order yours</LinkButton></div>
            </Container>
          </Landscape>
        </div>
      )}
      {calm('end', 'Made in Bristol. Shipped in a wooden box, with a roll of film.')}
    </div>
  );
}
