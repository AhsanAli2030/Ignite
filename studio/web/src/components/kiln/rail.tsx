import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

/**
 * Kiln PaneRail: what a folded pane becomes, one 40px button that opens it again. `foot` is a seat for Cinder; `live` is the
 * ember dot while Studio writes in the pane out of sight; `inside` for a rail within a surface (square corners).
 */
export function PaneRail({ icon, label, foot, live, inside, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; foot?: boolean; live?: boolean; inside?: boolean }) {
  return (
    <button type="button" className={cn('k-rail', inside && 'k-rail--in', className)} aria-label={label} {...rest}>
      <span className="k-rail__icon" data-tip={label}>
        <Icon name={icon} />
        {live && <span className="k-live" aria-hidden="true" />}
      </span>
      {foot && <span className="k-rail__foot" />}
    </button>
  );
}
