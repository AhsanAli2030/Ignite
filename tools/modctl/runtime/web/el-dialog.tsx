'use client';

/** Kit element `dialog`: a modal, side sheet, bottom sheet or full-screen panel opened by the app's own trigger. */
import * as React from 'react';
import { XIcon } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { t } from './text';

const WIDTH: Record<string, string> = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };

export function ElDialog({
  title,
  description,
  trigger,
  children,
  footer,
  size = 'md',
  side = 'right',
  variant = 'modal',
  studio,
  parts,
  className,
}: ElBase & { title: string; description?: string; trigger: React.ReactNode; children?: React.ReactNode; footer?: React.ReactNode; size?: string; side?: 'left' | 'right' }) {
  // it closes when the visitor navigates away: open only on the page it was opened on
  const pathname = usePathname();
  const [openOn, setOpenOn] = React.useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (o: boolean) => setOpenOn(o ? pathname : null);
  const head = (Title: typeof DialogTitle, Desc: typeof DialogDescription) => (
    <div {...part('dialog', 'header', parts, 'flex items-start justify-between gap-4 border-b border-border px-6 py-4')}>
      <div className="min-w-0">
        <Title {...part('dialog', 'title', parts, 'ds-display text-lg font-semibold leading-tight text-foreground')}>{title}</Title>
        {description ? <Desc {...part('dialog', 'description', parts, 'mt-1 text-sm text-muted-foreground')}>{description}</Desc> : <Desc className="sr-only">{title}</Desc>}
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label={t('common.close')}
        {...part('dialog', 'close', parts, '-me-2 -mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring')}
      >
        <XIcon aria-hidden className="size-4" />
      </button>
    </div>
  );
  const body = (
    <>
      <div {...part('dialog', 'body', parts, 'min-h-0 flex-1 overflow-y-auto px-6 py-5')}>{children}</div>
      {footer ? <div {...part('dialog', 'footer', parts, 'flex items-center justify-end gap-3 border-t border-border bg-card px-6 py-4')}>{footer}</div> : null}
    </>
  );
  // the panel is drawn outside the page, so the trigger is the dialog's own element
  const triggerClass = { ...part('dialog', 'trigger', parts, cn('outline-none focus-visible:ring-2 focus-visible:ring-ring', className)), 'data-studio': studio };
  if (variant === 'sheet' || variant === 'bottom') {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger {...triggerClass}>{trigger}</SheetTrigger>
        <SheetContent
          side={variant === 'bottom' ? 'bottom' : side}
          {...part(
            'dialog',
            'content',
            parts,
            cn('flex flex-col gap-0 bg-background p-0 [&>button.absolute]:hidden', variant === 'bottom' ? 'max-h-[90svh] rounded-t-3xl' : 'w-full sm:max-w-md'),
          )}
        >
          {variant === 'bottom' ? <span aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-border" /> : null}
          {head(SheetTitle as unknown as typeof DialogTitle, SheetDescription as unknown as typeof DialogDescription)}
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger {...triggerClass}>{trigger}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        {...part(
          'dialog',
          'content',
          parts,
          cn(
            'flex max-h-[90svh] flex-col gap-0 overflow-hidden bg-background p-0',
            variant === 'fullscreen' ? 'h-svh max-h-svh w-screen max-w-none rounded-none sm:max-w-none' : WIDTH[size] ?? WIDTH.md,
          ),
        )}
      >
        {head(DialogTitle, DialogDescription)}
        {body}
      </DialogContent>
    </Dialog>
  );
}
