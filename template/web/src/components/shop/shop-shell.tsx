'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCartStore } from './cart.store';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface ShopSession {
  name: string;
  email: string;
}

/**
 * The signed-in shopper, or null.
 *
 * `/auth/me` 401s for a guest, and that is the NORMAL case here, not an error
 * — most storefront visitors have no account. It is swallowed deliberately so
 * an anonymous page view produces no console noise.
 */
export function useShopSession(): { session: ShopSession | null; loading: boolean } {
  const [session, setSession] = useState<ShopSession | null>(null);
  const [loading, setLoading] = useState(true);

  // Re-checked on navigation. Signing in or registering sets the cookie and
  // then routes — without this the header would still say "Sign in" until a
  // hard reload, because a client effect does not re-run on router.refresh().
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`${API_URL}/apis/v1/auth/me`, { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.user) return;
        setSession({ name: data.user.fullName ?? data.user.email, email: data.user.email });
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return { session, loading };
}

/**
 * The public frame. Deliberately not the AppShell: no sidebar, no module nav,
 * no account menu — a shopper is not a staff member and the chrome should not
 * pretend otherwise.
 *
 * This sits OUTSIDE AuthProvider/AuthGuard by virtue of living in its own
 * route group, so nothing here may assume a session exists.
 */
export function ShopShell({ brand, children }: { brand: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/shop" className="text-lg font-semibold tracking-tight text-foreground">
            {brand}
          </Link>
          <div className="flex items-center gap-1">
            <AccountLink />
            <CartButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>

      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-muted-foreground">
          {brand}
        </div>
      </footer>
    </div>
  );
}

/** Sign in, or the shopper's own name. Never a gate — the shop works signed out. */
function AccountLink() {
  const { session } = useShopSession();
  return (
    <Link
      href={session ? '/shop/account' : '/shop/login'}
      className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted"
    >
      <User className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">{session ? session.name : 'Sign in'}</span>
    </Link>
  );
}

/**
 * The cart count comes from localStorage, which the server cannot know — so it
 * renders as empty until mounted. Without that guard React hydration mismatches
 * on every page load that has anything in the cart.
 */
function CartButton() {
  const [mounted, setMounted] = useState(false);
  const count = useCartStore((s) => s.lines.reduce((n, l) => n + l.qty, 0));
  useEffect(() => setMounted(true), []);

  return (
    <Link
      href="/shop/cart"
      className="relative flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted"
      aria-label={mounted && count > 0 ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart'}
    >
      <ShoppingBag className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">Cart</span>
      {mounted && count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium tabular-nums text-primary-foreground">
          {count}
        </span>
      )}
    </Link>
  );
}
