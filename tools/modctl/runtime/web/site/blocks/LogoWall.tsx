// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { cn } from '../cn';
import { Marquee } from '../Marquee';
import { Reveal } from '../Reveal';
import { Frame, moves, type BlockBase } from './Frame';

export interface LogoWallProps extends BlockBase {
  variant?: 'row' | 'marquee';
  /** Names, set in the heading face: a site rarely has the rights to anyone else's logo. */
  items: string[];
}

/** Who works with this organisation: only ever real names the person gave. */
export function LogoWall(p: LogoWallProps) {
  const { variant = 'row', items, classes } = p;
  const body = variant === 'marquee' && moves(p, 'marquee')
    ? <Marquee speed={40} gap={56} pauseOnHover>{items.map((name, i) => <span key={i} className={cn('font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-title)] leading-[1.12] tracking-[-0.015em] whitespace-nowrap', classes?.item)}>{name}</span>)}</Marquee>
    : <ul className="flex flex-wrap items-baseline gap-x-10 gap-y-4">{items.map((name, i) => <li key={i} className={cn('font-[family-name:var(--font-heading,var(--font-primary))] text-[length:var(--type-lede)] leading-[1.45] text-muted-foreground', classes?.item)}>{name}</li>)}</ul>;
  return <Frame {...p}>{moves(p, 'reveal') && variant !== 'marquee' ? <Reveal>{body}</Reveal> : body}</Frame>;
}
