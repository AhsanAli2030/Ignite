export function IdeaMark({ kind = 'star', className = '' }: { kind?: 'leaf' | 'star' | 'cloud' | 'speck' | 'bowl'; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`stroke-ink fill-none stroke-2 ${className}`} strokeLinecap="round" strokeLinejoin="round">
      {kind === 'leaf' && (
        <g>
          <path d="M32 6c-12 10-12 30 0 38c12-8 12-28 0-38z" />
          <path d="M32 6v38M25 14c-3 8-3 20 2 27M39 14c3 8 3 20-2 27" />
          <path d="M28 44h8l-1 14h-6z" />
        </g>
      )}
      {kind === 'star' && (
        <g>
          <path d="M14 30c-2-10 6-16 12-14c3-8 15-8 18 0c8-1 12 8 6 14z" />
          <path d="M16 32l5 22h22l5-22z" />
          <path d="M26 36l1 14M33 36v14M40 36l-1 14" />
          <circle cx="32" cy="9" r="2" />
        </g>
      )}
      {kind === 'cloud' && (
        <g>
          <path d="M8 40c-2-8 6-12 12-10c4-6 14-6 18 0c8-2 18 2 16 10c2 8-8 12-16 10c-6 4-16 4-20 0c-8 0-12-4-10-10z" />
          <path d="M22 38c3 2 6 2 9 0M38 36c2 1 4 1 6 0" />
          <path d="M44 10c-3 5-5 7-5 10a5 5 0 0010 0c0-3-2-5-5-10z" />
        </g>
      )}
      {kind === 'speck' && (
        <g>
          <path d="M14 34c0-10 10-18 20-16c8 2 14 10 12 18c-2 8-12 12-22 10c-6-2-10-6-10-12z" />
          <circle cx="26" cy="30" r="1.5" />
          <circle cx="38" cy="28" r="1.5" />
          <circle cx="32" cy="40" r="1.5" />
          <path d="M8 54l2 2M52 52l3 1M50 12l2-3" />
        </g>
      )}
      {kind === 'bowl' && (
        <g>
          <path d="M10 26h38v8c0 10-8 16-19 16S10 44 10 34z" />
          <path d="M48 29h4c5 0 5 10 0 10h-5" />
          <path d="M6 56h46" />
          <path d="M22 18c-3-3 3-5 0-9M33 18c-3-3 3-5 0-9" />
        </g>
      )}
    </svg>
  );
}
