import { cn } from '@/kit';

type Props = {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
};

const WIDTH = { sm: 'w-40', md: 'w-72 max-w-full', lg: 'w-full max-w-3xl' } as const;

/** The approach: a ridge profile, the route climbing it past ember waypoints, and a small building with its window lit. */
export function IdeaMark({ size = 'md', label, className }: Props) {
  return (
    <svg
      viewBox="0 0 400 140"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('mx-auto block h-auto', WIDTH[size], className)}
      fill="none"
    >
      {/* far ridge */}
      <path
        d="M0 112 L48 84 L86 96 L140 52 L176 70 L214 34 L252 62 L300 48 L346 80 L400 70 L400 140 L0 140 Z"
        className="text-muted"
        fill="currentColor"
        fillOpacity="0.18"
      />
      {/* near ridge */}
      <path
        d="M0 128 L70 108 L130 118 L196 92 L262 110 L330 98 L400 116 L400 140 L0 140 Z"
        className="text-ink"
        fill="currentColor"
        fillOpacity="0.85"
      />
      {/* the route up and over */}
      <path
        d="M12 124 C60 112 92 100 140 58 S196 40 214 38 S272 70 300 54 S340 92 352 100"
        className="text-ink"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 5"
        strokeLinecap="round"
      />
      {/* waypoints */}
      <g className="text-mark" fill="currentColor">
        <circle cx="12" cy="124" r="3.5" />
        <circle cx="140" cy="58" r="3.5" />
        <circle cx="214" cy="38" r="4.5" />
        <circle cx="300" cy="54" r="3.5" />
      </g>
      {/* the building */}
      <g className="text-ink">
        <path d="M344 104 L358 92 L380 92 L380 112 L344 112 Z" fill="currentColor" />
        <path d="M340 106 L360 88 L382 88 L384 92 L360 92 L346 106 Z" fill="currentColor" />
        <rect x="373" y="82" width="4" height="8" fill="currentColor" />
      </g>
      <g className="text-mark" fill="currentColor">
        <circle cx="358" cy="103" r="9" fillOpacity="0.25" />
        <rect x="355" y="99" width="6" height="7" rx="0.5" />
      </g>
    </svg>
  );
}
