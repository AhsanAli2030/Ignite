/**
 * Auth console — the login page's signature element. A live-typing developer
 * boot/auth log that echoes the /new-dashboard IDE status bar.
 */

import s from './login-theme.module.css';

interface Line {
  glyph: string;
  glyphClass: string;
  text: string;
}

const lines: Line[] = [
  { glyph: '$', glyphClass: 'text-[var(--lg-copper)]', text: 'codecraft auth --login' },
  { glyph: '→', glyphClass: 'text-[var(--lg-ink-muted)]', text: 'resolving workspace · fra1' },
  { glyph: '✓', glyphClass: 'text-[var(--lg-emerald)]', text: 'tls handshake · 38ms' },
  { glyph: '✓', glyphClass: 'text-[var(--lg-emerald)]', text: 'design tokens loaded' },
  { glyph: '✓', glyphClass: 'text-[var(--lg-emerald)]', text: 'session ready · v2.4.1' },
];

const STEP = 460; // ms between lines starting to type

export function AuthConsole() {
  return (
    <div className="rounded-xl border border-white/10 bg-[var(--lg-ink-raised)] font-mono text-[13px] shadow-2xl">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 text-[11px] text-[var(--lg-ink-muted)]">session — zsh</span>
      </div>
      <div className="space-y-1.5 px-4 py-4 leading-relaxed">
        {lines.map((line, i) => (
          <div key={i} className="flex items-start gap-2 text-[var(--lg-ink-text)]">
            <span className={`shrink-0 ${line.glyphClass}`}>{line.glyph}</span>
            <span
              className={s.typeLine}
              style={
                {
                  '--lg-w': `${line.text.length}ch`,
                  '--lg-steps': line.text.length,
                  '--lg-delay': `${300 + i * STEP}ms`,
                } as React.CSSProperties
              }
            >
              {line.text}
            </span>
          </div>
        ))}
        <div
          className={`${s.rise} flex items-center gap-2 pt-1 text-[var(--lg-ink-text)]`}
          style={{ '--lg-delay': `${300 + lines.length * STEP}ms` } as React.CSSProperties}
        >
          <span className="shrink-0 text-[var(--lg-copper)]">●</span>
          <span className="text-[var(--lg-ink-muted)]">awaiting credentials</span>
          <span className={s.cursor} />
        </div>
      </div>
    </div>
  );
}
