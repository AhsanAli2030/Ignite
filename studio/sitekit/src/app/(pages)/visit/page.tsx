import type { Metadata } from 'next';
import { Book } from '@/sections/visit/book';
import { Gallery } from '@/sections/visit/gallery';
import { Intro } from '@/sections/visit/intro';

export const metadata: Metadata = {
  title: 'Visit the roastery',
  description: 'Find the roastery and bar at Cutler’s Yard in Sheffield, book a Saturday cupping, or ask about wholesale.',
};

export default function VisitPage() {
  return (
    <>
      <Intro />
      <Gallery />
      <Book />
    </>
  );
}
