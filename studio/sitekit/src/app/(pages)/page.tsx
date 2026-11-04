import type { Metadata } from 'next';
import { Closing } from '@/sections/home/closing';
import { Coffee } from '@/sections/home/coffee';
import { Hero } from '@/sections/home/hero';
import { Numbers } from '@/sections/home/numbers';
import { Origins } from '@/sections/home/origins';
import { Questions } from '@/sections/home/questions';
import { Roast } from '@/sections/home/roast';
import { Room } from '@/sections/home/room';

export const metadata: Metadata = {
  title: { absolute: 'Marrow & Grain: coffee roasted slowly in Sheffield' },
  description: 'A small coffee roastery in Sheffield. Roasted slowly on a 1950s drum, sold within the week.',
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <Origins />
      <Coffee />
      <Roast />
      <Numbers />
      <Room />
      <Questions />
      <Closing />
    </>
  );
}
