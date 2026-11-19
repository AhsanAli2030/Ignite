import { notFound } from 'next/navigation';
import { WaitLab } from './wait-lab';

/** The interview's wait, with every character (prototype of the v3 interview panel): mock mode only, a 404 anywhere else (like /dev/creature). */
export default function InterviewLabPage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <WaitLab />;
}
