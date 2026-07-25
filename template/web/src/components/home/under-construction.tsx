import { HardHat } from 'lucide-react';

/** Placeholder page for not-yet-built sections of the real app. */
export function UnderConstruction({ title }: { title: string }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-warning-soft text-warning">
        <HardHat className="h-8 w-8" strokeWidth={1.5} />
      </span>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">This section is under construction — check back soon.</p>
      </div>
    </div>
  );
}
