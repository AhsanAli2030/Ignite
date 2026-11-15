'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ProductViewer } from './ProductViewer';

/**
 * A product opened from a lineup or a comparison, to hold and turn: a modal dialog (Esc or the close button shuts it,
 * focus goes back where it was) with the full viewer inside.
 */
export function Inspector({ model, look, title, onClose }: { model: string | null; look?: string; title?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (model && !d.open) d.showModal();
    if (!model && d.open) d.close();
  }, [model]);
  return (
    <dialog
      ref={dialog} onClose={onClose} aria-label={title}
      className="m-auto w-[min(72rem,calc(100vw-2rem))] max-w-none rounded-site bg-canvas p-0 text-ink backdrop:bg-[color-mix(in_oklab,var(--ink)_55%,transparent)] backdrop:backdrop-blur-sm"
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
    >
      {model && (
        <div className="relative p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-4 pr-12">
            {title && <h2 className="font-heading text-title">{title}</h2>}
          </div>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="absolute right-4 top-4 grid size-10 place-items-center rounded-full border border-[color-mix(in_oklab,currentColor_22%,transparent)] transition-colors hover:bg-[color-mix(in_oklab,var(--ink)_8%,transparent)] focus-visible:outline-2 focus-visible:outline-accent sm:right-6 sm:top-6">
            <X className="size-4" aria-hidden="true" />
          </button>
          <ProductViewer model={model} look={look} force aspect="16/10" />
        </div>
      )}
    </dialog>
  );
}
