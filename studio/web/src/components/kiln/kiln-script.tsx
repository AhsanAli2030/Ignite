import Script from 'next/script';

/** Kiln's runtime (icon sprite, tooltips, segmented arrows, `window.Kiln`). Runs before hydration; see src/kiln/kiln.d.ts. */
export function KilnScript() {
  // App Router runs beforeInteractive scripts rendered from the root layout; the rule only knows pages/_document.
  // eslint-disable-next-line @next/next/no-before-interactive-script-outside-document
  return <Script src="/kiln/bundle.js" strategy="beforeInteractive" />;
}
