import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Accordion,
  ActiveLink,
  Button,
  Carousel,
  cn,
  Container,
  CountUp,
  GradientField,
  Grain,
  ImageReveal,
  Lightbox,
  LinkButton,
  Logo,
  Magnetic,
  MapEmbed,
  Marquee,
  MobileMenu,
  Parallax,
  Photo,
  Reveal,
  ScrollProgress,
  Section,
  SiteForm,
  SplitText,
  Stagger,
  StaggerItem,
  StickySteps,
  Tabs,
  TiltCard,
} from '@/kit';
import { site } from '@/site/config';

export const metadata: Metadata = {
  title: 'The kit',
  description: 'Every piece of the site kit, working.',
  robots: { index: false },
};

const PHOTO = {
  latte: 'unsplash:1495474472287-4d71bcdd2085',
  cups: 'unsplash:1509042239860-f550ce710b93',
  beans: 'unsplash:1447933601403-0c6688de566e',
  pour: 'unsplash:1442512595331-e89e73853f31',
  black: 'unsplash:1514432324607-a09d9b4aefdd',
  bar: 'unsplash:1501339847302-ac426a4a7cbb',
};

const ALT: Record<keyof typeof PHOTO, string> = {
  latte: 'Hands bringing together two lattes and an iced coffee',
  cups: 'Three flat whites on a wooden table among potted plants',
  beans: 'A tray of freshly roasted coffee beans',
  pour: 'A pour-over brewing beside a steel kettle',
  black: 'A black coffee seen from above on a wooden table',
  bar: 'The bar under its lit sign and hanging green lamps',
};

const ALL_PHOTOS = (Object.keys(PHOTO) as (keyof typeof PHOTO)[]).map((key) => ({ src: PHOTO[key], alt: ALT[key] }));

const STEPS = [
  { title: 'Green coffee arrives in jute', text: 'Every lot is sample-roasted and cupped before we commit to a sack.', media: PHOTO.beans },
  { title: 'Fourteen minutes on the drum', text: 'It takes longer to bring the heat through, which keeps these coffees sweet.', media: PHOTO.pour },
  { title: 'Three days of rest', text: 'We hold each roast for three days and cup it again before it goes on the list.', media: PHOTO.cups },
];

