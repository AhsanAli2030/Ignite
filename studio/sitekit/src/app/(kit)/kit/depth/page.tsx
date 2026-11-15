import type { Metadata } from 'next';
import {
  Atmosphere, CardStack3D, Carousel3D, Container, DepthDolly, DepthFloor, DepthScene, DepthTrack, InfiniteZoom, Landscape, LinkButton,
  PartsBreakdown, Photo, PhotoDepth, PhotoShatter, ScrollTurn, Section, ShutterReveal, SplitScroll, SubjectTitle, TiltReveal, Type3D, ZoomThrough,
} from '@/kit';

export const metadata: Metadata = { title: 'Kit depth', robots: { index: false } };

const ROOMS = [
  { title: 'The courtyard', text: 'Olive trees, a long table, and the evening sun on the stone.', media: 'unsplash:1600585154340-be6161a56a0c' },
  { title: 'The library', text: 'Four thousand books and a fire that is lit every night from October.', media: 'unsplash:1497366216548-37526070297c' },
  { title: 'The kitchen', text: 'A wood oven, a copper bar, and bread at seven.', media: 'unsplash:1495474472287-4d71bcdd2085' },
  { title: 'The roof', text: 'Twelve loungers, a plunge pool and the whole valley below.' },
];

const PHOTOS = ['unsplash:1600585154340-be6161a56a0c', 'unsplash:1497366216548-37526070297c', 'unsplash:1495474472287-4d71bcdd2085', 'unsplash:1441974231531-c6227db76b6e', 'unsplash:1470071459604-3b5ec3a7fe05', 'unsplash:1586023492125-27b2c045efd7'];

/**
 * The 3D parallax pieces, for depth sites only: what kit-fit measures (`--pages /kit/depth`). `?only=` shows some of
 * them: the piece names (Landscape, PartsBreakdown …) or the variants (landscape-city, breakdown-stack, reveal-iris …).
 */
