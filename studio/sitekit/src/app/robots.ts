import type { MetadataRoute } from 'next';
import { siteUrl } from '@/kit/internal/site-url';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/kit'] },
    sitemap: new URL('/sitemap.xml', siteUrl()).toString(),
  };
}
