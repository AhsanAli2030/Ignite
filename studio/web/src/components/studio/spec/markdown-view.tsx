'use client';

import type { ReactNode } from 'react';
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

/** The spec's markdown, set as editorial prose: serif headings, quiet tables, mono code. */
export function MarkdownView({ content, path, onOpen }: { content: string; path: string; onOpen: (path: string) => void }) {
  const components: Components = {
    h1: ({ children }) => <h1 className="studio-display mt-2 mb-6 text-[2rem] leading-[1.15] text-balance sm:text-[2.25rem]">{children}</h1>,
    h2: ({ children }) => <h2 className="studio-display mt-12 mb-4 border-t border-border pt-6 text-[1.5rem] leading-tight">{children}</h2>,
    h3: ({ children }) => <h3 className="mt-8 mb-3 text-[1.0625rem] font-medium">{children}</h3>,
    h4: ({ children }) => <h4 className="studio-eyebrow mt-6 mb-2">{children}</h4>,
    p: ({ children }) => <p className="my-4 text-pretty">{children}</p>,
    ul: ({ children }) => <ul className="my-4 list-disc space-y-1.5 pl-5 marker:text-faint">{children}</ul>,
    ol: ({ children }) => <ol className="my-4 list-decimal space-y-1.5 pl-5 marker:font-mono marker:text-faint">{children}</ol>,
    li: ({ children }) => <li className="pl-1">{children}</li>,
    strong: ({ children }) => <strong className="font-medium text-foreground">{children}</strong>,
    em: ({ children }) => <em className="text-foreground/90">{children}</em>,
    hr: () => <hr className="my-10 border-border" />,
    blockquote: ({ children }) => <blockquote className="my-6 border-l-2 border-border-strong pl-4 text-muted-foreground">{children}</blockquote>,
    a: ({ href = '', children }) =>
      isExternal(href) ? (
        <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noreferrer" className="text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">{children}</a>
      ) : (
        <button type="button" onClick={() => onOpen(resolve(path, href))} className="text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">{children}</button>
      ),
    table: ({ children }) => (
      <div className="my-6 w-full overflow-x-auto border-y border-border">
        <table className="w-full min-w-[32rem] border-collapse text-left text-[0.875rem] leading-snug">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="border-b border-border-strong">{children}</thead>,
    th: ({ children }) => <th className="studio-eyebrow px-3 py-2.5 align-bottom font-normal first:pl-0">{children}</th>,
    td: ({ children }) => <td className="border-t border-border px-3 py-2.5 align-top first:pl-0">{children}</td>,
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const text = String(children ?? '').replace(/\n$/, '');
      const lang = /language-(\w+)/.exec(className ?? '')?.[1];
      if (lang === 'mermaid') return <MermaidDiagram code={text} />;
      if (lang || text.includes('\n')) {
        return (
          <pre className="my-5 overflow-x-auto rounded-md border border-border bg-card px-4 py-3 text-[0.8125rem] leading-relaxed">
            <code className="studio-num">{text}</code>
          </pre>
        );
      }
      return <code className="studio-num rounded-[3px] bg-muted px-1 py-px text-[0.85em] text-foreground">{children as ReactNode}</code>;
    },
  };
  return (
    <article className="max-w-[46rem] text-[1rem] leading-[1.7] text-foreground/90">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{content}</ReactMarkdown>
    </article>
  );
}
