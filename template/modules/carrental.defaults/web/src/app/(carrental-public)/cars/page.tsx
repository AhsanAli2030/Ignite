'use client';

/**
 * [owned] /cars — the PUBLIC "available cars" page of the carrental module.
 *
 * Public by placement: it lives in its own route group, outside `(app)`, so
 * no AuthProvider/AuthGuard wraps it. Data comes from the module's custom
 * anonymous endpoints (api/src/carrental/custom/carrental-public.controller.ts):
 * AVAILABLE cars only, and only the columns `ui.public` publishes.
 *
 * Deliberately self-contained — it imports chassis UI only, never
 * `@/modules/carrental/*`. This route sits outside the paths the module's
 * manifest owns, so `module:remove` does not delete it; self-contained, a
 * leftover copy still compiles (and just shows the error state).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CarFront, Fuel, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const BASE = `${API_URL}/apis/v1/carrental/public`;

const CATEGORIES = ['ECONOMY', 'COMPACT', 'SEDAN', 'SUV', 'VAN', 'LUXURY'] as const;

/** Mirrors the module's `CarPublic` whitelist (carrental.def.ts `ui.public`). */
interface PublicCar {
  id: string;
  name: string;
  category: string;
  transmission: string;
  seats: number;
  year: number;
  photo?: string | null;
  dailyRateCents: number;
  description?: string | null;
}

function humanize(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

function perDay(cents: number): string {
  return (cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

export default function AvailableCarsPage() {
  const [category, setCategory] = useState<string | null>(null);
  const [cars, setCars] = useState<PublicCar[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    fetch(`${BASE}/cars${category ? `?category=${encodeURIComponent(category)}` : ''}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json() as Promise<PublicCar[]>;
      })
      .then((rows) => !cancelled && setCars(rows))
      .catch(() => {
        if (cancelled) return;
        setCars([]);
        setFailed(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [category]);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <CarFront className="size-5" aria-hidden />
            Car Rental
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Staff sign in</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Available cars</h1>
        <p className="mt-2 text-muted-foreground">
          Every car below is on the lot and ready to go. Call or visit the counter to book — prices are per day.
        </p>

        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          <Button size="sm" variant={category === null ? 'default' : 'outline'} onClick={() => setCategory(null)}>
            All
          </Button>
          {CATEGORIES.map((c) => (
            <Button key={c} size="sm" variant={category === c ? 'default' : 'outline'} onClick={() => setCategory(c)}>
              {humanize(c)}
            </Button>
          ))}
        </div>

        {loading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-80 rounded-xl" />
            ))}
          </div>
        ) : failed ? (
          <p className="mt-16 text-center text-sm text-muted-foreground">
            We couldn&apos;t load the fleet right now. Please try again in a moment.
          </p>
        ) : cars.length === 0 ? (
          <p className="mt-16 text-center text-sm text-muted-foreground">
            No {category ? humanize(category).toLowerCase() + ' ' : ''}cars are available right now — check back soon.
          </p>
        ) : (
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {cars.map((car) => (
              <li key={car.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                <div className="aspect-[16/10] bg-muted">
                  {car.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- bytes come from the API's public photo route
                    <img
                      src={`${BASE}/photos/${encodeURIComponent(car.photo)}`}
                      alt={car.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground">
                      <CarFront className="size-10" aria-hidden />
                    </div>
                  )}
                </div>
                <div className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate font-medium text-foreground">{car.name}</h2>
                      <p className="text-sm text-muted-foreground">{car.year}</p>
                    </div>
                    <Badge variant="secondary">{humanize(car.category)}</Badge>
                  </div>
                  <div className="flex gap-4 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-4" aria-hidden /> {car.seats} seats
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Fuel className="size-4" aria-hidden /> {humanize(car.transmission)}
                    </span>
                  </div>
                  {car.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{car.description}</p> : null}
                  <p className="text-lg font-semibold text-foreground">
                    {perDay(car.dailyRateCents)} <span className="text-sm font-normal text-muted-foreground">/ day</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
