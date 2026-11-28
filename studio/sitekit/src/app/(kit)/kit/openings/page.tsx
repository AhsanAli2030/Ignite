import type { Metadata } from 'next';
import { HomeOpening, type OpeningLayout } from '@/kit';

export const metadata: Metadata = { title: 'Kit openings', robots: { index: false } };

const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;
const LAYOUTS: OpeningLayout[] = ['statement', 'caption', 'split', 'overlap', 'collage', 'index', 'marquee', 'form'];
const PHOTOS = [
  { src: 'unsplash:1495474472287-4d71bcdd2085', alt: 'A cup of coffee on a wooden table' },
  { src: 'unsplash:1509042239860-f550ce710b93', alt: 'Coffee being poured' },
  { src: 'unsplash:1501339847302-ac426a4a7cbb', alt: 'A café counter' },
  { src: 'unsplash:1514432324607-a09d9b4aefdd', alt: 'Coffee beans' },
];
const ITEMS = [
  { label: 'What we roast', href: '/kit', note: 'Six coffees, changed with the harvest' },
  { label: 'Visit the café', href: '/kit', note: 'Open every day from seven' },
  { label: 'Book a cupping', href: '/kit', note: 'Saturdays at ten, eight seats' },
];

/** Every opening on every tone: what kit-fit measures. */
export default function KitOpenings() {
  return TONES.map((tone) => (
    <div key={tone} data-gallery-tone={tone}>
      {LAYOUTS.map((layout) => (
        <div key={layout} data-gallery-piece={`HomeOpening.${layout}`}>
          <HomeOpening
            layout={layout}
            tone={layout === 'caption' ? undefined : tone}
            eyebrow="Roasted in Leeds since 2014"
            heading="Coffee roasted on Tuesday, in your cup by Friday"
            body="We roast small batches every week and pour them at the counter on Call Lane. Come in, taste, take a bag home."
            cta={{ label: 'Book a cupping', href: '/kit' }}
            second={{ label: 'See the coffees', href: '/kit' }}
            photos={PHOTOS}
            items={ITEMS}
            aside={<p className="text-muted">The booking form sits here.</p>}
          />
        </div>
      ))}
    </div>
  ));
}
