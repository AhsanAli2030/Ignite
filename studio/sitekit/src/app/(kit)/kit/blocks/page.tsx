import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChartBlock, CompareTable, ContactBlock, CtaBand, DataTable, FaqList, FeatureList, GalleryGrid, LogoWall, MapBlock, PriceTable, StatsBand, TeamGrid, Testimonials, Timeline } from '@/kit';

export const metadata: Metadata = { title: 'Kit blocks', robots: { index: false } };

const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;
type Tone = (typeof TONES)[number];

const PHOTOS = [
  { src: 'unsplash:1495474472287-4d71bcdd2085', alt: 'Hands bringing together two lattes and an iced coffee', title: 'The morning bar', text: 'Open from seven, with the first roast of the week.', price: '£3.40' },
  { src: 'unsplash:1509042239860-f550ce710b93', alt: 'Three flat whites on a wooden table among potted plants', title: 'Back room', text: 'Quiet tables and long afternoons.', price: '£4.10' },
  { src: 'unsplash:1447933601403-0c6688de566e', alt: 'A tray of freshly roasted coffee beans', title: 'This week’s roast', text: 'Fourteen minutes on the drum.', price: '£13.50' },
  { src: 'unsplash:1442512595331-e89e73853f31', alt: 'A pour-over brewing beside a steel kettle', title: 'Slow bar', text: 'Poured to order.', price: '£5.00' },
  { src: 'unsplash:1514432324607-a09d9b4aefdd', alt: 'A black coffee seen from above on a wooden table', title: 'House black', text: 'Nothing added.', price: '£2.90' },
  { src: 'unsplash:1501339847302-ac426a4a7cbb', alt: 'The bar under its lit sign and hanging green lamps', title: 'Evenings', text: 'Thursdays until ten.', price: '£6.00' },
];
const ITEMS = [
  { title: 'Hand-tied bouquets', text: 'Seasonal stems tied by hand, in styles from simple to generous.', price: 'From £28' },
  { title: 'Single-stem bunches', text: 'Fresh bunches of one flower, for a vase at home.', price: '£12' },
  { title: 'Gifts and cards', text: 'Small extras to send with flowers: vases, cards and wraps.' },
  { title: 'Delivery or collection, whichever suits the day and the person', text: 'Flowers collected from the shop, or delivered locally on the day you choose, with a note written by hand if you would like one.' },
];
const FAQ = [
  { title: 'Can I order for a particular day?', text: 'Yes. Tell us the date in the enquiry form and we confirm what is possible.' },
  { title: 'Can I choose the colours?', text: 'Yes. Describe the colours or the mood and the florists build around it.' },
  { title: 'What if I do not know what to pick and would rather somebody just decided for me?', text: 'Say who it is for and the budget, and we suggest a bouquet.' },
];
const STATS = [{ title: '38', text: 'farms we buy from' }, { title: '2,400 kg', text: 'roasted last year' }, { title: '£13.50', text: 'for a typical bag' }, { title: '14 min', text: 'on the drum, every roast' }];
const FACTS = [{ title: 'Lunch', text: 'Tuesday to Sunday, 12:30 to 3:30 pm' }, { title: 'Dinner', text: 'Tuesday to Sunday, 7:00 to 11:00 pm' }, { title: 'Address', text: '12 Market Road, Lahore' }];
const STEPS = [{ title: 'Green coffee arrives in jute', text: 'Every lot is sample-roasted and cupped before we commit to a sack.' }, { title: 'Fourteen minutes on the drum', text: 'It takes longer to bring the heat through, which keeps these coffees sweet.' }, { title: 'Three days of rest', text: 'We hold each roast for three days and cup it again before it goes on the list.' }, { title: 'On the shelf', text: 'Sold within the fortnight.' }];
const PRICES = [{ title: 'Adult ticket', text: 'Ages 16 and over', price: '£8' }, { title: 'Family ticket', text: 'Two adults and up to three children', price: '£20', link: { label: 'Book', href: '/visit' } }, { title: 'Season pass', text: 'Every open day, April to October, with a guest on Sundays', price: '£64' }];
const QUOTES = [{ title: 'They remembered what my mother liked, two years on, without being asked.', text: 'A customer, Sheffield' }, { title: 'The only flowers that have ever made it through a whole week.', text: 'A regular, every other Friday' }];
const MOVES = ['reveal', 'stagger', 'magnetic', 'tilt', 'count-up', 'image-reveal', 'marquee'];
const CHART = [{ label: 'Jan', value: '48' }, { label: 'Feb', value: '52' }, { label: 'Mar', value: '61' }, { label: 'Apr', value: '57' }, { label: 'May', value: '66' }, { label: 'Jun', value: '71' }];
const head = (eyebrow?: string) => ({ heading: 'What we do with the morning', body: 'Everything here is made the same day, by the same three people.', ...(eyebrow ? { eyebrow } : {}) });

