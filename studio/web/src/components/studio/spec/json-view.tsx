'use client';

import { useMemo } from 'react';

const LIMIT_BYTES = 200 * 1024;
const LIMIT_LINES = 400;

/** A JSON file, pretty-printed with line numbers; very large files show their head only. */
export function JsonView({ content, bytes }: { content: string; bytes: number }) {
  const { lines, total } = useMemo(() => {
    let pretty = content;
    try { pretty = JSON.stringify(JSON.parse(content), null, 2); } catch { /* show as written */ }
    const all = pretty.split('\n');
    return { lines: bytes > LIMIT_BYTES ? all.slice(0, LIMIT_LINES) : all, total: all.length };
  }, [content, bytes]);
  const width = String(total).length;

  return (
    <div>
      {lines.length < total && (
        <p className="mb-3 text-meta text-muted-foreground">
          A large file: showing the first <span className="studio-num text-foreground">{LIMIT_LINES}</span> of <span className="studio-num text-foreground">{total.toLocaleString('en-GB')}</span> lines. Download the spec for the whole of it.
        </p>
      )}
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <pre className="studio-num min-w-max py-3 text-[0.8125rem] leading-[1.6]">
          {lines.map((l, i) => (
            <div key={i} className="flex">
              <span className="sticky left-0 shrink-0 select-none bg-card pr-4 pl-4 text-right text-faint" style={{ width: `${width + 3}ch` }}>{i + 1}</span>
              <code className="pr-6 whitespace-pre text-foreground/90">{l}</code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
