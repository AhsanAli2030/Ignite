import { Container, Lightbox, Section } from '@/kit';

const PHOTOS = [
  { src: 'unsplash:1501339847302-ac426a4a7cbb', alt: 'The bar under its lit sign and hanging green lamps' },
  { src: 'unsplash:1442512595331-e89e73853f31', alt: 'A pour-over brewing beside a steel kettle' },
  { src: 'unsplash:1447933601403-0c6688de566e', alt: 'A tray of freshly roasted coffee beans' },
  { src: 'unsplash:1495474472287-4d71bcdd2085', alt: 'Hands bringing together two lattes and an iced coffee' },
  { src: 'unsplash:1509042239860-f550ce710b93', alt: 'Three flat whites on a wooden table among potted plants' },
  { src: 'unsplash:1514432324607-a09d9b4aefdd', alt: 'A black coffee seen from above on a wooden table' },
];

export function Gallery() {
  return (
    <Section pad="sm">
      <Container width="wide">
        <h2 className="sr-only">Photos of the roastery</h2>
        <Lightbox photos={PHOTOS} columns={3} aspect="4/3" />
      </Container>
    </Section>
  );
}
