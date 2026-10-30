/**
 * Sign in. Left: what Studio does, set as a page from a brief. Right: the form, plus the two seeded
 * demo accounts for local development.
 */

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '@/lib/stores/auth.store';
import { authService } from '@/lib/services/auth.service';
import { Wordmark } from '@/components/studio/shell/top-bar';
import { cn } from '@/lib/utils';

const loginSchema = z.object({
  email: z.string().email('That doesn’t look like an email address'),
  password: z.string().min(1, 'Enter your password'),
});
type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO = [
  { key: 'admin', label: 'Admin', who: 'Iris Vance', email: 'admin@studio.dev', password: 'admin123' },
  { key: 'maker', label: 'Maker', who: 'Theo Marsh', email: 'maker@studio.dev', password: 'user123' },
] as const;

const SPECIMEN = [
  ['Roles', 'Front desk · Physiotherapist · Operations manager · Patient'],
  ['Records', 'Clinic · Patient · Visit · Invoice · Treatment note'],
  ['Lifecycle', 'Requested → Confirmed → Checked in → Completed'],
  ['Rule', 'Assessments need a £20 deposit before they are confirmed'],
];

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="studio-eyebrow">{label}</label>
      {children}
      {error && <p className="text-meta text-danger" role="alert">{error}</p>}
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, hasHydrated } = useAuthStore();
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<LoginFormValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  useEffect(() => { if (hasHydrated && isAuthenticated) router.replace('/'); }, [hasHydrated, isAuthenticated, router]);

  const signIn = async (data: LoginFormValues, who = 'form') => {
    setError(null);
    setBusy(who);
    try {
      const res = await authService.login(data);
      login(res.user);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error && /401|invalid|credential/i.test(e.message) ? 'That email and password don’t match an account.' : 'Studio couldn’t reach its server. Check that the API is running on :3201.');
      setBusy(null);
    }
  };

  const input = 'block h-11 w-full rounded-md border border-border-strong bg-card px-3.5 text-[0.9375rem] placeholder:text-faint transition-colors focus:border-foreground/60 focus:outline-none';

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative hidden flex-col justify-between border-r border-border px-14 py-12 lg:flex">
        <Wordmark />
        <div className="max-w-xl space-y-10">
          <h1 className="studio-display text-display-lg text-balance">Describe the software. Read the brief. Open the app.</h1>
          <figure className="border-t border-border pt-6">
            <figcaption className="mb-4 flex items-baseline justify-between">
              <span className="studio-eyebrow">From a brief</span>
              <span className="studio-num text-meta text-faint">Harbour Clinics · v1</span>
            </figcaption>
            <dl className="divide-y divide-border">
              {SPECIMEN.map(([k, v], i) => (
                <div key={k} className="grid grid-cols-[1.75rem_6.5rem_1fr] gap-2 py-2.5 text-[0.9375rem]">
                  <span className="studio-num pt-px text-[0.6875rem] text-faint">{String(i + 1).padStart(2, '0')}</span>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </figure>
        </div>
        <p className="text-meta text-faint">Briefs become specs, specs become running apps — checked on desktop, phone and dark before you see them.</p>
      </section>

      <section className="flex flex-col px-5 py-10 sm:px-10 lg:justify-center lg:px-16">
        <div className="mb-14 lg:hidden"><Wordmark /></div>
        <div className="mx-auto w-full max-w-sm">
          <h2 className="studio-display text-display-sm">Sign in</h2>
          <p className="mt-2 text-[0.9375rem] text-muted-foreground">Pick up where you left off.</p>

          <form onSubmit={handleSubmit((d) => signIn(d))} className="mt-10 space-y-6" noValidate>
            <Field id="email" label="Email" error={errors.email?.message}>
              <input id="email" type="email" autoComplete="email" placeholder="you@company.com" className={input} {...register('email')} />
            </Field>
            <Field id="password" label="Password" error={errors.password?.message}>
              <div className="relative">
                <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className={cn(input, 'pr-11')} {...register('password')} />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-faint hover:text-foreground" aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>
            {error && <p className="rounded-md border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-foreground" role="alert">{error}</p>}
            <button type="submit" disabled={!!busy} className="group inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary text-[0.9375rem] text-primary-foreground transition-colors hover:bg-primary-bright disabled:opacity-60">
              {busy === 'form' ? 'Signing in…' : 'Sign in'} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>

          <div className="mt-12 border-t border-border pt-5">
            <p className="studio-eyebrow mb-3">Demo accounts</p>
            <ul className="divide-y divide-border">
              {DEMO.map((d) => (
                <li key={d.key}>
                  <button type="button" disabled={!!busy} onClick={() => signIn({ email: d.email, password: d.password }, d.key)} className="group flex w-full items-center justify-between gap-4 py-3 text-left disabled:opacity-60">
                    <span>
                      <span className="block text-[0.9375rem] text-foreground">{d.who} <span className="text-muted-foreground">· {d.label}</span></span>
                      <span className="studio-num block text-meta text-faint">{d.email}</span>
                    </span>
                    <span className="text-meta text-muted-foreground group-hover:text-foreground">{busy === d.key ? 'Signing in…' : 'Continue →'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
