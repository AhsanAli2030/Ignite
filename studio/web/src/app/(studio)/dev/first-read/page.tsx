import { notFound } from 'next/navigation';
import { Demo } from './demo';

/** Home's first visit with a switch for how the first read answers (spec 2026-11-17-studio-home-alive-design.md §2): mock mode only, a 404 anywhere else (like /dev/kiln). */
export default function FirstReadPage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <Demo />;
}
