'use client';

import { memo, useLayoutEffect, useRef, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MermaidDiagram } from './mermaid-diagram';

/** Resolves a relative link inside the spec folder against the file it appears in. */
function resolve(from: string, href: string): string {
  const base = from.includes('/') ? from.split('/').slice(0, -1) : [];
  for (const part of href.split('#')[0].split('/')) {
    if (part === '..') base.pop();
    else if (part && part !== '.') base.push(part);
  }
  return base.join('/');
}

const isExternal = (href: string) => /^(https?:|mailto:|#)/.test(href);

type Node = { type: string; depth?: number; data?: { hProperties?: Record<string, string> }; children?: Node[] };
/** The paragraph right under the file's title is its lead. */
const lead = () => (tree: Node) => {
  const k = tree.children ?? [], i = k.findIndex((n) => n.type === 'heading' && n.depth === 1), next = k[i + 1];
  if (i >= 0 && next?.type === 'paragraph') next.data = { hProperties: { className: 'k-specdoc__p k-specdoc__lead' } };
};
const textOf = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join('') : '');

/**
 * The spec's markdown in Kiln SpecDoc's reading column: titles, prose, code spans, tables, lists and diagrams. Parsed again
 * only when the file changes (`content`, `path`), not when the page around it renders: `onOpen` is read when a link is clicked.
 */
export const MarkdownView = memo(function MarkdownView({ content, path, onOpen }: { content: string; path: string; onOpen: (path: string) => void }) {
  const open = useRef(onOpen);
  useLayoutEffect(() => { open.current = onOpen; });
  const components: Components = {
    h1: ({ children }) => <h1 className="k-specdoc__h1">{children}</h1>,
    h2: ({ children }) => <h2 className="k-specdoc__h2">{children}</h2>,
    h3: ({ children }) => <h3 className="k-specdoc__h3">{children}</h3>,
    h4: ({ children }) => <h3 className="k-specdoc__h3">{children}</h3>,
    p: ({ className, children }) => <p className={className ?? 'k-specdoc__p'}>{children}</p>,
    ul: ({ children }) => <ul className="k-specdoc__list">{children}</ul>,
    ol: ({ children }) => <ol className="k-specdoc__list">{children}</ol>,
    a: ({ href = '', children }) =>
      isExternal(href)
        ? <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{children}</a>
        : <a href={href} onClick={(e) => { e.preventDefault(); open.current(resolve(path, href)); }}>{children}</a>,
    table: ({ children }) => <div className="k-specdoc__tablewrap" tabIndex={0} role="region" aria-label="Table"><table className="k-specdoc__table">{children}</table></div>,
    th: ({ children }) => <th scope="col">{children}</th>,
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const text = textOf(children).replace(/\n$/, '');
      const lang = /language-(\w+)/.exec(className ?? '')?.[1];
      if (lang === 'mermaid') return <MermaidDiagram code={text} />;
      if (lang || text.includes('\n')) {
        return (
          <div className="k-code k-code--bare">
            <div className="k-code__scroll" tabIndex={0} role="region" aria-label="Code">
              <pre className="k-code__pre"><code className="k-code__code">
                {text.split('\n').map((l, i) => <span key={i} className="k-code__line"><span className="k-code__ln" data-n={i + 1} /><span className="k-code__txt">{l}</span></span>)}
              </code></pre>
            </div>
          </div>
        );
      }
      return <code className="k-specdoc__c">{children}</code>;
    },
  };
  return (
    <article className="k-specdoc__doc">
      <ReactMarkdown remarkPlugins={[remarkGfm, lead]} components={components}>{content}</ReactMarkdown>
    </article>
  );
}, (a, b) => a.content === b.content && a.path === b.path);