const SWATCHES = ['canvas', 'surface', 'ink', 'muted', 'accent', 'accent-ink', 'rule'];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-[clamp(4rem,8vw,7rem)]">
      <h2 className="text-title font-semibold">{title}</h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Piece({ name, note, children }: { name: string; note: string; children: ReactNode }) {
  return (
    <div data-piece={name} id={name} className="grid gap-6 border-t border-rule py-10 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-12">
      <div>
        <h3 className="text-2xl font-medium">{name}</h3>
        <p className="mt-2 text-sm text-muted">{note}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-h-32 items-end rounded-site bg-surface p-4 text-sm', className)}>{children}</div>;
}

export default function KitPage() {
  return (
    <>
      <ScrollProgress />
      <Section pad="sm">
        <Container>
          <SplitText as="h1" text="The kit" by="char" className="text-display font-semibold" />
          <p className="mt-6 max-w-[40rem] text-lede text-muted">
            Every piece, working, in this site’s tokens. Change <code>src/site/tokens.css</code> and all of it restyles.
          </p>

          <Group title="Tokens">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {SWATCHES.map((name) => (
                <div key={name}>
                  <div className="h-20 rounded-site border border-rule" style={{ backgroundColor: `var(--${name})` }} />
                  <p className="mt-2 text-sm text-muted">{name}</p>
                </div>
              ))}
            </div>
            <div className="mt-10 space-y-4">
              <p className="text-display font-semibold">Display</p>
              <p className="text-title font-semibold">Title</p>
              <p className="text-lede">Lede: the opening sentence of a section.</p>
              <p>Body: Figtree at the size a person actually reads, with a comfortable line height.</p>
            </div>
          </Group>

          <Group title="Entrances">
            <Piece name="Reveal" note="Fades and slides in when scrolled into view. x, y, blur and scale change how it arrives.">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Reveal>
                  <Tile>Default</Tile>
                </Reveal>
                <Reveal x={-40} y={0} delay={0.1}>
                  <Tile>From the left</Tile>
                </Reveal>
                <Reveal blur={10} delay={0.2}>
                  <Tile>Clearing blur</Tile>
                </Reveal>
                <Reveal scale={0.92} y={0} delay={0.3}>
                  <Tile>Settling scale</Tile>
                </Reveal>
              </div>
            </Piece>
            <Piece name="Stagger" note="Reveals its StaggerItems one after another.">
              <Stagger as="ul" className="grid gap-2">
                {['Guji natural', 'La Palma washed', 'Gatomboya AA', 'Fazenda Pedra'].map((coffee) => (
                  <StaggerItem as="li" key={coffee} className="border-b border-rule py-3">
                    {coffee}
                  </StaggerItem>
                ))}
              </Stagger>
            </Piece>
            <Piece name="StaggerItem" note="One item of a Stagger. Outside a Stagger it is simply visible.">
              <StaggerItem className="border-b border-rule py-3">Standing alone, so it doesn’t animate.</StaggerItem>
            </Piece>
            <Piece name="SplitText" note="Rises into place by word, character or line. Screen readers get the sentence.">
              <div className="space-y-8">
                <SplitText as="p" by="word" text="By word: each rises after the last, and they wrap like normal text." className="text-title font-semibold" />
                <SplitText as="p" by="char" text="By character" className="text-title font-semibold" />
                <SplitText
                  as="p"
                  by="line"
                  text="By line: however this sentence wraps at your window’s width, each line that results rises as a single piece of type."
                  className="text-title font-semibold"
                />
                <SplitText as="p" by="word" text="Pneumonoultramicroscopicsilicovolcanoconiosis" className="text-display font-semibold" />
              </div>
            </Piece>
            <Piece name="ImageReveal" note="A clip wipes the picture open while its scale settles. direction picks the way.">
              <div className="grid grid-cols-2 gap-3">
                <ImageReveal src={PHOTO.pour} alt={ALT.pour} direction="up" sizes="(min-width: 768px) 30vw, 50vw" className="rounded-site" />
                <ImageReveal src={PHOTO.latte} alt={ALT.latte} direction="down" sizes="(min-width: 768px) 30vw, 50vw" className="rounded-site" />
                <ImageReveal src={PHOTO.bar} alt={ALT.bar} direction="left" sizes="(min-width: 768px) 30vw, 50vw" className="rounded-site" />
                <ImageReveal src={PHOTO.beans} alt={ALT.beans} direction="right" sizes="(min-width: 768px) 30vw, 50vw" className="rounded-site" />
              </div>
            </Piece>
          </Group>

          <Group title="Scroll">
            <Piece name="Parallax" note="Drifts against the scroll, resting in place when centred. speed sets how far; negative drifts the other way.">
              <div className="relative h-[28rem]">
                <Photo src={PHOTO.beans} alt={ALT.beans} fill sizes="(min-width: 768px) 60vw, 100vw" className="rounded-site" />
                <Parallax speed={0.25} className="absolute top-10 right-6 w-2/5">
                  <Photo src={PHOTO.black} alt={ALT.black} aspect="3/4" sizes="25vw" className="rounded-site shadow-xl" />
                </Parallax>
                <Parallax speed={-0.12} className="absolute bottom-10 left-6 w-1/3">
                  <Photo src={PHOTO.cups} alt={ALT.cups} aspect="1/1" sizes="20vw" className="rounded-site shadow-xl" />
                </Parallax>
              </div>
            </Piece>
            <Piece name="StickySteps" note="A pinned picture beside passing steps; a large pinned number when there are no pictures. A plain stack on phones.">
              <StickySteps steps={STEPS} />
              <StickySteps steps={STEPS.map(({ title, text }) => ({ title, text }))} mediaSide="left" className="mt-16" />
            </Piece>
            <Piece name="ScrollProgress" note="A thin bar at the top of the viewport.">
              <p className="text-muted">It’s on this page now: look at the top edge of the window as you scroll.</p>
            </Piece>
          </Group>

          <Group title="Movement and hover">
            <Piece name="Marquee" note="A seamless endless strip, clipped to its width. Still and wrapped with reduced motion.">
              <div className="space-y-6">
                <Marquee>
                  {['Guji, Ethiopia', 'Huila, Colombia', 'Nyeri, Kenya', 'Cerrado, Brazil'].map((origin) => (
                    <span key={origin} className="font-heading text-title font-medium whitespace-nowrap">
                      {origin}
                    </span>
                  ))}
                </Marquee>
                <Marquee reverse speed={24} gap={16}>
                  {ALL_PHOTOS.map((photo) => (
                    <Photo key={photo.src} src={photo.src} alt={photo.alt} aspect="4/3" sizes="16rem" className="w-64 rounded-site" />
                  ))}
                </Marquee>
              </div>
            </Piece>
            <Piece name="CountUp" note="Counts up to the number inside any string when it scrolls into view. The HTML holds the final text.">
              <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
                {['38', '2,400', '£13.50', '24 h'].map((figure) => (
                  <p key={figure} className="text-title font-semibold">
                    <CountUp value={figure} />
                  </p>
                ))}
              </div>
            </Piece>
            <Piece name="TiltCard" note="Leans towards a mouse pointer. Nothing on touch or with reduced motion.">
              <TiltCard className="max-w-sm rounded-site bg-surface p-8">
                <p className="font-heading text-2xl">Guji natural</p>
                <p className="mt-2 text-muted">Bergamot, apricot, black tea</p>
              </TiltCard>
            </Piece>
            <Piece name="Magnetic" note="Leans towards a nearby pointer. For one small target.">
              <Magnetic>
                <Button variant="outline">Move your pointer near me</Button>
              </Magnetic>
            </Piece>
          </Group>

          <Group title="Interactive">
            <Piece name="Carousel" note="Scroll-snap, so swipe and trackpad are native. A mouse can drag it; buttons and arrow keys step it.">
              <Carousel label="Photos of the roastery" itemClassName="sm:w-[56%] lg:w-[48%]">
                {ALL_PHOTOS.map((photo) => (
                  <Photo key={photo.src} src={photo.src} alt={photo.alt} aspect="4/3" sizes="(min-width: 1024px) 34vw, 84vw" className="rounded-site" />
                ))}
              </Carousel>
            </Piece>
            <Piece name="Accordion" note="Animated height and proper buttons. Answers stay in the HTML. single keeps one open at a time.">
              <Accordion
                single
                defaultOpen={0}
                items={[
                  { title: 'How long does a bag keep?', content: 'At its best between one and four weeks after the roast date on the bag.' },
                  { title: 'Do you post?', content: 'Yes, anywhere in the UK, on the day after each roast.' },
                  { title: 'Can I buy for my café?', content: <p>We supply about a dozen cafés and offices. Send an enquiry from the Visit page.</p> },
                ]}
              />
            </Piece>
            <Piece name="Tabs" note="Arrow keys move between tabs. All panels stay in the HTML.">
              <Tabs
                label="Brew guides"
                items={[
                  { label: 'Filter', content: <p className="text-muted">60 g a litre, water just off the boil, four minutes.</p> },
                  { label: 'Espresso', content: <p className="text-muted">18 g in, 40 g out, around 28 seconds.</p> },
                  { label: 'Cafetière', content: <p className="text-muted">Four minutes, break the crust, wait five more, pour slowly.</p> },
                ]}
              />
            </Piece>
            <Piece name="Lightbox" note="A grid that opens full screen. Arrows or swipe to move, Esc to close, and focus stays inside.">
              <Lightbox photos={ALL_PHOTOS} columns={3} />
            </Piece>
          </Group>

          <Group title="Images and brand">
            <Piece name="Photo" note="unsplash:<id>, asset:<key> or /path. An unknown asset or failed load shows a calm block with the alt text.">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <figure>
                  <Photo src={PHOTO.cups} alt={ALT.cups} aspect="3/4" sizes="20vw" position="center bottom" className="rounded-site" />
                  <figcaption className="mt-2 text-sm text-muted">aspect, position</figcaption>
                </figure>
                <figure>
                  <div className="relative aspect-[3/4]">
                    <Photo src={PHOTO.black} alt={ALT.black} fill sizes="20vw" className="rounded-site" />
                  </div>
                  <figcaption className="mt-2 text-sm text-muted">fill</figcaption>
                </figure>
                <figure>
                  <Photo src="asset:logo" />
                  <figcaption className="mt-2 text-sm text-muted">asset:logo, its own size</figcaption>
                </figure>
                <figure>
                  <Photo src="asset:not-uploaded" alt="A photo that was never uploaded" aspect="3/4" className="rounded-site" />
                  <figcaption className="mt-2 text-sm text-muted">Unknown asset</figcaption>
                </figure>
              </div>
            </Piece>
            <Piece name="Logo" note="The uploaded picture, or the site’s name in the heading face.">
              <div className="flex flex-wrap items-center gap-10">
                <Logo height={40} />
                <Logo height={40} mode="wordmark" />
              </div>
            </Piece>
          </Group>

          <Group title="Building blocks">
            <Piece name="Button" note="solid, outline or ghost; sm, md or lg. For actions.">
              <div className="flex flex-wrap items-center gap-3">
                <Button>Solid</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button size="sm">Small</Button>
                <Button size="lg">Large</Button>
                <Button disabled>Disabled</Button>
              </div>
            </Piece>
            <Piece name="LinkButton" note="The same, for going somewhere. arrow and magnetic are optional. Other sites and mailto: become plain links.">
              <div className="flex flex-wrap items-center gap-3">
                <LinkButton href="/visit">Visit</LinkButton>
                <LinkButton href="/visit" variant="outline" arrow>
                  With an arrow
                </LinkButton>
                <LinkButton href="/visit" variant="ghost" magnetic>
                  Magnetic
                </LinkButton>
                <LinkButton href="https://www.example.com" variant="outline" size="sm">
                  Another site
                </LinkButton>
                <LinkButton href={`mailto:${site.contact.email}`} variant="outline" size="sm">
                  Email
                </LinkButton>
              </div>
            </Piece>
            <Piece name="Section" note="A band with its own colours. Everything inside follows, so muted, rules and buttons stay readable on any tone.">
              <div className="space-y-3">
                {(['canvas', 'surface', 'ink', 'accent'] as const).map((tone) => (
                  <Section key={tone} tone={tone} pad="sm" className="rounded-site px-6">
                    <p className="font-heading text-2xl">tone=&quot;{tone}&quot;</p>
                    <p className="mt-2 border-b border-rule pb-3 text-muted">Muted text above a rule, with the buttons that go on this colour.</p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <Button size="sm">Solid</Button>
                      <Button size="sm" variant="outline">
                        Outline
                      </Button>
                      <Button size="sm" variant="ghost">
                        Ghost
                      </Button>
                    </div>
                  </Section>
                ))}
              </div>
            </Piece>
            <Piece name="Container" note="Centres content and keeps the gutter. narrow, default, wide or full.">
              <div className="space-y-2">
                {(['narrow', 'default', 'wide', 'full'] as const).map((width) => (
                  <Container key={width} width={width} className="rounded-site bg-surface py-3 text-sm">
                    width=&quot;{width}&quot;
                  </Container>
                ))}
              </div>
            </Piece>
            <Piece name="SiteForm" note="Draws a form from src/site/forms.ts, and handles checks, spam and sending.">
              <SiteForm id="cupping" submitLabel="Ask for this Saturday" />
            </Piece>
            {(['underline', 'ledger', 'single'] as const).map((look) => (
              <Piece key={look} name={`SiteForm.${look}`} note={`The same form with look="${look}".`}>
                <SiteForm id="cupping" look={look} submitLabel="Ask for this Saturday" />
              </Piece>
            ))}
            <Piece name="MapEmbed" note="A Google map of an address, with no key. Loads when it nears the viewport.">
              <MapEmbed address={site.contact.address} title="Map of the roastery" />
            </Piece>
            <Piece name="Grain" note="Film grain over a positioned parent. Takes no clicks.">
              <div className="grid grid-cols-2 gap-3">
                <Section tone="ink" pad="none" className="flex min-h-40 items-end rounded-site p-4">
                  <Grain />
                  <p className="text-sm">On ink</p>
                </Section>
                <Section tone="accent" pad="none" className="flex min-h-40 items-end rounded-site p-4">
                  <Grain opacity={0.3} />
                  <p className="text-sm">On accent, stronger</p>
                </Section>
              </div>
            </Piece>
            <Piece name="GradientField" note="A slow drift of the accent and surface colours behind content. Still with reduced motion.">
              <Section pad="none" className="flex min-h-72 items-end overflow-hidden rounded-site border border-rule p-6">
                <GradientField />
                <p className="font-heading text-2xl">Behind the words</p>
              </Section>
            </Piece>
          </Group>

          <Group title="Chrome helpers">
            <Piece name="ScrollHeader" note="A sticky header with extra classes once scrolled, which can hide on scroll down.">
              <p className="text-muted">This page’s header is one: it picks up a background after a few pixels, slides away as you scroll down, and returns when you scroll up.</p>
            </Piece>
            <Piece name="MobileMenu" note="A menu button and a full-screen panel. Focus stays inside, Esc closes it, it closes on navigation, and it shows only below md.">
              <p className="mb-3 text-muted md:hidden">Open it here, or from the header above.</p>
              <p className="hidden text-muted md:block">Narrow the window below 768 px to see it, here and in the header.</p>
              <MobileMenu links={site.nav.links} cta={site.nav.cta} className="border border-rule" />
            </Piece>
            <Piece name="ActiveLink" note="A navigation link that knows when it points at the current page.">
              <div className="flex gap-6">
                <ActiveLink href="/kit" className="text-muted" activeClassName="font-medium text-accent underline underline-offset-4">
                  The kit (this page)
                </ActiveLink>
                <ActiveLink href="/visit" className="text-muted" activeClassName="font-medium text-accent underline underline-offset-4">
                  Visit
                </ActiveLink>
              </div>
            </Piece>
          </Group>

          <Group title="Helpers">
            <Piece name="cn" note="Joins class names. Of two conflicting Tailwind classes, the later one wins, and the kit's custom classes are understood.">
              <p className="break-words">
                <code>cn(&apos;px-2 text-display text-ink&apos;, &apos;px-4&apos;)</code> gives <code>{cn('px-2 text-display text-ink', 'px-4')}</code>
              </p>
            </Piece>
          </Group>
        </Container>
      </Section>
    </>
  );
}
