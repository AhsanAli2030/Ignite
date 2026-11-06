import type { PageState } from 'studio-shared';

/** A page's card on the Build page, as its node on the map: raw (planned, nothing written), firing (being made, checked or fixed), built, failed. */
export function nodeStateOf(s: PageState): 'raw' | 'firing' | 'built' | 'failed' {
  switch (s) {
    case 'writing': case 'checking': case 'fixing': return 'firing';
    case 'ready': return 'built';
    case 'failed': return 'failed';
    default: return 'raw';
  }
}
