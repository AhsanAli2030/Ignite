/**
 * Not Found Page: one sentence in Kiln's own state, and the way home.
 */

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Gone, StateButton } from '@/components/studio/states/states';

export default function NotFound() {
  const router = useRouter();

  return (
    <main>
      <Gone page heading sentence="This page isn’t here.">
        <Link className="k-btn k-btn--primary" href="/"><span className="k-btn__label">Go home</span></Link>
        <StateButton onClick={() => router.back()}>Go back</StateButton>
      </Gone>
    </main>
  );
}
