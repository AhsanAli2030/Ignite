import { notFound } from 'next/navigation';
import { KilnGallery } from './gallery';

/** The Kiln gallery (e2e/tests/conversation.spec.ts renders it): mock mode only, a 404 anywhere else. */
export default function KilnPage() {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') notFound();
  return <KilnGallery />;
}
