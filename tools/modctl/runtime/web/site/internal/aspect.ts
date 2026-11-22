// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
/**
 * '4/3', '4:3', 1.5 → a CSS aspect-ratio. Anything else falls back to 4/3, so a picture or map never collapses to nothing.
 * Lives apart from the client components because server components call it too.
 */
export function aspectRatio(aspect: string | number | undefined): string {
  const text = String(aspect ?? '').trim().replace(/\s*[:/]\s*/, ' / ');
  return /^\d+(\.\d+)?( \/ \d+(\.\d+)?)?$/.test(text) && parseFloat(text) > 0 ? text : '4 / 3';
}
