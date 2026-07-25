/**
 * Page Placeholder
 * Skeleton stand-in for theme pages that are not yet designed.
 * Gives every route a consistent header + placeholder body so the full
 * menu is navigable before the real screens are built.
 */

import { LayoutTemplate } from 'lucide-react';

interface PagePlaceholderProps {
  /** Page title shown in the header and the placeholder card */
  title: string;
  /** One-line description of what this page will contain */
  description: string;
}

export function PagePlaceholder({ title, description }: PagePlaceholderProps) {
  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>

      <div className="flex min-h-[50vh] items-center justify-center rounded-xl border-2 border-dashed">
        <div className="flex max-w-sm flex-col items-center gap-3 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted">
            <LayoutTemplate className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">{title} is a placeholder</p>
          <p className="text-sm text-muted-foreground">
            This screen is part of the theme skeleton. Its full design lands in the theme build-out.
          </p>
        </div>
      </div>
    </div>
  );
}
