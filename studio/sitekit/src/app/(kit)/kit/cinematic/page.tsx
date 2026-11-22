import type { Metadata } from 'next';
import {
  BackgroundVideo, Container, CreditsRoll, Film, FilmActs, LinkButton, ParallaxLayers, ReelGallery, ScrollVideo, Section, Showreel, SplitReel,
  TitleKnockout, VideoBand, VideoMosaic, VideoPortal, VideoWords,
} from '@/kit';

export const metadata: Metadata = { title: 'Kit cinematic', robots: { index: false } };

/**
 * The cinematic pieces, for cinematic sites only: what kit-fit measures (`--pages /kit/cinematic`). `?only=` shows some
 * of them, by piece name (Showreel, FilmActs …) or variant (band-scope, scroll-subtitles, type-zoom …).
 */
export default async function KitCinematic({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  const only = (await searchParams).only?.split(',');
  const show = (...names: string[]) => !only || names.some((n) => only.includes(n));
  return (
    <div data-gallery-tone="canvas">
      {show('Showreel') && (
        <div data-gallery-piece="Showreel">
          <Showreel src="video:reel" priority>
            <h1 className="font-heading text-display">Films for small brands</h1>
            <p className="mt-4 max-w-xl text-lede text-muted">Twelve years, two cameras, one cutting room by the river in Bristol.</p>
          </Showreel>
        </div>
      )}
      {show('VideoBand', 'band-screen') && (
        <div data-gallery-piece="VideoBand">
          <VideoBand src="video:surf" height="screen" overlay="bottom" film>
            <h2 className="max-w-4xl font-heading text-display">Out past the break by seven</h2>
            <p className="mt-4 max-w-xl text-lede">Surf lessons at Croyde, April to October.</p>
            <div className="mt-8"><LinkButton href="/book" size="lg">Book a lesson</LinkButton></div>
          </VideoBand>
        </div>
      )}
      {show('VideoBand', 'band-scope') && (
        <div data-gallery-piece="VideoBand">
          <VideoBand src="video:mist" height="scope" align="center" film={{ letterbox: 'open', grain: true, vignette: true }}>
            <h2 className="mx-auto max-w-3xl text-center font-heading text-title">The forest at first light</h2>
          </VideoBand>
        </div>
      )}
      {show('TitleKnockout', 'type-zoom') && (
        <div data-gallery-piece="TitleKnockout">
          <TitleKnockout src="video:fire" word="Ember" line="Cooking over fire, every night but Monday." zoom>
            <Container><h3 className="max-w-2xl font-heading text-title">Into the fire</h3><p className="mt-3 max-w-xl text-lede text-muted">Twelve covers, one hearth, whatever the farm sends that morning.</p></Container>
          </TitleKnockout>
        </div>
      )}
      {show('TitleKnockout', 'type-still') && (
        <div data-gallery-piece="TitleKnockout">
          <TitleKnockout src="video:surf" word="Swell" line="Forecast: four feet, offshore." tone="surface" />
        </div>
      )}
      {show('VideoPortal') && (
        <div data-gallery-piece="VideoPortal">
          <VideoPortal src="video:mist" before={<><p className="text-sm uppercase tracking-[0.2em] text-muted">Chapter two</p><h2 className="mt-2 max-w-2xl font-heading text-title">Walk into the wood</h2></>}>
            <Container><h3 className="max-w-2xl font-heading text-title">Three days, no signal</h3><p className="mt-3 max-w-xl text-lede text-muted">A cabin, a stove and forty kilometres of trail.</p></Container>
          </VideoPortal>
        </div>
      )}
      {show('FilmActs') && (
        <div data-gallery-piece="FilmActs">
          <FilmActs acts={[
            { title: 'Arrival', text: 'You come in from the cold to the smell of woodsmoke.', media: 'video:mist' },
            { title: 'The fire', text: 'Everything cooked over oak, in front of you.', media: 'video:fire' },
            { title: 'The cup', text: 'And coffee roasted that week, to finish.', media: 'video:beans' },
          ]} />
        </div>
      )}
      <Section tone="canvas" data-gallery-piece="Calm"><Container><p className="max-w-2xl text-lede">A calm section between the deep ones, so each one lands.</p></Container></Section>
      {show('ScrollVideo', 'scroll-cards') && (
        <div data-gallery-piece="ScrollVideo">
          <ScrollVideo src="video:surf" steps={[{ title: 'Paddle out', text: 'Past the white water, where it is calm.' }, { title: 'Wait for a set', text: 'Sit, watch, count the waves.' }, { title: 'Go', text: 'Three strokes and stand.' }]} />
        </div>
      )}
      {show('ScrollVideo', 'scroll-subtitles') && (
        <div data-gallery-piece="ScrollVideo">
          <ScrollVideo src="video:surf" captions="subtitles" letterbox timecode steps={[{ title: 'Seven a.m.', text: 'The water is glass.' }, { title: 'Eight.', text: 'The first set comes through.' }, { title: 'Nine.', text: 'Everyone is out.' }]} />
        </div>
      )}
      {show('VideoMosaic') && (
        <div data-gallery-piece="VideoMosaic">
          <VideoMosaic src="video:beans" lines={[{ title: 'Roasted on Tuesday', text: 'Twelve kilos at a time, in a 1950s drum.' }, { title: 'Rested for three days' }, { title: 'In your cup by Friday' }]} />
        </div>
      )}
      {show('SplitReel') && (
        <div data-gallery-piece="SplitReel">
          <SplitReel sides={[{ media: 'video:mist', title: 'The wood', text: 'Mornings on the trail.' }, { media: 'video:surf', title: 'The sea', text: 'Afternoons in the water.' }]} />
        </div>
      )}
      {show('VideoWords') && (
        <div data-gallery-piece="VideoWords">
          <VideoWords src="video:fire" lines={['We light it at four.', 'We cook until it goes out.', 'Nothing else is on the menu.']} />
        </div>
      )}
      {show('ReelGallery') && (
        <div data-gallery-piece="ReelGallery">
          <ReelGallery heading="Recent films" items={[
            { media: 'video:surf', title: 'Swell', text: 'Croyde Surf School, 2026' },
            { media: 'video:fire', title: 'Hearth', text: 'Emberash, 2026' },
            { media: 'video:mist', title: 'First light', text: 'Aldervale Forest, 2025' },
            { media: 'video:beans', title: 'Roast', text: 'Marrow & Grain, 2025' },
            { media: 'video:reel', title: 'Showreel', text: 'Twelve years in two minutes' },
            { media: 'video:sample', title: 'Colour test', text: 'Grading, 2024' },
          ]} />
        </div>
      )}
      {show('ParallaxLayers') && (
        <div data-gallery-piece="ParallaxLayers">
          <ParallaxLayers layers={[{ src: 'video:mist', depth: 0.3 }, { src: 'unsplash:1497366216548-37526070297c', depth: -0.15, className: 'right-[8%] bottom-[10%] hidden w-[28%] aspect-[3/4] overflow-hidden rounded-site md:block' }]}>
            <Container className="pb-[clamp(3rem,8vw,6rem)]"><h2 className="max-w-3xl font-heading text-title">Layers in depth</h2></Container>
          </ParallaxLayers>
        </div>
      )}
      {show('Film', 'BackgroundVideo') && (
        <Section tone="ink" pad="lg" data-gallery-piece="Film" className="relative isolate overflow-hidden">
          <BackgroundVideo src="video:beans" className="-z-10" />
          <Film letterbox="still" leaks className="-z-10" />
          <Container className="relative"><h2 className="max-w-2xl font-heading text-title">Grain, vignette, cinema bars and light leaks, laid on in the page</h2></Container>
        </Section>
      )}
      {show('CreditsRoll') && (
        <div data-gallery-piece="CreditsRoll">
          <CreditsRoll src="video:fire" heading="With thanks" credits={[
            { role: 'Kitchen', name: 'Ana Ruiz' }, { role: 'Fire', name: 'Tom Fell' }, { role: 'Wine', name: 'Hollowcrest Vineyard' },
            { role: 'Bread', name: 'Pell & Daughter' }, { role: 'Vegetables', name: 'Three Acre Farm' }, { role: 'Coffee', name: 'Marrow & Grain' },
          ]} end="14 Cutler's Yard, Sheffield · open Tuesday to Sunday" />
        </div>
      )}
    </div>
  );
}
