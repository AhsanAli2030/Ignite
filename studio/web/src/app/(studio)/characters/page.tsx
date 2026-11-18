import type { Metadata } from 'next';
import { PageHead } from '@/components/studio/frame/page-head';
import { ConnectionNote } from '@/components/studio/states/connection';
import { CharactersView } from '@/components/studio/characters/characters-view';

export const metadata: Metadata = { title: 'Characters' };

/** Characters (docs/superpowers/specs/2026-11-18-studio-characters-design.md): the page head, then every character on one line, to meet and to choose. */
export default function CharactersPage() {
  return (
    <>
      <PageHead />
      <ConnectionNote />
      <CharactersView />
    </>
  );
}
