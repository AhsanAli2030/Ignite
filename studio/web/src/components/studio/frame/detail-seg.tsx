'use client';

import { Seg, SegItem } from '@/components/kiln/seg';
import { tip } from '@/components/kiln/tooltip-attrs';
import { setDetail, useDetailChoice } from '@/lib/studio/detail';

/** Simple or Technical: always visible, never behind a menu (Kiln TopBar). */
export function DetailSeg({ className, bare }: { className?: string; bare?: boolean }) {
  const detail = useDetailChoice();
  return (
    <Seg label="Detail" size="sm" className={className} {...(bare ? {} : tip('Simple or Technical', '⇧⌘T'))}>
      <SegItem pressed={detail === 'simple'} onClick={() => setDetail('simple')}>Simple</SegItem>
      <SegItem pressed={detail === 'technical'} onClick={() => setDetail('technical')}>Technical</SegItem>
    </Seg>
  );
}
