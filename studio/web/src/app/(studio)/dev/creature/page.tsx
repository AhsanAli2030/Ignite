import { notFound } from 'next/navigation';
import { Playground } from './playground';

/** The live creature's playground: mock mode only, a 404 anywhere else (like /dev/kiln). */
export default function CreaturePage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <Playground />;
}
