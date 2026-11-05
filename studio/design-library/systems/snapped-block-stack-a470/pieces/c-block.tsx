import type { ReactNode } from 'react';
import { cn, Stagger, StaggerItem } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';
import { BlockPill } from '@/components/snap-block';

const ITEM_WIDTHS = {
  full: 'w-full',
  '11/12': 'w-full md:w-11/12',
  '5/6': 'w-full md:w-5/6',
  '3/4': 'w-full md:w-3/4',
} as const;

/** The thick C: top arm, spine, foot arm. Repeated things hang inside it. */
export function CBlock({
  heading,
  headingAs: Heading = 'h2',
  foot,
  list = 'ol',
  full = false,
  tab = false,
  z = 1,
  id,
  children,
}: {
  heading: string;
  headingAs?: 'h1' | 'h2' | 'h3';
  foot?: ReactNode;
  list?: 'ol' | 'ul' | 'div';
  full?: boolean;
  tab?: boolean;
  z?: number;
  id?: string;
  children: ReactNode;
}) {
  const inset = 'ml-4 md:ml-8 flex flex-col gap-2 rounded-l-site bg-canvas py-2';

  return (
    <div
      id={id}
      style={{ zIndex: z }}
      className={cn(
        'relative w-full rounded-site bg-accent',
        !full && 'md:w-[92%]',
        tab &&
          'after:absolute after:left-8 after:top-full after:z-10 after:h-3 after:w-16 after:rounded-b-md after:bg-inherit',
      )}
    >
      <div
        data-tone="accent"
        className="relative z-10 flex items-start gap-3 rounded-t-site bg-canvas p-5 text-left text-ink after:absolute after:left-8 after:top-full after:h-3 after:w-16 after:rounded-b-md after:bg-inherit md:p-6 md:after:left-14"
      >
        <IdeaMark size={44} tone="ink" className="mt-1 hidden md:block" />
        <Heading className="max-w-[20ch] font-heading text-title font-semibold">{heading}</Heading>
      </div>

      {list === 'div' ? (
        <div className={inset}>{children}</div>
      ) : (
        <Stagger as={list} className={inset}>
          {children}
        </Stagger>
      )}

      <div data-tone="accent" className="min-h-6 rounded-b-site bg-canvas p-5 text-left text-ink">
        {foot}
      </div>
    </div>
  );
}

/** One thing inside the list block: an entry, a step. Vary `width` between neighbours. */
export function CBlockItem({
  title,
  text,
  pill,
  width = 'full',
  children,
}: {
  title: string;
  text?: string;
  pill?: string;
  width?: keyof typeof ITEM_WIDTHS;
  children?: ReactNode;
}) {
  return (
    <StaggerItem
      as="li"
      className={cn('rounded-site bg-surface p-5 text-left text-ink', ITEM_WIDTHS[width])}
    >
      {pill ? <BlockPill className="mb-3">{pill}</BlockPill> : null}
      <h3 className="font-heading text-xl font-semibold">{title}</h3>
      {text ? <p className="mt-1 max-w-[60ch] text-muted">{text}</p> : null}
      {children}
    </StaggerItem>
  );
}
