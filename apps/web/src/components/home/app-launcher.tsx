/**
 * App Launcher — the "</>" brand icon opens a small dialog to choose between the
 * standalone Template app (embedded in an iframe) and the project Specs.
 */

'use client';

import * as React from 'react';
import { ArrowLeft, FileText, LayoutTemplate, type LucideIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

// The standalone template runs on :3100 (bun run dev:template). Land on the
// public design showcase, not the app root (which redirects to login).
const TEMPLATE_URL = process.env.NEXT_PUBLIC_TEMPLATE_URL || 'http://localhost:3100/template/dashboard';
// Specs source — not wired to a viewer yet (see note in the panel).
const SPECS_URL = process.env.NEXT_PUBLIC_SPECS_URL || '';

type View = 'menu' | 'template' | 'specs';

export function AppLauncher() {
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState<View>('menu');

  // Always return to the chooser when the dialog closes.
  React.useEffect(() => {
    if (!open) setView('menu');
  }, [open]);

  const isEmbed = view === 'template' || view === 'specs';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Open launcher"
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {'</>'}
        </button>
      </DialogTrigger>

      {view === 'menu' ? (
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>CodeCraft</DialogTitle>
            <DialogDescription>What would you like to open?</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <LauncherTile icon={LayoutTemplate} title="Template" desc="Design showcase" onClick={() => setView('template')} />
            <LauncherTile icon={FileText} title="Specs" desc="Project specs" onClick={() => setView('specs')} />
          </div>
        </DialogContent>
      ) : (
        <DialogContent
          showCloseButton
          className="flex h-screen w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 top-0 left-0 translate-x-0 translate-y-0 sm:max-w-none"
        >
          <DialogHeader className="flex-row items-center gap-2 space-y-0 border-b border-border px-3 py-2">
            <button
              type="button"
              onClick={() => setView('menu')}
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <DialogTitle className="text-sm">{view === 'template' ? 'Template' : 'Specs'}</DialogTitle>
            <DialogDescription className="sr-only">Embedded {view} view</DialogDescription>
          </DialogHeader>

          {view === 'template' || SPECS_URL ? (
            <iframe
              src={view === 'template' ? TEMPLATE_URL : SPECS_URL}
              title={view}
              className="h-full w-full flex-1 border-0 bg-background"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <FileText className="h-8 w-8 text-faint" />
              <p className="text-sm font-medium">Specs viewer isn’t wired up yet</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Set <code className="font-mono">NEXT_PUBLIC_SPECS_URL</code> to embed a specs source here.
              </p>
            </div>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function LauncherTile({
  icon: Icon,
  title,
  desc,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group flex flex-col items-start gap-2 rounded-lg border border-border p-4 text-left outline-none transition-colors',
        'hover:border-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-primary',
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
        <Icon className="h-4.5 w-4.5" />
      </span>
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-muted-foreground">{desc}</span>
    </button>
  );
}
