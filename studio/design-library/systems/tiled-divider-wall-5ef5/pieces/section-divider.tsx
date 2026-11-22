import type { ReactNode } from 'react';
import { Section, cn } from '@/kit';

/**
 * The card that opens a section: a tile with a filing tab sticking up from its
 * top edge and the section heading. Pass the grid spans through className and
 * give the wall `mt-5` so the tab has room. Children sit at the bottom-left.
 */
export function SectionDivider({
  tab,
  heading,
  as: Heading = 'h2',
  size = 'title',
  tone = 'surface',
  className,
  children,
}: {
  tab: string;
  heading: string;
  as?: 'h1' | 'h2';
  size?: 'title' | 'display';
  tone?: 'surface' | 'ink' | 'accent';
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Section
      as="div"
      tone={tone}
      pad="none"
      className={cn('relative col-span-2 flex flex-col justify-between gap-6 rounded-site p-5 text-left md:p-8', className)}
    >
      <span className="absolute bottom-full left-6 flex h-5 items-center rounded-t-site bg-inherit px-3 text-xs font-medium uppercase tracking-[0.2em]">
        {tab}
      </span>
      <Heading
        className={cn(
          'break-words text-left font-heading font-bold leading-none tracking-tight',
          size === 'display' ? 'text-display' : 'text-title',
        )}
      >
        {heading}
      </Heading>
      {children ? <div className="max-w-[38ch]">{children}</div> : null}
    </Section>
  );
}
