'use client';

/**
 * [owned] The charity's PUBLIC campaigns page — `/campaigns`.
 *
 * It lives in the `(public)` route group, outside the gated `(app)` frame, so
 * no AuthProvider/AuthGuard wraps it: a visitor never signs in. It fetches
 * with plain `fetch` (no credentials) rather than `apiClient`, which would
 * bounce an anonymous visitor to /login on a 401.
 *
 * Self-contained on purpose — it imports nothing from `@/modules/charity`.
 * The module's file globs do not cover this path, so `module:remove` leaves
 * it behind; being self-contained, it then degrades to an error message
 * instead of breaking the web build. Delete it by hand after a remove.
 *
 * Data: `GET /apis/v1/charity/public/campaigns` (api/src/charity/custom/) —
 * ACTIVE campaigns that have not passed their end date, with the total of
 * their RECEIVED donations. No donor data is ever exposed.
 */
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface PublicCampaign {
  id: string;
  title: string;
  summary: string | null;
  goalCents: number;
  raisedCents: number;
  giftCount: number;
  startsOn: string;
  endsOn: string;
}

async function fetchCampaigns(): Promise<PublicCampaign[]> {
  const res = await fetch(`${API_URL}/apis/v1/charity/public/campaigns`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<PublicCampaign[]>;
}

const money = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Whole days left until the end date (a `@db.Date`, i.e. UTC midnight). */
function daysLeft(endsOn: string): number {
  const end = Date.parse(endsOn.slice(0, 10));
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.round((end - today) / 86_400_000));
}

export default function PublicCampaignsPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['charity', 'public', 'campaigns'],
    queryFn: fetchCampaigns,
    refetchInterval: 60_000,
  });

  const totalRaised = (data ?? []).reduce((sum, c) => sum + c.raisedCents, 0);

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Our campaigns</h1>
          <p className="text-muted-foreground">
            Every campaign we are fundraising for right now, and how much has been raised so far.
            {data && data.length > 0 ? ` Together you have given ${money(totalRaised)}.` : ''}
          </p>
        </header>

        {isLoading && <p className="text-sm text-muted-foreground">Loading campaigns…</p>}
        {isError && <p className="text-sm text-destructive">Campaigns could not be loaded. Please try again later.</p>}
        {data && data.length === 0 && (
          <p className="text-sm text-muted-foreground">There are no active campaigns at the moment.</p>
        )}

        <div className="grid gap-6 sm:grid-cols-2">
          {(data ?? []).map((c) => {
            const pct = c.goalCents > 0 ? Math.round((c.raisedCents / c.goalCents) * 100) : 0;
            const left = daysLeft(c.endsOn);
            return (
              <Card key={c.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{c.title}</CardTitle>
                    {pct >= 100 && <Badge>Goal reached</Badge>}
                  </div>
                  {c.summary && <CardDescription>{c.summary}</CardDescription>}
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-semibold tabular-nums text-foreground">{money(c.raisedCents)}</span>
                    <span className="text-sm text-muted-foreground">raised of {money(c.goalCents)}</span>
                  </div>
                  <Progress value={Math.min(pct, 100)} aria-label={`${pct}% of goal`} />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {pct}% · {c.giftCount} gift{c.giftCount === 1 ? '' : 's'}
                    </span>
                    <span>{left === 0 ? 'Ends today' : `${left} day${left === 1 ? '' : 's'} left`}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </main>
  );
}
