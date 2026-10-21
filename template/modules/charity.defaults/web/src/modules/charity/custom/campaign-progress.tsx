'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { apiClient } from '@/lib/services/api-client';
import { formatCents } from '../money';

/**
 * [owned] Bespoke component for the "charity" module, mounted by the
 * `custom` block on the Overview view. Scaffolded once — never regenerated.
 *
 * Totals come from the hand-written `GET /charity/campaign-progress`
 * (api/src/charity/custom/): they are summed live from RECEIVED donations,
 * which no generated endpoint can express.
 */
interface CampaignProgressRow {
  id: string;
  title: string;
  state: 'DRAFT' | 'ACTIVE' | 'CLOSED' | 'CANCELLED';
  goalCents: number;
  raisedCents: number;
  giftCount: number;
  endsOn: string;
}

function percent(raised: number, goal: number): number {
  return goal > 0 ? Math.round((raised / goal) * 100) : 0;
}

export function CampaignProgress() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['charity', 'campaign-progress'],
    queryFn: () => apiClient.get<CampaignProgressRow[]>('/charity/campaign-progress'),
    staleTime: 30_000,
  });

  if (isLoading) return <p className="p-4 text-sm text-muted-foreground">Loading campaign totals…</p>;
  if (isError) return <p className="p-4 text-sm text-destructive">Could not load campaign totals.</p>;
  if (!data || data.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No active or closed campaigns yet.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {/* The def's nav can only point inside /charity/*, so the public page
          (web/src/app/(public)/campaigns) is linked from here instead. */}
      <a href="/campaigns" target="_blank" rel="noreferrer" className="self-end text-sm text-primary hover:underline">
        Open the public campaigns page →
      </a>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {data.map((c) => {
          const pct = percent(c.raisedCents, c.goalCents);
          return (
            <li key={c.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">{c.title}</span>
                  <Badge variant={c.state === 'ACTIVE' ? 'default' : 'secondary'}>{c.state.toLowerCase()}</Badge>
                </div>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {formatCents(c.raisedCents)} of {formatCents(c.goalCents)} · {pct}%
                </span>
              </div>
              <Progress value={Math.min(pct, 100)} />
              <span className="text-xs text-muted-foreground">
                {c.giftCount} gift{c.giftCount === 1 ? '' : 's'} · ends {c.endsOn.slice(0, 10)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
