'use client';

import { useMemo } from 'react';

const LIMIT_LINES = 2000;
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]);

/** One line of JSON in Kiln CodeBlock's palette (plan-spec.js `jsonLine`): keys, strings, numbers, true/false/null, punctuation. */
export function jsonLine(l: string) {
  return esc(l).replace(/(&quot;)((?:[^&\\]|\\.|&(?!quot;))*?)&quot;(\s*:)?|(-?\b\d+(?:\.\d+)?\b)|\b(true|false|null)\b|([{}[\],:])/g, (_, q, str, colon, num, kw, pun) => {
    if (q) return colon ? `<span class="k-code__key">"${str}"</span><span class="k-code__pun">:</span>` : `<span class="k-code__${str.startsWith('$') ? 'hot' : 'str'}">"${str}"</span>`;
    if (num) return `<span class="k-code__num">${num}</span>`;
    if (kw) return `<span class="k-code__kw">${kw}</span>`;
    return `<span class="k-code__pun">${pun}</span>`;
  });
}

/** The pretty-printed text of a JSON file (as written when it doesn't parse), for the body and for Copy. */
export const prettyJson = (content: string) => { try { return JSON.stringify(JSON.parse(content), null, 2); } catch { return content; } };

/** A JSON file's lines in Kiln CodeBlock's body: line numbers from CSS, the palette from tokens; a very long file shows its head. */
export function JsonView({ content }: { content: string }) {
  const lines = useMemo(() => prettyJson(content).split('\n').slice(0, LIMIT_LINES).map(jsonLine), [content]);
  return (
    <pre className="k-code__pre"><code className="k-code__code">
      {lines.map((l, i) => <span key={i} className="k-code__line"><span className="k-code__ln" data-n={i + 1} /><span className="k-code__txt" dangerouslySetInnerHTML={{ __html: l }} /></span>)}
    </code></pre>
  );
}
