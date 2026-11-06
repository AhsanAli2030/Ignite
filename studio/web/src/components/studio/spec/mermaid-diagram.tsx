'use client';

import { useEffect, useId, useState } from 'react';
import { useTheme } from 'next-themes';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';

/** Reads a CSS token from the page so diagrams follow the light or dark palette. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const TITLE: [RegExp, string][] = [[/^stateDiagram/, 'States'], [/^sequenceDiagram/, 'Sequence'], [/^erDiagram/, 'Tables'], [/^(flowchart|graph)\b/, 'Flow']];
const titleOf = (code: string) => TITLE.find(([re]) => re.test(code.trim()))?.[1] ?? 'Diagram';

let queue: Promise<unknown> = Promise.resolve();

/**
 * A Mermaid diagram as Kiln SpecDoc's figure: a bar with its title and a button that shows the source (a bare CodeBlock),
 * then the drawing in Kiln's tokens at its natural size, scrolling sideways in a narrow panel. Renders are queued, since
 * mermaid keeps global state; on a parse error the source is shown instead.
 */
export function MermaidDiagram({ code }: { code: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { resolvedTheme } = useTheme();
  const [source, setSource] = useState(false);
  // The drawing is kept with the input it came from, so a new code/theme shows nothing until it is redrawn.
  const input = `${resolvedTheme ?? ''}\u0000${code}`;
  const [drawn, setDrawn] = useState<{ input: string; svg: string | null; width: number | null; failed: boolean } | null>(null);
  const current = drawn?.input === input ? drawn : null;
  const title = titleOf(code);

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
            fontSize: '12px',
            background: token('--surface-sunken'),
            primaryColor: token('--surface'),
            primaryTextColor: token('--ink'),
            primaryBorderColor: token('--line-strong'),
            lineColor: token('--text-subtle'),
            secondaryColor: token('--surface-raised'),
            tertiaryColor: token('--surface-sunken'),
            noteBkgColor: token('--surface-raised'),
            noteTextColor: token('--ink'),
            noteBorderColor: token('--line-strong'),
            actorBkg: token('--surface'),
            actorBorder: token('--line-strong'),
            actorTextColor: token('--ink'),
            signalColor: token('--text-subtle'),
            signalTextColor: token('--text-muted'),
            labelBoxBkgColor: token('--surface'),
            labelBoxBorderColor: token('--line-strong'),
            labelTextColor: token('--ink'),
            edgeLabelBackground: token('--surface-sunken'),
          },
        });
        const { svg: out } = await mermaid.render(`m${id}${resolvedTheme ?? ''}`, code);
        // Mermaid caps the svg at its natural width and lets it shrink; keep the natural width and scroll sideways instead.
        const natural = Number(/max-width:\s*([\d.]+)px/.exec(out)?.[1]);
        if (alive) setDrawn({ input, svg: out, width: Number.isFinite(natural) && natural > 0 ? Math.ceil(natural) : null, failed: false });
      } catch {
        if (alive) setDrawn({ input, svg: null, width: null, failed: true });
        document.getElementById(`dm${id}${resolvedTheme ?? ''}`)?.remove();
      }
    });
    return () => { alive = false; };
  }, [code, id, resolvedTheme, input]);

  const failed = current?.failed ?? false;
  return (
    <figure className="k-specdoc__fig" data-source={source || failed ? '' : undefined}>
      <div className="k-specdoc__figbar">
        <Icon name="graph" size="sm" /><b>{title}</b>
        {!failed && (
          <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label="Show the source" {...tip('Show the source')} aria-pressed={source} onClick={() => setSource((s) => !s)}><Icon name="code" /></button>
        )}
      </div>
      <div className="k-specdoc__canvas" tabIndex={0} role="region" aria-label={title}>
        {current?.svg && <div style={{ width: current.width ? `${current.width}px` : undefined }} dangerouslySetInnerHTML={{ __html: current.svg }} />}
      </div>
      <div className="k-specdoc__src">
        <div className="k-code k-code--bare">
          <div className="k-code__scroll" tabIndex={0} role="region" aria-label="Diagram source">
            <pre className="k-code__pre"><code className="k-code__code">
              {code.split('\n').map((l, i) => <span key={i} className="k-code__line"><span className="k-code__ln" data-n={i + 1} /><span className="k-code__txt">{l}</span></span>)}
            </code></pre>
          </div>
        </div>
      </div>
    </figure>
  );
}
