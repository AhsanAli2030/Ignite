import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { canonHost, classify, localName } from '../shared';

const PRIVATE = 'That address is on this computer or a private network. Studio only visits public websites.';
const NOT_A_URL = 'That doesn’t look like a website address. Try something like https://www.example.com';

/** Test fixtures on this machine, outside production only: exact host:port pairs. */
export function exploreAllow(): string[] {
  if (process.env.NODE_ENV === 'production') return [];
  return (process.env.STUDIO_EXPLORE_ALLOW ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^(127\.0\.0\.1|localhost):\d+$/.test(x));
}

/**
 * A URL the person typed, as Studio will load it, or a 400 in words. The name is looked up too, but one that doesn't
 * resolve isn't refused here: the run says so, and the guard makes the real decision on every request.
 */
export async function checkSiteUrl(raw: unknown): Promise<URL> {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || /\s/.test(text)) throw new BadRequestException(NOT_A_URL);
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text) ? text : `https://${text}`);
  } catch {
    throw new BadRequestException(NOT_A_URL);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new BadRequestException('Use an address that starts with https:// or http://');
  if (u.username || u.password) throw new BadRequestException('Use the address without a name or password in it');
  if (exploreAllow().includes(u.host.toLowerCase())) return u;
  const c = canonHost(u.hostname);
  if (!c) throw new BadRequestException(NOT_A_URL);
  if (c.ip) {
    if (classify(c.ip) !== 'public') throw new BadRequestException(PRIVATE);
    return u;
  }
  if (c.host === 'localhost' || c.host.endsWith('.localhost') || c.host.endsWith('.local') || c.host.endsWith('.internal')) throw new BadRequestException(PRIVATE);
  if (localName(c.host)) throw new BadRequestException(NOT_A_URL);
  const answers = await Promise.race([
    lookup(c.host, { all: true }).catch(() => []),
    new Promise<{ address: string }[]>((res) => setTimeout(() => res([]), 3000)),
  ]);
  if (answers.some((a) => classify(a.address) !== 'public')) throw new BadRequestException(PRIVATE);
  return u;
}

/** The host as a person thinks of it: www. and a trailing dot make no difference. */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  } catch {
    return url.toLowerCase();
  }
};
