import { readFileSync } from 'node:fs';
import path from 'node:path';
import { site } from '@/site/config';

export const contentType = 'image/svg+xml';

function colour(css: string, token: string, fallback: string): string {
  return new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1] ?? fallback;
}

/** The site's favicon: the first letter of its name, in its accent colours. */
export default function Icon() {
  let css = '';
  try {
    css = readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), 'src/site/tokens.css'), 'utf8');
  } catch {
    // Falls back to the colours below.
  }
  const letter = (site.name.trim().charAt(0) || ' ').toUpperCase().replace('&', '&amp;').replace('<', '&lt;');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    `<rect width="32" height="32" rx="7" fill="${colour(css, 'accent', '#1f4bd8')}"/>` +
    `<text x="16" y="22.500" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif" font-size="20" font-weight="600" fill="${colour(css, 'accent-ink', '#ffffff')}">${letter}</text>` +
    '</svg>';
  return new Response(svg, { headers: { 'content-type': contentType } });
}
