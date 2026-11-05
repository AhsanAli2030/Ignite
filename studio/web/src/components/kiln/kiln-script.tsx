import Script from 'next/script';

// Simple/Technical before the first paint: lib/studio/detail.ts owns the attribute and the key.
const DETAIL_INIT = "try{document.documentElement.dataset.view=localStorage.getItem('studio.view')==='technical'?'technical':'simple'}catch(e){}";

/**
 * Kiln's runtime (icon sprite, tooltips, segmented arrows, `window.Kiln`), and Simple/Technical on <html data-view> (Kiln's CSS
 * reads it), both before hydration; see src/kiln/kiln.d.ts and lib/studio/detail.ts.
 */
export function KilnScript() {
  // App Router runs beforeInteractive scripts rendered from the root layout; the rule only knows pages/_document.
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-before-interactive-script-outside-document */}
      <Script id="studio-detail" strategy="beforeInteractive">{DETAIL_INIT}</Script>
      {/* eslint-disable-next-line @next/next/no-before-interactive-script-outside-document */}
      <Script src="/kiln/bundle.js" strategy="beforeInteractive" />
    </>
  );
}
