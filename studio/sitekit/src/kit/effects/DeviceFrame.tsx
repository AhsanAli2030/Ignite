import type { ReactNode } from 'react';
import { cn } from '../cn';

export interface DeviceFrameProps {
  kind?: 'browser' | 'phone';
  /** A plain address for the browser's bar. */
  address?: string;
  /** What is on the screen: a Photo or something drawn. */
  children: ReactNode;
  className?: string;
}

/** A picture of the thing itself: a screen in a browser window or a phone, drawn in the site's own colours. */
export function DeviceFrame({ kind = 'browser', address, children, className }: DeviceFrameProps) {
  if (kind === 'phone') {
    return (
      <div data-fit-allow="" className={cn('mx-auto w-full max-w-[20rem] rounded-[2.75rem] border border-rule bg-surface p-3', className)}>
        <div className="relative overflow-hidden rounded-[2.1rem] bg-canvas">
          <div className="absolute top-3 left-1/2 z-10 h-6 w-24 -translate-x-1/2 rounded-full bg-ink" />
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className={cn('overflow-hidden rounded-site border border-rule bg-surface', className)}>
      <div className="flex items-center gap-3 px-4 py-3">
        <span aria-hidden="true" className="flex gap-1.5"><i className="size-2.5 rounded-full bg-rule" /><i className="size-2.5 rounded-full bg-rule" /><i className="size-2.5 rounded-full bg-rule" /></span>
        {address && <span className="min-w-0 truncate rounded-button bg-canvas px-3 py-1 text-sm text-muted">{address}</span>}
      </div>
      <div className="bg-canvas">{children}</div>
    </div>
  );
}
