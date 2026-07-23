/**
 * Login Page — "CodeCraft UI" workshop-at-night design.
 * Split layout: a live auth-console brand panel + a credential form with
 * one-click demo access as Admin or User (no backend required on this branch).
 */

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Space_Grotesk } from 'next/font/google';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuthStore, type User as AuthUser } from '@/lib/stores/auth.store';
import { authService } from '@/lib/services/auth.service';
import { AuthConsole } from './console';
import s from './login-theme.module.css';

const display = Space_Grotesk({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-lg-display' });

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});
type LoginFormValues = z.infer<typeof loginSchema>;

type DemoRole = 'admin' | 'user';

const demoUsers: Record<DemoRole, AuthUser> = {
  admin: {
    id: 'demo-admin',
    email: 'admin@codecraft.dev',
    firstName: 'Alex',
    lastName: 'Morgan',
    fullName: 'Alex Morgan',
    roles: ['ADMIN', 'USER'],
  },
  user: {
    id: 'demo-user',
    email: 'sam@codecraft.dev',
    firstName: 'Sam',
    lastName: 'Rivera',
    fullName: 'Sam Rivera',
    roles: ['USER'],
  },
};

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading, isTokenExpired, logout } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState<DemoRole | null>(null);
  const sessionExpired = isAuthenticated && isTokenExpired();

  useEffect(() => {
    if (isLoading) return;
    if (sessionExpired) {
      logout();
      return;
    }
    if (isAuthenticated) router.replace('/template/dashboard');
  }, [isAuthenticated, isLoading, logout, router, sessionExpired]);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const quickLogin = (role: DemoRole) => {
    setError(null);
    setPending(role);
    const user = demoUsers[role];
    // Brief delay so the sign-in state is felt, then seed the session directly.
    window.setTimeout(() => {
      login(user, `demo-token-${role}`, Date.now() + 24 * 60 * 60 * 1000);
      router.replace('/template/dashboard');
    }, 550);
  };

  const onSubmit = async (data: LoginFormValues) => {
    setError(null);
    try {
      const response = await authService.login(data);
      login(response.user, response.accessToken, response.expiresAt);
      router.replace('/template/dashboard');
    } catch (err: unknown) {
      const message = (err as { message?: string })?.message || 'Invalid email or password';
      setError(message);
    }
  };

  if (isLoading || (isAuthenticated && !sessionExpired)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className={`${s.root} ${display.variable} grid min-h-screen grid-cols-1 font-sans lg:grid-cols-[1.05fr_1fr]`}>
      {/* ---------- brand / console panel ---------- */}
      <div className="relative hidden overflow-hidden bg-[var(--lg-ink)] p-10 xl:p-14 lg:flex lg:flex-col">
        <div
          className={`pointer-events-none absolute inset-0 ${s.gridPan}`}
          style={{
            backgroundImage:
              'linear-gradient(var(--lg-ink-grid) 1px, transparent 1px), linear-gradient(90deg, var(--lg-ink-grid) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div
          className={`pointer-events-none absolute -right-24 -top-24 h-[460px] w-[460px] rounded-full blur-[110px] ${s.glow}`}
          style={{
            background: 'radial-gradient(circle, color-mix(in oklab, var(--primary) 45%, transparent), transparent 65%)',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--lg-copper)] font-mono text-base font-bold text-white shadow-[0_4px_16px_-4px_var(--lg-copper)]">
            {'</>'}
          </div>
          <div className="leading-tight">
            <p className="font-[family-name:var(--font-lg-display)] text-lg font-bold text-[var(--lg-ink-text)]">
              CodeCraft
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[var(--lg-ink-muted)]">UI · v2.4</p>
          </div>
        </div>

        <div className="relative z-10 mt-auto max-w-md">
          <h2
            className={`${s.rise} font-[family-name:var(--font-lg-display)] text-3xl font-bold leading-tight text-[var(--lg-ink-text)] xl:text-4xl`}
            style={{ '--lg-delay': '80ms' } as React.CSSProperties}
          >
            Ship the interface,
            <br />
            not the boilerplate.
          </h2>
          <p
            className={`${s.rise} mt-4 text-sm leading-relaxed text-[var(--lg-ink-muted)]`}
            style={{ '--lg-delay': '160ms' } as React.CSSProperties}
          >
            A production-grade admin kit — dashboards, forms, tables, and pages, all wired and themeable out of the box.
          </p>

          <div className={`${s.rise} mt-8`} style={{ '--lg-delay': '240ms' } as React.CSSProperties}>
            <AuthConsole />
          </div>
        </div>

        <p
          className={`${s.rise} relative z-10 mt-10 font-mono text-[11px] text-[var(--lg-ink-muted)]`}
          style={{ '--lg-delay': '900ms' } as React.CSSProperties}
        >
          © 2026 CodeCraft UI · a starter kit
        </p>
      </div>

      {/* ---------- form panel ---------- */}
      <div className="flex items-center justify-center bg-[var(--lg-bg)] px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          {/* mobile wordmark */}
          <div
            className={`${s.rise} mb-8 flex items-center gap-2.5 lg:hidden`}
            style={{ '--lg-delay': '0ms' } as React.CSSProperties}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--lg-copper)] font-mono text-sm font-bold text-white">
              {'</>'}
            </div>
            <span className="font-[family-name:var(--font-lg-display)] text-lg font-bold text-[var(--lg-text)]">
              CodeCraft
            </span>
          </div>

          <div className={s.rise} style={{ '--lg-delay': '60ms' } as React.CSSProperties}>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--lg-faint)]">Welcome back</p>
            <h1 className="mt-2 font-[family-name:var(--font-lg-display)] text-2xl font-bold tracking-tight text-[var(--lg-text)] sm:text-3xl">
              Sign in to your workspace
            </h1>
          </div>

          {/* quick access — the functional demo path */}
          <div
            className={`${s.rise} mt-7 space-y-2.5`}
            style={{ '--lg-delay': '140ms' } as React.CSSProperties}
          >
            <QuickButton
              onClick={() => quickLogin('admin')}
              pending={pending === 'admin'}
              disabled={pending !== null}
              icon={<ShieldCheck className="h-4 w-4" />}
              title="Enter as Admin"
              subtitle="Full access · every section"
            />
            <QuickButton
              onClick={() => quickLogin('user')}
              pending={pending === 'user'}
              disabled={pending !== null}
              icon={<User className="h-4 w-4" />}
              title="Enter as User"
              subtitle="Standard member access"
            />
          </div>

          {/* divider */}
          <div
            className={`${s.rise} my-6 flex items-center gap-3`}
            style={{ '--lg-delay': '220ms' } as React.CSSProperties}
          >
            <span className="h-px flex-1 bg-[var(--lg-border)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--lg-faint)]">
              or use credentials
            </span>
            <span className="h-px flex-1 bg-[var(--lg-border)]" />
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-[var(--lg-border)] bg-[var(--lg-surface)] px-3 py-2 text-sm text-[var(--lg-text)]">
              {error}
            </div>
          )}

          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className={`${s.rise} space-y-4`}
            style={{ '--lg-delay': '260ms' } as React.CSSProperties}
          >
            <Field label="Email" error={form.formState.errors.email?.message}>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lg-faint)]" />
                <input
                  type="email"
                  placeholder="name@example.com"
                  autoComplete="email"
                  className="h-11 w-full rounded-lg border border-[var(--lg-border)] bg-[var(--lg-input)] pl-10 pr-3 text-sm text-[var(--lg-text)] outline-none transition-colors placeholder:text-[var(--lg-faint)] focus:border-[var(--lg-copper)] focus:ring-2 focus:ring-[var(--lg-copper)]/25"
                  {...form.register('email')}
                />
              </div>
            </Field>

            <Field label="Password" error={form.formState.errors.password?.message}>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lg-faint)]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="h-11 w-full rounded-lg border border-[var(--lg-border)] bg-[var(--lg-input)] pl-10 pr-10 text-sm text-[var(--lg-text)] outline-none transition-colors placeholder:text-[var(--lg-faint)] focus:border-[var(--lg-copper)] focus:ring-2 focus:ring-[var(--lg-copper)]/25"
                  {...form.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--lg-faint)] outline-none hover:text-[var(--lg-text)] focus-visible:ring-2 focus-visible:ring-[var(--lg-copper)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="font-mono text-xs text-[var(--lg-muted)] transition-colors hover:text-[var(--lg-copper)]"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={form.formState.isSubmitting || pending !== null}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--lg-border-strong)] bg-[var(--lg-surface)] text-sm font-semibold text-[var(--lg-text)] outline-none transition-colors hover:border-[var(--lg-copper)] hover:text-[var(--lg-copper)] focus-visible:ring-2 focus-visible:ring-[var(--lg-copper)] disabled:opacity-60"
            >
              {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign in
            </button>
          </form>

          <p
            className={`${s.rise} mt-6 text-center text-sm text-[var(--lg-muted)]`}
            style={{ '--lg-delay': '320ms' } as React.CSSProperties}
          >
            New here?{' '}
            <Link href="/register" className="font-medium text-[var(--lg-copper)] hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------- local building blocks ---------- */

function QuickButton({
  onClick,
  pending,
  disabled,
  icon,
  title,
  subtitle,
}: {
  onClick: () => void;
  pending: boolean;
  disabled: boolean;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex w-full items-center gap-3 rounded-xl border border-[var(--lg-border)] bg-[var(--lg-surface)] px-4 py-3 text-left outline-none transition-all hover:-translate-y-0.5 hover:border-[var(--lg-copper)] hover:shadow-[0_10px_30px_-16px_var(--lg-copper)] focus-visible:ring-2 focus-visible:ring-[var(--lg-copper)] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:hover:translate-y-0"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--lg-copper)]/12 text-[var(--lg-copper)]">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[var(--lg-text)]">{title}</span>
        <span className="block truncate font-mono text-[11px] text-[var(--lg-faint)]">{subtitle}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-[var(--lg-faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--lg-copper)]" />
    </button>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-[var(--lg-muted)]">{label}</label>
      {children}
      {error && <p className="text-xs text-[#dc2626] dark:text-[#f87171]">{error}</p>}
    </div>
  );
}
