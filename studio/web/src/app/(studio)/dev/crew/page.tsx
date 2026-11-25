import { notFound } from 'next/navigation';
import { CrewLab } from './crew-lab';

/** The crew on its own (components/studio/characters/crew-layer.tsx): mock mode only, a 404 anywhere else (like /dev/kiln). */
export default function CrewPage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <CrewLab />;
}
