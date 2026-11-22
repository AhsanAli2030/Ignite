// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
/**
 * Every class a ready-made section can draw, as plain data: the blocks read them to render, and Studio reads them when a Plan
 * chooses a block, so a design family's rules (no thin lines, nothing centred, ...) can refuse it before anything is built.
 * No React here, and whole class names only, so Tailwind finds them.
 */
export type BlockHead = 'top' | 'side' | 'center' | 'none';
export type BlockSize = 'lede' | 'title' | 'display';
export type BlockLabels = 'none' | 'sentence-case' | 'pills' | 'uppercase-tracked';

/** The choices shared by every block. */
export type BlockLayout = {
  /** A band of its tone, or a rounded panel laid on the page. */
  frame?: 'band' | 'panel';
  /** Where the heading sits: over the content, beside it, or centred over it. */
  head?: BlockHead;
  size?: BlockSize;
  width?: 'narrow' | 'default' | 'wide';
  pad?: 'sm' | 'md' | 'lg';
  /** Whether this site separates things with thin lines at all. */
  lines?: boolean;
  labels?: BlockLabels;
};

export const HEADING_SIZE: Record<BlockSize, string> = { lede: 'text-[length:var(--type-lede)] leading-[1.45]', title: 'text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em]', display: 'text-[length:var(--type-display)] leading-[1.02] tracking-[-0.025em]' };

export const LABEL_STYLE: Record<BlockLabels, string> = {
  none: 'hidden',
  'sentence-case': 'text-sm text-muted-foreground',
  pills: 'inline-block rounded-[var(--radius-button-value)] border border-border px-3 py-1 text-sm text-muted-foreground',
  'uppercase-tracked': 'text-xs uppercase tracking-[0.14em] text-muted-foreground',
};

export const FRAME = {
  panel: 'rounded-[var(--radius-site-value)] p-6 md:p-10 lg:p-14',
  headTop: 'max-w-3xl',
  headCenter: 'mx-auto max-w-3xl text-center',
  headSide: 'md:sticky md:top-[calc(var(--header-height,0px)+2rem)] md:self-start',
  layoutSide: 'grid gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-x-12 lg:gap-x-20',
  contentTop: 'mt-8 md:mt-12',
  contentCenter: 'mt-8 md:mt-12',
  body: 'mt-4 text-[length:var(--type-lede)] leading-[1.45] text-muted-foreground',
  bodyMeasure: 'max-w-[46ch]',
  bodyCenter: 'mx-auto max-w-[46ch]',
  cta: 'mt-8 md:mt-10',
} as const;

const COLUMNS: Record<number, string> = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' };
export const columnsOf = (n?: number) => COLUMNS[n ?? 3] ?? COLUMNS[3];

/** The lines a row list draws, when the site has them. */
export const ROW_LINE = 'border-t border-border';

