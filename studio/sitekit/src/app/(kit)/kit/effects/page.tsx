import type { Metadata } from 'next';
import { Container, Countdown, DeviceFrame, Globe, Highlight, ImageCompare, Pattern, Photo, RollingNumber, Section, ShaderField, StackCards, StatsBand, TextPath, WordRotate } from '@/kit';

export const metadata: Metadata = { title: 'Kit effects', robots: { index: false } };

const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;
const SHADERS = ['dot-terrain', 'contour-lines', 'ridgeline', 'halftone-screen', 'grain-gradient'] as const;

/** Every effect on every tone: what kit-fit measures. */
export default function KitEffects() {
  return TONES.map((tone) => (
    <div key={tone} data-gallery-tone={tone}>
      <Section tone={tone} pad="sm" data-gallery-piece="Highlight">
        <Container>
          <p className="max-w-3xl font-heading text-title">We pick the flowers <Highlight>the morning they go out</Highlight>, and nothing is older than a day.</p>
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="WordRotate">
        <Container>
          <h2 className="font-heading text-title">Flowers for <WordRotate words={['weddings', 'birthdays', 'no reason at all']} /></h2>
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="StackCards">
        <Container>
          <StackCards items={['Tell us what you have in mind', 'We suggest and confirm', 'Collect or we deliver'].map((t) => <p key={t} className="font-heading text-title">{t}</p>)} />
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="TextPath" className="overflow-hidden">
        <TextPath text="Fresh this morning" />
      </Section>
      <Section tone={tone} pad="md" data-gallery-piece="Pattern.dots">
        <Pattern kind="dots" />
        <Container><h2 className="font-heading text-title">A field of dots</h2></Container>
      </Section>
      <Section tone={tone} pad="md" data-gallery-piece="Pattern.grid">
        <Pattern kind="grid" gap={40} fade="bottom" />
        <Container><h2 className="font-heading text-title">A grid behind the words</h2></Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="Globe">
        <Container className="grid items-center gap-8 md:grid-cols-2">
          <h2 className="font-heading text-title">Growers in four countries</h2>
          <Globe markers={[{ location: [52.37, 4.9] }, { location: [-1.29, 36.82] }, { location: [4.71, -74.07] }]} />
        </Container>
      </Section>
      {SHADERS.map((kind) => (
        <Section key={kind} tone={tone} pad="lg" data-gallery-piece={`ShaderField.${kind}`}>
          <ShaderField kind={kind} />
          <Container>
            <h2 className="max-w-xl font-heading text-title">Four thousand sensors, read every hour</h2>
            <p className="mt-4 max-w-xl text-lede">What the network saw last night, and what it expects tomorrow.</p>
          </Container>
        </Section>
      ))}
      <Section tone={tone} pad="sm" data-gallery-piece="ImageCompare">
        <Container width="narrow">
          <ImageCompare before={{ src: 'unsplash:1495474472287-4d71bcdd2085', alt: 'Two lattes before the pour' }} after={{ src: 'unsplash:1509042239860-f550ce710b93', alt: 'Three flat whites after it' }} />
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="Countdown">
        <Container>
          <Countdown to="2031-06-12T18:00:00+01:00" />
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="Countdown.ended">
        <Container>
          <Countdown to="2020-06-12T18:00:00+01:00" ended="The doors have closed for this year" />
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="RollingNumber">
        <Container>
          <p className="font-heading text-display"><RollingNumber value="£2,430" /></p>
        </Container>
      </Section>
      <div data-gallery-piece="StatsBand.rolling">
        <StatsBand tone={tone} heading="The roastery in figures" motion={['rolling-number']} items={[{ title: '38', text: 'farms we buy from' }, { title: '2,400 kg', text: 'roasted last year' }, { title: '£13.50', text: 'for a typical bag' }]} classes={{ heading: 'font-semibold' }} />
      </div>
      <Section tone={tone} pad="sm" data-gallery-piece="DeviceFrame.browser">
        <Container>
          <DeviceFrame address="marketrow.example/stock"><Photo src="unsplash:1495474472287-4d71bcdd2085" alt="Two lattes" aspect="16/9" /></DeviceFrame>
        </Container>
      </Section>
      <Section tone={tone} pad="sm" data-gallery-piece="DeviceFrame.phone">
        <Container>
          <DeviceFrame kind="phone"><Photo src="unsplash:1509042239860-f550ce710b93" alt="Three flat whites" aspect="9/16" /></DeviceFrame>
        </Container>
      </Section>
    </div>
  ));
}