/** Every variant of every block, under its name. What kit-fit measures, on all four tones. */
function pieces(tone: Tone): [string, ReactNode][] {
  const b = { tone, motion: MOVES, lines: true, classes: { heading: 'font-semibold', title: 'font-semibold' } };
  const features = (v: 'columns' | 'numbered' | 'rows' | 'cards' | 'tiles' | 'big' | 'line') => <FeatureList {...b} {...head()} variant={v} items={ITEMS} />;
  return [
    ['FeatureList.columns', features('columns')],
    ['FeatureList.columns-photos', <FeatureList key="fcp" {...b} {...head()} variant="columns" items={PHOTOS.slice(0, 3).map(({ title, text, src, alt }) => ({ title, text, photo: { src, alt } }))} />],
    ['FeatureList.numbered', features('numbered')],
    ['FeatureList.rows', features('rows')],
    ['FeatureList.rows-no-lines', <FeatureList key="frn" {...b} {...head()} lines={false} variant="rows" items={ITEMS} />],
    ['FeatureList.cards', features('cards')],
    ['FeatureList.tiles', features('tiles')],
    ['FeatureList.big', features('big')],
    ['FeatureList.line', features('line')],
    ['FeatureList.side', <FeatureList key="fs" {...b} {...head()} variant="rows" head="side" items={ITEMS} />],
    ['FeatureList.center', <FeatureList key="fc" {...b} {...head()} variant="columns" head="center" items={ITEMS.slice(0, 3)} cta={{ label: 'See all of it', href: '/visit' }} />],
    ['FeatureList.panel', <FeatureList key="fp" {...b} {...head()} variant="columns" frame="panel" items={ITEMS.slice(0, 3)} />],
    ['StatsBand.figures', <StatsBand key="s1" {...b} heading="The roastery in figures" variant="figures" items={STATS} />],
    ['StatsBand.tiles', <StatsBand key="s2" {...b} heading="The roastery in figures" variant="tiles" items={STATS} />],
    ['StatsBand.big', <StatsBand key="s3" {...b} heading="The roastery in figures" variant="big" items={STATS.slice(0, 2)} />],
    ['StatsBand.facts', <StatsBand key="s4" {...b} heading="When we are open" variant="facts" items={FACTS} />],
    ['FaqList.accordion', <FaqList key="q1" {...b} heading="Good to know" variant="accordion" items={FAQ} />],
    ['FaqList.pairs', <FaqList key="q2" {...b} heading="Good to know" variant="pairs" items={FAQ} />],
    ['FaqList.cards', <FaqList key="q3" {...b} heading="Good to know" variant="cards" items={FAQ} />],
    ['CtaBand.stack', <CtaBand key="c1" {...b} heading="Send us a few lines" body="Tell us the day and who it is for. We will take it from there." cta={{ label: 'Order a bouquet', href: '/visit' }} variant="stack" />],
    ['CtaBand.split', <CtaBand key="c2" {...b} heading="Send us a few lines" body="Tell us the day and who it is for. We will take it from there." cta={{ label: 'Order a bouquet', href: '/visit' }} variant="split" />],
    ['CtaBand.big', <CtaBand key="c3" {...b} heading="Send us a few lines and we will take it from there" cta={{ label: 'Order a bouquet', href: '/visit' }} variant="big" />],
    ['CtaBand.line', <CtaBand key="c4" {...b} heading="Thanks for reading." cta={{ label: 'Write to us', href: '/visit' }} variant="line" />],
    ['CtaBand.picture', <CtaBand key="c5" {...b} heading="Send us a few lines" body="Tell us the day and who it is for." cta={{ label: 'Order a bouquet', href: '/visit' }} variant="picture" photo={PHOTOS[0]} />],
    ['CtaBand.center', <CtaBand key="c6" {...b} head="center" heading="Send us a few lines" body="Tell us the day and who it is for." cta={{ label: 'Order a bouquet', href: '/visit' }} variant="stack" />],
    ['ContactBlock.split', <ContactBlock key="k1" {...b} heading="Tell us about the day" body="We reply within a working day." form="cupping" variant="split" />],
    ['ContactBlock.stack', <ContactBlock key="k2" {...b} heading="Tell us about the day" body="We reply within a working day." form="cupping" variant="stack" details={false} />],
    ['MapBlock.split', <MapBlock key="m1" {...b} heading="Find us" body="A short walk from the market." address="12 Market Road, Lahore" items={FACTS.slice(0, 2)} variant="split" />],
    ['MapBlock.full', <MapBlock key="m2" {...b} heading="Find us" address="12 Market Road, Lahore" variant="full" />],
    ['Timeline.line', <Timeline key="t1" {...b} heading="How a sack becomes a bag" variant="line" items={STEPS} />],
    ['Timeline.steps', <Timeline key="t2" {...b} heading="How a sack becomes a bag" variant="steps" items={STEPS} />],
    ['Timeline.rows', <Timeline key="t3" {...b} heading="How a sack becomes a bag" variant="rows" items={STEPS} />],
    ['PriceTable.table', <PriceTable key="p1" {...b} heading="Tickets" variant="table" items={PRICES} columns={['Ticket', 'Who for', 'Price']} />],
    ['PriceTable.cards', <PriceTable key="p2" {...b} heading="Tickets" variant="cards" items={PRICES} highlight={1} />],
    ['PriceTable.rows', <PriceTable key="p3" {...b} heading="Tickets" variant="rows" items={PRICES} />],
    ['CompareTable.table', <CompareTable key="v1" {...b} heading="Which subscription" columns={['Monthly', 'Fortnightly', 'Weekly']} highlight={1} corner="What you get" rows={[['Hand-tied by us', 'yes', 'yes', 'yes'], ['A vase with the first one', 'no', 'yes', 'yes'], ['Delivery', 'Local', 'Local', 'Anywhere in town'], ['Pause when you are away', 'no', 'no', 'yes']]} />],
    ['DataTable.table', <DataTable key="d1" {...b} heading="What Market Row carries" columns={['Stock', 'Sold by', 'Minimum', 'Price']} rows={[['Cut flowers', 'The bunch', '10', '£4.20'], ['Foliage and greens', 'The box', '1', '£18.00'], ['Sundries', 'The piece', '1', '£2.50'], ['Standing orders, set up around your week', 'The week', '1', '£120.00']]} />],
    ['DataTable.meter', <DataTable key="d2" {...b} heading="Where the year went" columns={['Month', 'Roasted']} meter={1} rows={[['January', '210 kg'], ['February', '164 kg'], ['March', '248 kg'], ['April', '192 kg']]} />],
    ['GalleryGrid.cards', <GalleryGrid key="g1" {...b} heading="This week" variant="cards" photos={PHOTOS.slice(0, 3)} />],
    ['GalleryGrid.lightbox', <GalleryGrid key="g2" {...b} heading="The place" variant="lightbox" photos={PHOTOS} />],
    ['GalleryGrid.mosaic', <GalleryGrid key="g3" {...b} heading="The place" variant="mosaic" photos={PHOTOS} />],
    ['GalleryGrid.carousel', <GalleryGrid key="g4" {...b} heading="The place" variant="carousel" photos={PHOTOS} />],
    ['LogoWall.row', <LogoWall key="l1" {...b} heading="Who we roast for" variant="row" items={['Bar Italia', 'The Long Table', 'Fifth Street', 'Harbour Kitchen', 'Marlowe & Sons']} />],
    ['LogoWall.marquee', <LogoWall key="l2" {...b} heading="Who we roast for" variant="marquee" items={['Bar Italia', 'The Long Table', 'Fifth Street', 'Harbour Kitchen', 'Marlowe & Sons']} />],
    ['TeamGrid.cards', <TeamGrid key="u1" {...b} heading="The people" variant="cards" items={PHOTOS.slice(0, 3).map(({ title, text, src, alt }) => ({ title, text, photo: { src, alt } }))} />],
    ['TeamGrid.list', <TeamGrid key="u2" {...b} heading="The people" variant="list" items={FACTS} />],
    ['Testimonials.big', <Testimonials key="w1" {...b} heading="What people say" variant="big" items={QUOTES} />],
    ['Testimonials.columns', <Testimonials key="w2" {...b} heading="What people say" variant="columns" items={QUOTES} />],
    ['Testimonials.cards', <Testimonials key="w3" {...b} heading="What people say" variant="cards" items={QUOTES} />],
    ['ChartBlock.top', <ChartBlock key="h1" {...b} id={`${tone}a`} heading="Roasted, month by month" body="In kilos, this year so far." chart="bars" rows={CHART} />],
    ['ChartBlock.side', <ChartBlock key="h2" {...b} id={`${tone}b`} head="side" heading="Where the beans come from" body="By share of last year’s buying." chart="donut" rows={[{ label: 'Colombia', value: '42' }, { label: 'Ethiopia', value: '31' }, { label: 'Guatemala', value: '17' }, { label: 'Kenya', value: '10' }]} />],
  ];
}

/** Every block on every tone: what kit-fit measures. */
export default function KitBlocks() {
  return TONES.map((tone) => (
    <div key={tone} data-gallery-tone={tone}>
      {pieces(tone).map(([name, node]) => (
        <div key={name} data-gallery-piece={name}>
          {node}
        </div>
      ))}
    </div>
  ));
}
