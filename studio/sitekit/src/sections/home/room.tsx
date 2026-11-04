import { Carousel, Container, Photo, Reveal, Section } from '@/kit';

const PHOTOS = [
  { src: 'unsplash:1501339847302-ac426a4a7cbb', alt: 'The bar under its lit sign and hanging green lamps', caption: 'The bar, open Thursday to Sunday' },
  { src: 'unsplash:1509042239860-f550ce710b93', alt: 'Three flat whites on a wooden table among potted plants', caption: 'Flat whites, in the back room' },
  { src: 'unsplash:1495474472287-4d71bcdd2085', alt: 'Hands bringing together two lattes and an iced coffee', caption: 'Saturday, after the cupping' },
  { src: 'unsplash:1442512595331-e89e73853f31', alt: 'A pour-over brewing beside a steel kettle', caption: 'Filter, always a different one' },
  { src: 'unsplash:1514432324607-a09d9b4aefdd', alt: 'A black coffee seen from above on a wooden table', caption: 'Espresso over ice water' },
];

export function Room() {
  return (
    <Section pad="lg">
      <Container width="wide">
        <Reveal as="h2" className="mb-10 max-w-[18ch] text-title font-semibold">
          The bar is at the front of the roastery
        </Reveal>
      </Container>
      <Carousel bleed label="Photos of the bar">
        {PHOTOS.map((photo) => (
          <figure key={photo.src}>
            <Photo src={photo.src} alt={photo.alt} aspect="4/5" sizes="(min-width: 1024px) 36vw, (min-width: 640px) 56vw, 84vw" className="rounded-site" />
            <figcaption className="mt-3 text-sm text-muted">{photo.caption}</figcaption>
          </figure>
        ))}
      </Carousel>
    </Section>
  );
}
