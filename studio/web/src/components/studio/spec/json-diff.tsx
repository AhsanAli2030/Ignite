'use client';

import { useMemo } from 'react';
import { hunks, type Diff } from '@/lib/studio/spec/diff';
import { jsonLine } from './json-view';

/**
 * A JSON file against the version before it, in Kiln CodeBlock's diff body (`k-code--diff`, `plan-spec.js` `codeHtml`): two number
 * columns, a sign, the added and removed lines on their soft grounds, three lines of context around each change and "⋯ N lines"
 * for the rest. A change carries a hidden "added:" or "removed:" word for readers that do not see the colour.
 */
export function JsonDiffView({ diff }: { diff: Diff }) {
  const shown = useMemo(() => hunks(diff), [diff]);
  return (
    <pre className="k-code__pre"><code className="k-code__code">
      {shown.map((r, i) => {
        if (r.op === 'gap') {
          return <span key={i} className="k-code__line k-code__line--ctx"><span className="k-code__ln" data-n="" /><span className="k-code__ln" data-n="" /><span className="k-code__sign" data-s="" /><span className="k-code__txt">⋯ {r.count} lines</span></span>;
        }
        const sign = r.op === 'add' ? '+' : r.op === 'rm' ? '−' : '';
        return (
          <span key={i} className={`k-code__line k-code__line--${r.op}`}>
            <span className="k-code__ln" data-n={r.a ?? ''} /><span className="k-code__ln" data-n={r.b ?? ''} /><span className="k-code__sign" data-s={sign} />
            <span className="k-code__txt">{sign && <span className="k-sr">{r.op === 'add' ? 'added: ' : 'removed: '}</span>}<span dangerouslySetInnerHTML={{ __html: jsonLine(r.text) }} /></span>
          </span>
        );
      })}
    </code></pre>
  );
}