export default async function KitDepth({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  const only = (await searchParams).only?.split(',');
  const show = (...names: string[]) => !only || names.some((n) => only.includes(n));
  return (
    <div data-gallery-tone="canvas">
      {show('DepthScene', 'scene-layers') && (
        <div data-gallery-piece="DepthScene">
          <DepthScene layers={[{ src: 'unsplash:1600585154340-be6161a56a0c', z: 800 }, { src: 'unsplash:1497366216548-37526070297c', z: 260, className: 'right-[8%] bottom-[10%] hidden w-[30%] aspect-[3/4] overflow-hidden rounded-site md:block' }]} priority className="min-h-[92svh]">
            <Container className="pb-[clamp(3rem,8vw,6rem)]">
              <h1 className="max-w-4xl font-heading text-display">A house built around a courtyard</h1>
              <p className="mt-6 max-w-xl text-lede">Nine rooms in the hills above Lucca, open from April to October.</p>
              <div className="mt-8"><LinkButton href="/stay" size="lg">See the rooms</LinkButton></div>
            </Container>
          </DepthScene>
        </div>
      )}
      {show('DepthScene', 'scene-photo') && (
        <div data-gallery-piece="DepthScene">
          <DepthScene scene="scene:forest" camera="dolly" atmosphere="dust" className="min-h-[92svh]">
            <Container className="pb-[clamp(3rem,8vw,6rem)]">
              <h2 className="max-w-3xl font-heading text-display">Walk into the pines</h2>
              <p className="mt-6 max-w-xl text-lede">One photo, cut by Studio into the planes of its own depth.</p>
            </Container>
          </DepthScene>
        </div>
      )}
      {show('SubjectTitle') && (
        <div data-gallery-piece="SubjectTitle">
          <SubjectTitle scene="scene:portrait" title="Jo Mara" as="h2">
            <Container className="flex flex-col items-start gap-5 md:flex-row md:items-end md:justify-between">
              <p className="max-w-md text-lede">Portraits, weddings and the odd album cover, from a studio by the canal in Leeds.</p>
              <LinkButton href="/book" size="lg">Book a sitting</LinkButton>
            </Container>
          </SubjectTitle>
        </div>
      )}
      {show('Landscape', 'landscape-mountains') && (
        <div data-gallery-piece="Landscape">
          <Landscape kind="mountains" finish="painted" hour="dusk" atmosphere="dust">
            <Container className="pt-[clamp(7rem,18vh,11rem)]">
              <h2 className="max-w-3xl font-heading text-display">Above the tree line by nine</h2>
              <p className="mt-6 max-w-xl text-lede">Guided days in the high Cairngorms, for walkers who want the summit and the way back down.</p>
              <div className="mt-8"><LinkButton href="/days" size="lg">See the days</LinkButton></div>
            </Container>
          </Landscape>
        </div>
      )}
      {show('Landscape', 'landscape-city') && (
        <div data-gallery-piece="Landscape">
          <Landscape kind="city" hour="night" height="tall" layers={6} atmosphere="leaks">
            <Container className="pt-[clamp(6rem,14vh,9rem)]"><h2 className="max-w-3xl font-heading text-title">Open until two, every night but Monday</h2></Container>
          </Landscape>
        </div>
      )}
      {show('Landscape', 'landscape-paper') && (
        <div data-gallery-piece="Landscape">
          <Landscape kind="hills" finish="paper" hour="day" height="band" tone="surface" layers={6}>
            <Container className="pt-[clamp(4rem,10vh,6rem)]"><h2 className="max-w-2xl font-heading text-title">Three farms, one valley, one shop</h2></Container>
          </Landscape>
        </div>
      )}
      {show('Landscape', 'landscape-more') && (
        <>
          {(['sea', 'dunes', 'forest', 'canyon', 'shapes'] as const).map((k, i) => (
            <div key={k} data-gallery-piece="Landscape">
              <Landscape kind={k} hour={i % 2 ? 'day' : 'dusk'} finish={i % 3 === 0 ? 'painted' : i % 3 === 1 ? 'paper' : 'flat'} height="band" tone={i === 2 ? 'ink' : 'canvas'} atmosphere={k === 'forest' ? 'fireflies' : k === 'sea' ? 'fog' : undefined}>
                <Container className="pt-[clamp(4rem,10vh,6rem)]"><h2 className="font-heading text-title">{`A ${k} world`}</h2></Container>
              </Landscape>
            </div>
          ))}
        </>
      )}
      {show('Type3D') && (
        <Section tone="canvas" data-gallery-piece="Type3D">
          <Container className="flex flex-col gap-10">
            <Type3D as="h2" text="Slow mornings, long evenings, nothing in between" className="max-w-4xl font-heading text-display" />
            <Type3D as="h3" mode="cascade" text="Bread at seven, coffee at eight" className="max-w-3xl font-heading text-title" />
            <Type3D as="h3" mode="cylinder" text="The valley turns gold in October" className="max-w-3xl font-heading text-title" />
            <Type3D as="h3" mode="unblur" text="Nothing to do but look" className="max-w-3xl font-heading text-title" />
          </Container>
        </Section>
      )}
      {show('TiltReveal') && (
        <Section tone="surface" data-gallery-piece="TiltReveal">
          <Container className="grid gap-10 md:grid-cols-3 md:items-center">
            <TiltReveal><Photo src="unsplash:1497366216548-37526070297c" alt="A room with a long window" aspect="4/3" className="rounded-site" /></TiltReveal>
            <TiltReveal from="side"><Photo src="unsplash:1600585154340-be6161a56a0c" alt="The house" aspect="4/3" className="rounded-site" /></TiltReveal>
            <TiltReveal from="fold"><Photo src="unsplash:1495474472287-4d71bcdd2085" alt="Coffee" aspect="4/3" className="rounded-site" /></TiltReveal>
          </Container>
        </Section>
      )}
      {show('PhotoDepth') && (
        <Section tone="canvas" data-gallery-piece="PhotoDepth">
          <Container className="grid gap-10 md:grid-cols-2 md:items-center">
            <div><h2 className="font-heading text-title">The road up from the coast</h2><p className="mt-4 text-lede text-muted">Forty minutes of hairpins, then the whole valley at once.</p></div>
            <PhotoDepth scene="scene:valley" caption="The valley from the north road, in May." />
          </Container>
        </Section>
      )}
      {show('ShutterReveal', 'reveal-blinds', 'reveal-iris', 'reveal-curtain', 'reveal-shutter', 'reveal-diagonal') && (
        <Section tone="surface" data-gallery-piece="ShutterReveal">
          <Container className="grid gap-8 md:grid-cols-2">
            {(['blinds', 'iris', 'curtain', 'shutter', 'diagonal'] as const).filter((k) => show('ShutterReveal', `reveal-${k}`)).map((k, i) => (
              <figure key={k}>
                <ShutterReveal src={PHOTOS[i]} alt={`Opens as ${k}`} kind={k} aspect={i % 2 ? '4/3' : '16/10'} />
                <figcaption className="mt-2 text-sm text-muted">{k}</figcaption>
              </figure>
            ))}
          </Container>
        </Section>
      )}
      {show('PartsBreakdown', 'breakdown-explode') && (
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
      {show('PartsBreakdown', 'breakdown-stack') && (
        <div data-gallery-piece="PartsBreakdown">
          <PartsBreakdown model="model:sofa" variant="stack" tone="canvas" heading="How the sofa is made" items={[{ title: 'Velvet over feather', text: 'Six layers, from the frame up.' }, { title: 'Brass feet', text: 'Turned and lacquered.' }, { title: 'Beech legs', text: 'Kiln-dried, then oiled.' }]} />
        </div>
      )}
      {show('PartsBreakdown', 'breakdown-scene') && (
        <div data-gallery-piece="PartsBreakdown">
          <PartsBreakdown scene="scene:forest" variant="peel" tone="cinema" heading="A forest, in layers" items={[{ title: 'The far light', text: 'Morning sun through the trunks.' }, { title: 'The middle wood', text: 'Pines forty metres tall.' }, { title: 'The path', text: 'Four kilometres of soft needles.' }]} />
        </div>
      )}
      {show('ScrollTurn') && (
        <div data-gallery-piece="ScrollTurn">
          <ScrollTurn model="model:shoe" heading="Turn it over" captions={[{ title: 'A knit that breathes', text: 'One piece, no seams to rub.' }, { title: 'A heel that holds', text: 'Padded, and shaped to the foot.' }, { title: 'A sole that springs', text: 'Light foam, 6 mm drop.' }]} />
        </div>
      )}
      {show('ZoomThrough', 'zoom-word') && (
        <div data-gallery-piece="ZoomThrough">
          <ZoomThrough word="Enter" media="unsplash:1441974231531-c6227db76b6e" alt="A pine forest" tone="canvas">
            <Container><h2 className="max-w-2xl font-heading text-display">Into the woods</h2><p className="mt-4 max-w-xl text-lede">Three days, no signal, one fire a night.</p></Container>
          </ZoomThrough>
        </div>
      )}
      {show('ZoomThrough', 'zoom-arch') && (
        <div data-gallery-piece="ZoomThrough">
          <ZoomThrough shape="arch" media="unsplash:1600585154340-be6161a56a0c" alt="The courtyard" tone="ink">
            <Container><h2 className="max-w-2xl font-heading text-title">Through the gate, the courtyard</h2></Container>
          </ZoomThrough>
        </div>
      )}
      {show('PhotoShatter') && (
        <div data-gallery-piece="PhotoShatter">
          <PhotoShatter src="unsplash:1495474472287-4d71bcdd2085" alt="Coffee on a table" lines={[{ title: 'Roasted on Tuesday', text: 'In a 1950s drum, twelve kilos at a time.' }, { title: 'In your cup by Friday', text: 'Every bag is dated.' }, { title: 'Gone in three weeks', text: 'After that, we stop selling it.' }]} />
        </div>
      )}
      {show('PhotoShatter', 'shatter-strips') && (
        <div data-gallery-piece="PhotoShatter">
          <PhotoShatter src="unsplash:1470071459604-3b5ec3a7fe05" cut="strips" tone="canvas" lines={[{ title: 'Two hundred kilometres of coast' }, { title: 'Eleven bothies' }]} />
        </div>
      )}
      {show('DepthTrack') && (
        <div data-gallery-piece="DepthTrack">
          <DepthTrack heading="Six rooms, six views" items={PHOTOS.map((m, i) => ({ eyebrow: `Room ${i + 1}`, title: ['Olive', 'Fig', 'Laurel', 'Cypress', 'Juniper', 'Myrtle'][i], text: `${2 + (i % 3)} guests · from €${190 + i * 20}`, media: m }))} />
        </div>
      )}
      {show('InfiniteZoom') && (
        <div data-gallery-piece="InfiniteZoom">
          <InfiniteZoom frames={[{ media: PHOTOS[4], title: 'The valley', text: 'Where it starts.' }, { media: PHOTOS[0], title: 'The house', text: 'Halfway up.' }, { media: PHOTOS[1], title: 'The library', text: 'And the chair by the window.' }, { media: PHOTOS[2], title: 'The cup', text: 'Which is the point.' }]} />
        </div>
      )}
      {show('SplitScroll') && (
        <div data-gallery-piece="SplitScroll">
          <SplitScroll media={[...PHOTOS, ...PHOTOS.slice(0, 3)]}>
            <h2 className="font-heading text-title">Nine rooms, all different</h2>
            <p className="mt-3 text-muted">Each with its own view of the valley.</p>
          </SplitScroll>
        </div>
      )}
      {show('Atmosphere') && (
        <Section tone="ink" pad="lg" data-gallery-piece="Atmosphere" className="relative">
          <Atmosphere kind="bokeh" />
          <Container className="relative"><h2 className="max-w-2xl font-heading text-title">An evening in the garden</h2><p className="mt-4 max-w-xl text-lede text-muted">Lanterns, a long table, and the last light.</p></Container>
        </Section>
      )}
      {show('DepthDolly') && <div data-gallery-piece="DepthDolly"><DepthDolly frames={ROOMS} path="curve" scenery="hills" /></div>}
      {show('DepthTrack', 'track-scenery') && (
        <div data-gallery-piece="DepthTrack">
          <DepthTrack heading="Five routes" tone="surface" scenery="mountains" items={['Lochnagar', 'Cairn Gorm', 'Ben Macdui', "Beinn a' Bhuird", 'The Lairig Ghru'].map((t, i) => ({ eyebrow: `${1100 + i * 37} m`, title: t, text: 'A long day with a mountain leader.' }))} />
        </div>
      )}
      {show('CardStack3D') && (
        <Section tone="canvas" pad="sm" data-gallery-piece="CardStack3D">
          <Container><h2 className="mb-8 font-heading text-title">How a stay works</h2></Container>
          <CardStack3D fall="scatter" items={[{ eyebrow: 'Step 1', title: 'Choose your dates', text: 'Two nights at least, from April to October.' }, { eyebrow: 'Step 2', title: 'We plan the days', text: 'Walks, cellars, a cooking morning: as much or as little as you like.', media: 'unsplash:1495474472287-4d71bcdd2085' }, { eyebrow: 'Step 3', title: 'Arrive by the old road', text: 'We meet you at Lucca station with the car.' }]} />
        </Section>
      )}
      {show('Carousel3D') && (
        <div data-gallery-piece="Carousel3D">
          <Carousel3D heading="The nine rooms" items={['Olive', 'Fig', 'Laurel', 'Cypress', 'Juniper', 'Myrtle'].map((t, i) => ({ title: t, text: `${2 + (i % 3)} guests · from €${190 + i * 20}`, media: PHOTOS[i] }))} />
        </div>
      )}
      {show('Carousel3D', 'carousel-coverflow') && (
        <div data-gallery-piece="Carousel3D">
          <Carousel3D shape="coverflow" backdrop heading="This season's prints" items={PHOTOS.map((m, i) => ({ title: `Print ${i + 1}`, text: 'Giclée on cotton rag, A3', media: m }))} />
        </div>
      )}
      {show('Carousel3D', 'carousel-helix') && (
        <div data-gallery-piece="Carousel3D">
          <Carousel3D shape="helix" heading="Up the tower" items={['Ground', 'First', 'Second', 'Third', 'Fourth', 'Roof'].map((t, i) => ({ title: t, text: 'A floor of the old mill', media: PHOTOS[i] }))} />
        </div>
      )}
      {show('DepthFloor') && (
        <Section tone="ink" pad="lg" data-gallery-piece="DepthFloor">
          <DepthFloor />
          <Container className="relative"><h2 className="max-w-2xl font-heading text-title">Forty minutes from the sea, an hour from Florence</h2></Container>
        </Section>
      )}
    </div>
  );
}
