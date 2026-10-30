/**
 * A drawn miniature of an app's layout in its own accent: a stand-in for a screenshot that never
 * pretends to be one. `page` varies the body (dashboard, list, record, board, calendar, form).
 */
import { cn } from '@/lib/utils';

export function AppThumb({ accent, page = 'dashboard', dark, phone = false, className }: { accent: string; page?: string; dark?: boolean; phone?: boolean; className?: string }) {
  // `dark` forces a mode (a crawl screenshot of the app's dark theme); left out, the sketch follows
  // STUDIO's own light/dark tokens so it sits quietly on the page.
  const auto = dark === undefined;
  const bg = auto ? 'var(--card-raised)' : dark ? '#16151a' : '#ffffff';
  const line = auto ? 'var(--border)' : dark ? 'rgba(255,255,255,0.10)' : 'rgba(20,20,20,0.08)';
  const ink = auto ? 'var(--muted-foreground)' : dark ? 'rgba(255,255,255,0.55)' : 'rgba(20,20,20,0.55)';
  const soft = auto ? 'var(--muted)' : dark ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,20,0.04)';
  const w = phone ? 90 : 240;
  const h = phone ? 180 : 150;
  const side = phone ? 0 : 44;
  const x0 = side + 10;
  const cw = w - x0 - 10;
  const body = () => {
    switch (page) {
      case 'list':
      case 'route':
      case 'prep':
        return Array.from({ length: phone ? 8 : 6 }, (_, i) => (
          <g key={i}>
            <rect x={x0} y={46 + i * 15} width={cw} height={0.8} fill={line} />
            <rect x={x0} y={50 + i * 15} width={cw * 0.32} height={4} rx={2} fill={ink} opacity={0.5} />
            <rect x={x0 + cw * 0.62} y={50 + i * 15} width={cw * 0.16} height={4} rx={2} fill={i % 3 === 0 ? accent : ink} opacity={i % 3 === 0 ? 0.8 : 0.3} />
          </g>
        ));
      case 'board':
        return [0, 1, 2].slice(0, phone ? 1 : 3).map((c) => (
          <g key={c}>
            <rect x={x0 + c * (cw / 3)} y={44} width={cw / 3 - 6} height={h - 54} rx={4} fill={soft} />
            {Array.from({ length: 3 - (c % 2) }, (_, i) => (
              <rect key={i} x={x0 + c * (cw / 3) + 4} y={50 + i * 24} width={cw / 3 - 14} height={18} rx={3} fill={bg} stroke={line} />
            ))}
            <rect x={x0 + c * (cw / 3) + 8} y={55} width={10} height={3} rx={1.5} fill={accent} opacity={0.8} />
          </g>
        ));
      case 'calendar':
        return Array.from({ length: 4 }, (_, r) => Array.from({ length: phone ? 4 : 7 }, (_, c) => {
          const cwid = cw / (phone ? 4 : 7);
          return <rect key={`${r}-${c}`} x={x0 + c * cwid} y={44 + r * 22} width={cwid - 3} height={19} rx={2} fill={(r * 7 + c) % 5 === 1 ? accent : soft} opacity={(r * 7 + c) % 5 === 1 ? 0.35 : 1} />;
        }));
      case 'form':
        return Array.from({ length: 4 }, (_, i) => (
          <g key={i}>
            <rect x={x0} y={46 + i * 22} width={30} height={3} rx={1.5} fill={ink} opacity={0.4} />
            <rect x={x0} y={52 + i * 22} width={cw * 0.7} height={10} rx={3} fill={bg} stroke={line} />
          </g>
        )).concat(<rect key="btn" x={x0} y={46 + 4 * 22} width={34} height={11} rx={3} fill={accent} />);
      case 'record':
        return (
          <g>
            <rect x={x0} y={46} width={cw * 0.55} height={h - 56} rx={4} fill={soft} />
            <rect x={x0 + cw * 0.58} y={46} width={cw * 0.42} height={(h - 56) / 2 - 3} rx={4} fill={soft} />
            <rect x={x0 + cw * 0.58} y={46 + (h - 56) / 2 + 3} width={cw * 0.42} height={(h - 56) / 2 - 3} rx={4} fill={soft} />
            <rect x={x0 + 6} y={52} width={28} height={8} rx={4} fill={accent} opacity={0.75} />
          </g>
        );
      default:
        return (
          <g>
            {[0, 1, 2].slice(0, phone ? 2 : 3).map((i) => {
              const kw = (cw - (phone ? 1 : 2) * 6) / (phone ? 2 : 3);
              return (
                <g key={i}>
                  <rect x={x0 + i * (kw + 6)} y={44} width={kw} height={26} rx={4} fill={soft} />
                  <rect x={x0 + i * (kw + 6) + 5} y={50} width={kw * 0.4} height={3} rx={1.5} fill={ink} opacity={0.4} />
                  <rect x={x0 + i * (kw + 6) + 5} y={58} width={kw * 0.55} height={6} rx={2} fill={i === 0 ? accent : ink} opacity={i === 0 ? 0.85 : 0.5} />
                </g>
              );
            })}
            <path d={`M ${x0} ${h - 18} ${Array.from({ length: 8 }, (_, i) => `L ${x0 + (i + 1) * (cw / 8)} ${h - 22 - ((i * 37) % 26)}`).join(' ')}`} fill="none" stroke={accent} strokeWidth={1.4} opacity={0.85} />
            <rect x={x0} y={h - 12} width={cw} height={0.8} fill={line} />
          </g>
        );
    }
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn('block h-auto w-full', className)} role="img" aria-label={`A sketch of the ${page} screen`}>
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} rx={phone ? 10 : 6} fill={bg} stroke={line} />
      {!phone && <rect x={0.5} y={0.5} width={side} height={h - 1} rx={6} fill={dark ? '#0f0e12' : '#1c1b1f'} />}
      {!phone && Array.from({ length: 5 }, (_, i) => <rect key={i} x={10} y={22 + i * 12} width={i === 1 ? 24 : 18} height={3} rx={1.5} fill={i === 1 ? accent : 'rgba(255,255,255,0.28)'} />)}
      {!phone && <rect x={10} y={10} width={10} height={6} rx={2} fill={accent} />}
      <rect x={x0} y={phone ? 14 : 12} width={phone ? 38 : 60} height={6} rx={3} fill={ink} opacity={0.75} />
      <rect x={x0} y={phone ? 25 : 24} width={phone ? 52 : 90} height={3} rx={1.5} fill={ink} opacity={0.3} />
      {body()}
    </svg>
  );
}
