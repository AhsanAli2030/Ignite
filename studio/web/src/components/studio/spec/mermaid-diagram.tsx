'use client';

import { useEffect, useId, useState } from 'react';
import { useTheme } from 'next-themes';

/** Reads a CSS token from the page so diagrams follow the light or dark palette. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let queue: Promise<unknown> = Promise.resolve();

/**
 * Renders a Mermaid diagram in Studio's palette. Renders are queued, since mermaid keeps global
 * state; on a parse error the source is shown as code instead.
 */
export function MermaidDiagram({ code }: { code: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { resolvedTheme } = useTheme();
  // The drawing is kept with the input it came from, so a new code/theme shows the placeholder
  // until it is redrawn, without resetting state inside the effect.
  const input = `${resolvedTheme ?? ''}\u0000${code}`;
  const [drawn, setDrawn] = useState<{ input: string; svg: string | null; width: number | null; failed: boolean } | null>(null);
  const current = drawn?.input === input ? drawn : null;
  const svg = current?.svg ?? null;
  const width = current?.width ?? null;
  const failed = current?.failed ?? false;

  useEffect(() => {
    let alive = true;
    queue = queue.then(async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        const font = getComputedStyle(document.body).fontFamily;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: font,
          themeVariables: {
            fontFamily: font,
            fontSize: '13px',
            background: token('--background'),
            primaryColor: token('--card'),
            primaryTextColor: token('--foreground'),
            primaryBorderColor: token('--border-strong'),
            lineColor: token('--muted-foreground'),
            secondaryColor: token('--muted'),
            tertiaryColor: token('--background'),
            noteBkgColor: token('--muted'),
            noteTextColor: token('--foreground'),
            noteBorderColor: token('--border-strong'),
            actorBkg: token('--card'),
            actorBorder: token('--border-strong'),
            actorTextColor: token('--foreground'),
            signalColor: token('--muted-foreground'),
            signalTextColor: token('--foreground'),
            labelBoxBkgColor: token('--card'),
            labelBoxBorderColor: token('--border-strong'),
            labelTextColor: token('--foreground'),
            edgeLabelBackground: token('--background'),
          },
        });
        const { svg: out } = await mermaid.render(`m${id}${resolvedTheme ?? ''}`, code);
        // Mermaid caps the svg at its natural width and lets it shrink; wide diagrams then become
        // unreadable, so keep the natural width and let the figure scroll sideways instead.
        const natural = Number(/max-width:\s*([\d.]+)px/.exec(out)?.[1]);
        if (alive) setDrawn({ input, svg: out, width: Number.isFinite(natural) && natural > 0 ? Math.ceil(natural) : null, failed: false });
      } catch {
        if (alive) setDrawn({ input, svg: null, width: null, failed: true });
        document.getElementById(`dm${id}${resolvedTheme ?? ''}`)?.remove();
      }
    });
    return () => { alive = false; };
  }, [code, id, resolvedTheme, input]);

  if (failed) {
    return (
      <pre className="studio-num overflow-x-auto rounded-md border border-border bg-card px-4 py-3 text-[0.8125rem] leading-relaxed text-muted-foreground">{code}</pre>
    );
  }
  return (
    <figure className="my-6 overflow-x-auto rounded-md border border-border bg-card px-4 py-5">
      {svg ? (
        <div className="mx-auto [&_svg]:h-auto [&_svg]:!max-w-none [&_svg]:w-full" style={{ width: width ? `${width}px` : 'auto', minWidth: width ? `min(${width}px, 100%)` : undefined }} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="h-40 rounded-[4px] bg-muted motion-safe:animate-pulse" aria-label="Drawing the diagram" />
      )}
    </figure>
  );
}
