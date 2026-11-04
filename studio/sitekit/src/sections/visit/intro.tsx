import { Container, MapEmbed, Reveal, Section, SplitText } from '@/kit';
import { site } from '@/site/config';

const HOURS = [
  { days: 'Thursday, Friday', time: '8 am to 4 pm' },
  { days: 'Saturday', time: '9 am to 5 pm' },
  { days: 'Sunday', time: '10 am to 3 pm' },
];

export function Intro() {
  return (
    <Section pad="md">
      <Container width="wide" className="grid gap-12 md:grid-cols-12">
        <div className="md:col-span-5">
          <SplitText as="h1" text="Round the back of Cutler’s Yard." className="text-title font-semibold" />
          <Reveal delay={0.3} className="mt-8 space-y-8">
            <p className="text-lede text-muted">{site.contact.address}. Follow the smell. If the shutter is half down we’re roasting, and you’re welcome to watch.</p>
            <dl className="divide-y divide-rule border-y border-rule">
              {HOURS.map((row) => (
                <div key={row.days} className="flex flex-wrap justify-between gap-x-6 py-3">
                  <dt>{row.days}</dt>
                  <dd className="text-muted tabular-nums">{row.time}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
        <Reveal blur={6} className="md:col-span-7">
          <MapEmbed address={site.contact.address} title="Map of the roastery" aspect="4/3" />
        </Reveal>
      </Container>
    </Section>
  );
}
