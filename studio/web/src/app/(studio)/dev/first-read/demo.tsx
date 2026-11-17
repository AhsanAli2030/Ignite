'use client';

/**
 * The first visit as a person meets it, with the way the first read answers set from here (the mock's `_firstread`, as a test sets it): `key` (about 1 s), `subscription`
 * (about 3.5 s, what the owner's server does until it has a key), or one of the ways it goes wrong. The words and Start are real: Start makes a mock project.
 */
import { useEffect, useState } from 'react';
import { Seg, SegItem } from '@/components/kiln/seg';
import { HomeStart } from '@/components/studio/home/home-start';
import '@/components/studio/home/home.css';

const PACES = [
  ['key', 'Key', 'An answer in about a second'],
  ['subscription', 'Subscription', 'An answer in about three and a half seconds'],
  ['fail', 'Fails', 'The server cannot read it'],
  ['refuse', 'Refused', 'Too many reads in a minute'],
  ['malformed', 'Malformed', 'An answer that is not a read'],
  ['hang', 'Never answers', 'Nothing comes back: Studio gives up after six seconds'],
] as const;
const URL = '/api/mock/studio/_firstread';

export function Demo() {
  const [pace, setPace] = useState<string>('subscription');
  useEffect(() => { void fetch(URL).then((r) => r.json()).then((s: { pace: string }) => setPace(s.pace)); }, []);
  const choose = (p: string) => { setPace(p); void fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pace: p }) }); };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 24px', flexWrap: 'wrap' }}>
        <span style={{ font: '500 13px/18px var(--font-sans)', color: 'var(--text-secondary)' }}>The first read</span>
        <Seg label="How the first read answers" size="sm">
          {PACES.map(([k, label]) => <SegItem key={k} data-pace={k} pressed={pace === k} onClick={() => choose(k)}>{label}</SegItem>)}
        </Seg>
        <span style={{ font: '400 12px/16px var(--font-sans)', color: 'var(--text-muted)' }}>{PACES.find(([k]) => k === pace)?.[2]}</span>
      </div>
      <div className="s-home-first"><HomeStart first className="s-home-first__start" /></div>
    </>
  );
}
