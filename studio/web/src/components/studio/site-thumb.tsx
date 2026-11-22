/**
 * A drawn miniature of a website in its own accent: a navigation bar, a big opening line over a picture, a call to action
 * and a row of sections. The website's counterpart of AppThumb: a stand-in that never pretends to be a screenshot.
 * `layout` varies the opening (split: words beside a picture; full: words over a picture; type: words alone).
 */
export function SiteThumb({ accent, layout = 'split' }: { accent: string; layout?: 'split' | 'full' | 'type' }) {
  const bg = 'var(--card-raised)';
  const line = 'var(--border)';
  const ink = 'var(--muted-foreground)';
  const soft = 'var(--muted)';
  const w = 240;
  const h = 150;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full" aria-hidden>
      <rect width={w} height={h} fill={bg} />
      {/* the navigation: a wordmark, three links, the call to action */}
      <rect x={10} y={10} width={34} height={5} rx={2.5} fill={ink} opacity={0.75} />
      {[0, 1, 2].map((i) => <rect key={i} x={120 + i * 24} y={11} width={16} height={3} rx={1.5} fill={ink} opacity={0.4} />)}
      <rect x={196} y={8} width={34} height={9} rx={4.5} fill={accent} opacity={0.85} />
      <rect x={0} y={24} width={w} height={0.8} fill={line} />
      {layout === 'full' ? (
        <>
          <rect x={0} y={25} width={w} height={78} fill={accent} opacity={0.16} />
          <rect x={18} y={48} width={120} height={9} rx={2} fill={ink} opacity={0.8} />
          <rect x={18} y={62} width={90} height={9} rx={2} fill={ink} opacity={0.8} />
          <rect x={18} y={80} width={36} height={10} rx={5} fill={accent} />
        </>
      ) : layout === 'type' ? (
        <>
          <rect x={18} y={40} width={170} height={13} rx={2} fill={ink} opacity={0.85} />
          <rect x={18} y={58} width={140} height={13} rx={2} fill={ink} opacity={0.85} />
          <rect x={18} y={80} width={70} height={3} rx={1.5} fill={ink} opacity={0.4} />
          <rect x={18} y={88} width={36} height={10} rx={5} fill={accent} />
        </>
      ) : (
        <>
          <rect x={18} y={42} width={88} height={9} rx={2} fill={ink} opacity={0.8} />
          <rect x={18} y={56} width={70} height={9} rx={2} fill={ink} opacity={0.8} />
          <rect x={18} y={72} width={60} height={3} rx={1.5} fill={ink} opacity={0.4} />
          <rect x={18} y={84} width={36} height={10} rx={5} fill={accent} />
          <rect x={128} y={34} width={96} height={64} rx={4} fill={accent} opacity={0.22} />
          <circle cx={176} cy={66} r={14} fill={accent} opacity={0.35} />
        </>
      )}
      {/* the sections below */}
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={18 + i * 70} y={114} width={60} height={26} rx={3} fill={soft} />
          <rect x={24 + i * 70} y={120} width={30} height={3} rx={1.5} fill={i === 1 ? accent : ink} opacity={i === 1 ? 0.8 : 0.4} />
        </g>
      ))}
    </svg>
  );
}
