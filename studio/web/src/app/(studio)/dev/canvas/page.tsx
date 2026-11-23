import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CanvasLab } from './canvas-lab';

/** The canvas on its own (components/studio/theater/canvas.tsx): mock mode only, a 404 anywhere else. */
export default function CanvasPage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <Suspense><CanvasLab /></Suspense>;
}
