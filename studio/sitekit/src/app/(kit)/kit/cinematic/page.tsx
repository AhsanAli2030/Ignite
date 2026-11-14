import type { Metadata } from 'next';
import { BackgroundVideo, Container, LinkButton, ParallaxLayers, ScrollVideo, Section, VideoBand } from '@/kit';

export const metadata: Metadata = { title: 'Kit cinematic', robots: { index: false } };

/**
 * The cinematic pieces, for cinematic sites only: what kit-fit measures. They carry their own (ink) tone, so they are
 * shown once rather than on every tone. The clip is the kit's sample, drawn by ffmpeg.
 */
export default function KitCinematic() {
  return (
    <div data-gallery-tone="ink">
      <div data-gallery-piece="VideoBand.tall">
        <VideoBand src="video:sample" height="tall" priority>
          <h1 className="max-w-4xl font-heading text-display">Surf lessons at first light</h1>
          <p className="mt-6 max-w-xl text-lede">Small groups, warm suits, and a coach in the water with you.</p>
          <div className="mt-8"><LinkButton href="/contact" size="lg">Book a lesson</LinkButton></div>
        </VideoBand>
      </div>
      <div data-gallery-piece="VideoBand.band">
        <VideoBand src="video:sample" overlay="strong" align="center" width="narrow">
          <h2 className="text-center font-heading text-title">Every board waxed, every morning</h2>
          <p className="mt-4 text-center text-lede">We open the hut at six and the first group is in the water by half past.</p>
        </VideoBand>
      </div>
      <Section tone="ink" pad="lg" className="overflow-hidden" data-gallery-piece="BackgroundVideo">
        <BackgroundVideo src="video:sample" overlay="bottom" />
        <Container className="relative">
          <h2 className="max-w-2xl font-heading text-title">The bay, from the hut</h2>
          <p className="mt-4 max-w-xl text-lede">Sheltered from the west, so it stays gentle when the rest of the coast is not.</p>
        </Container>
      </Section>
      <div data-gallery-piece="ParallaxLayers">
        <ParallaxLayers
          layers={[
            { src: 'video:sample', depth: 0.5 },
            { src: 'unsplash:1502680390469-be75c86b636f', depth: 0.22, className: 'right-[6%] bottom-[8%] hidden w-[30%] aspect-[3/4] overflow-hidden rounded-site md:block' },
          ]}
        >
          <Container className="pb-[clamp(3rem,8vw,6rem)]">
            <h2 className="max-w-3xl font-heading text-display">Out past the break</h2>
            <p className="mt-6 max-w-xl text-lede">Three days from your first wave to your own line.</p>
          </Container>
        </ParallaxLayers>
      </div>
      <div data-gallery-piece="ScrollVideo">
        <ScrollVideo
          src="video:sample"
          steps={[
            { title: 'On the sand', text: 'Pop-ups and paddling, until it is second nature.' },
            { title: 'In the white water', text: 'Your first rides, with a coach beside you.' },
            { title: 'Out back', text: 'Green waves, and the line you choose yourself.' },
          ]}
        />
      </div>
    </div>
  );
}
