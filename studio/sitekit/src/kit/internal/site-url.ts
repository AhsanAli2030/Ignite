import { site } from '@/site/config';

/** The site's public address: for metadata, the sitemap and robots.txt. A bad value in the environment can't break the build. */
export function siteUrl(): URL {
  for (const candidate of [process.env.NEXT_PUBLIC_SITE_URL, site.url]) {
    if (!candidate) continue;
    try {
      return new URL(candidate);
    } catch {
      console.warn(`Site: "${candidate}" is not a full address, so it was ignored.`);
    }
  }
  return new URL('http://localhost:3000');
}
