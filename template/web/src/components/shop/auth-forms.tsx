'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/**
 * Sign in and register for the storefront.
 *
 * Both post to endpoints that set the same httpOnly cookie the back office
 * uses — there is no shop-specific session, no token in localStorage, and
 * nothing for a page script to read. Registration signs you straight in,
 * because a form that leaves you signed out is one you fill in twice.
 *
 * Neither is a gate. Browsing, the cart and checkout all work signed out; an
 * account exists to give a returning shopper their history.
 */
function AuthShell({
  title,
  subtitle,
  footer,
  error,
  busy,
  submitLabel,
  onSubmit,
  children,
}: {
  title: string;
  subtitle: React.ReactNode;
  footer: React.ReactNode;
  error: string | null;
  busy: boolean;
  submitLabel: string;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-sm py-12">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {children}
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full gap-2" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>
    </div>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input {...props} />
    </label>
  );
}

export function SignInForm({ onSignIn }: { onSignIn: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSignIn(email.trim(), password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="To see your orders."
      footer={
        <>
          No account?{' '}
          <Link href="/shop/register" className="text-foreground underline">
            Create one
          </Link>
        </>
      }
      error={error}
      busy={busy}
      submitLabel="Sign in"
      onSubmit={submit}
    >
      <Field
        label="Email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label="Password"
        type="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
    </AuthShell>
  );
}

export function RegisterForm({
  onRegister,
}: {
  onRegister: (name: string, email: string, password: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onRegister(name.trim(), email.trim(), password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create an account"
      subtitle="Orders you placed as a guest with this email will be waiting."
      footer={
        <>
          Already have one?{' '}
          <Link href="/shop/login" className="text-foreground underline">
            Sign in
          </Link>
        </>
      }
      error={error}
      busy={busy}
      submitLabel="Create account"
      onSubmit={submit}
    >
      <Field label="Name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label="Email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label="Password"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
    </AuthShell>
  );
}

export interface AccountOrder {
  id: string;
  reference: string;
  placedAt: string;
  totalCents: number;
  state?: string | null;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** The signed-in shopper's own orders. Scoping decides which rows reach
 *  here; this component never filters, because a client-side filter over a
 *  page of results is not a permission. */
export function AccountOrders({ orders, loading = false }: { orders: AccountOrder[]; loading?: boolean }) {
  if (loading) {
    return (
      <div className="space-y-2" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-muted-foreground">No orders yet.</p>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/shop">Start shopping</Link>
        </Button>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {orders.map((o) => (
        <li key={o.id} className="flex items-center justify-between gap-4 py-4">
          <div className="min-w-0">
            <p className="font-mono text-sm text-foreground">{o.reference}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(o.placedAt).toLocaleDateString()}
              {o.state && <span className="ml-2 uppercase tracking-wide">{o.state}</span>}
            </p>
          </div>
          <span className="tabular-nums text-sm font-medium text-foreground">{money(o.totalCents)}</span>
        </li>
      ))}
    </ul>
  );
}
