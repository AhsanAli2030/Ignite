import type { MetadataRoute } from 'next';
import { siteUrl } from '@/kit/internal/site-url';
import { site } from '@/site/config';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return site.pages.map((page) => ({
    url: new URL(page.path, base).toString(),
    lastModified: new Date(),
  }));
}
