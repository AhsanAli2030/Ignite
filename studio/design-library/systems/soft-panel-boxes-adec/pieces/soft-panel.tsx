import type { ReactNode } from 'react';
import { IdeaMark } from '@/components/idea-mark';

type Kind = 'leaf' | 'star' | 'cloud' | 'speck' | 'bowl';

const TONES = {
  surface: 'bg-surface text-ink',
  accent: 'bg-accent text-accent-ink',
  canvas: 'bg-canvas text-ink border border-rule',
} as const;

export function SoftPanel({
  tone = 'surface',
  doodle = 'star',
  className = '',
  children,
}: {
  tone?: keyof typeof TONES;
  doodle?: Kind;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`relative rounded-site p-6 md:p-12 ${TONES[tone]} ${className}`}>
      <IdeaMark kind={doodle} className="pointer-events-none absolute -top-4 right-6 h-14 w-14 -rotate-6" />
      {children}
    </div>
  );
}

export function PillTag({ children }: { children: ReactNode }) {
  return <span className="inline-flex rounded-full bg-canvas px-3 py-1 text-sm text-ink">{children}</span>;
}