/** What each block draws, by variant: the part of its markup that decides how a site looks. */
export const BLOCK_CLASSES: Record<string, Record<string, string>> = {
  FeatureList: {
    columns: 'grid gap-x-8 gap-y-10',
    numbered: 'grid gap-x-8 gap-y-12 font-[family-name:var(--font-heading,var(--font-primary))] text-[color:var(--mark)] leading-none text-[clamp(3rem,6vw,5.5rem)]',
    rows: 'grid py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
    cards: 'grid gap-4 rounded-[var(--radius-site-value)] bg-card p-6 md:p-8',
    tiles: 'grid gap-1 md:grid-cols-6 md:col-span-4 md:col-span-2 md:col-span-3 rounded-[var(--radius-site-value)] bg-card p-5 md:p-8',
    big: 'space-y-12 md:space-y-20 text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] md:text-[length:var(--type-display)] md:leading-[1.02] md:tracking-[-0.025em]',
    line: 'border-l-2 border-border pl-6 md:pl-8',
    stack: 'grid gap-4 md:gap-6 sticky rounded-[var(--radius-site-value)] bg-card p-6 md:p-10',
  },
  StatsBand: {
    figures: 'grid gap-x-8 gap-y-10 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] text-[length:var(--type-display)] leading-[1.02] tracking-[-0.025em] tabular-nums',
    tiles: 'grid gap-1 rounded-[var(--radius-site-value)] bg-card p-5 md:p-8 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] tabular-nums',
    big: 'space-y-10 md:space-y-14 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-display)] leading-[1.02] tracking-[-0.025em] tabular-nums',
    facts: 'grid gap-x-8 gap-y-6',
  },
  FaqList: {
    accordion: 'border-t border-b border-border',
    pairs: 'grid gap-8 md:grid-cols-2 gap-x-6 gap-y-2',
    cards: 'grid gap-4 rounded-[var(--radius-site-value)] bg-card p-6 md:p-8',
  },
  CtaBand: {
    stack: 'max-w-3xl',
    split: 'grid items-end gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-16',
    big: 'text-[length:var(--type-display)] leading-[1.02] tracking-[-0.025em] max-w-[16ch]',
    line: 'flex flex-wrap items-baseline gap-x-6 gap-y-2',
    picture: 'grid items-center gap-8 md:grid-cols-2 md:gap-16 rounded-[var(--radius-site-value)]',
  },
  ContactBlock: {
    split: 'grid gap-10 md:grid-cols-2 md:gap-16 rounded-[var(--radius-site-value)] bg-card p-5 md:p-8',
    stack: 'max-w-2xl rounded-[var(--radius-site-value)] bg-card p-5 md:p-8',
  },
  MapBlock: {
    split: 'grid gap-8 md:grid-cols-2 md:gap-16 rounded-[var(--radius-site-value)]',
    full: 'space-y-8 rounded-[var(--radius-site-value)]',
  },
  Timeline: {
    line: 'border-l-2 border-border pl-6 md:pl-8 rounded-[var(--radius-site-value)] bg-[var(--mark)]',
    steps: 'grid gap-8 md:gap-6 rounded-[var(--radius-site-value)] bg-[var(--mark)]',
    rows: 'grid gap-2 py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
    sticky: 'md:grid-cols-2',
  },
  PriceTable: {
    table: 'w-full text-left tabular-nums',
    cards: 'grid gap-4 rounded-[var(--radius-site-value)] bg-card p-6 md:p-8 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] tabular-nums',
    rows: 'grid gap-x-8 gap-y-1 py-5 tabular-nums md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]',
  },
  CompareTable: { table: 'w-full text-left bg-card' },
  DataTable: { table: 'w-full text-left tabular-nums' },
  GalleryGrid: {
    lightbox: 'grid gap-2',
    cards: 'grid gap-x-6 gap-y-10 rounded-[var(--radius-site-value)]',
    mosaic: 'grid gap-2 md:grid-cols-6 md:col-span-4 md:col-span-2 md:col-span-3 rounded-[var(--radius-site-value)]',
    carousel: 'rounded-[var(--radius-site-value)]',
  },
  LogoWall: { row: 'flex flex-wrap items-baseline gap-x-10 gap-y-4 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-lede)] leading-[1.45] text-muted-foreground', marquee: 'font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] whitespace-nowrap' },
  TeamGrid: {
    cards: 'grid gap-x-6 gap-y-10 rounded-[var(--radius-site-value)]',
    list: 'grid gap-x-8 gap-y-6',
  },
  Testimonials: {
    big: 'space-y-12 md:space-y-16 font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em]',
    columns: 'grid gap-x-8 gap-y-10',
    cards: 'grid gap-4 rounded-[var(--radius-site-value)] bg-card p-6 md:p-8',
  },
  ChartBlock: { top: 'w-full', side: 'grid gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]' },
};

/** All a block draws with these choices, as one string a family's rules can be read against. */
export function blockClasses(el: string, variant: string, o: BlockLayout & { center?: boolean; extra?: string }): string {
  return [
    BLOCK_CLASSES[el]?.[variant] ?? '',
    HEADING_SIZE[o.size ?? 'title'],
    o.head === 'side' ? `${FRAME.layoutSide} ${FRAME.headSide}` : '',
    o.head === 'center' || o.center ? `${FRAME.headCenter} text-center` : '',
    o.frame === 'panel' ? FRAME.panel : '',
    o.lines ? ROW_LINE : '',
    o.labels ? LABEL_STYLE[o.labels] : '',
    o.extra ?? '',
  ].filter(Boolean).join(' ');
}
