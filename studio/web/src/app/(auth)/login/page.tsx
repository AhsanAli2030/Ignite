/**
 * Sign in (signin.html, Kiln TextField and Button): a single centred form with the demo accounts as quick buttons. Every
 * way it can fail is one sentence under the form; a wrong password takes you back to the password field, emptied, with the
 * email kept. One sign-in at a time: while it works the button says so and nothing else sends. Signed in already, or once you
 * are, you go back to where you were (`?next=`, set when a session ended in the middle of something) or to Home.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FieldError } from '@/components/kiln/field-error';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useMounted } from '@/lib/hooks/use-mounted';
import { authService } from '@/lib/services/auth.service';
import { returnPath } from '@/lib/services/session';
import { useAuthStore } from '@/lib/stores/auth.store';
import { arrived } from '@/lib/studio/person';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email').regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'That doesn’t look like an email address'),
  password: z.string().min(1, 'Enter your password'),
});
type Values = z.infer<typeof loginSchema>;

/** The accounts studio/api/prisma/seed.ts creates; POST /auth/login decides. */
const DEMO = [
  { key: 'admin', label: 'Admin', email: 'admin@studio.dev', password: 'admin123' },
  { key: 'maker', label: 'Maker', email: 'maker@studio.dev', password: 'user123' },
] as const;
type Who = 'form' | (typeof DEMO)[number]['key'];

type Problem = { text: string; field: 'password' | null };
/** What a failed sign-in says, in one sentence: never the API's own words. */
function problemOf(e: unknown, demo: boolean): Problem {
  const status = (e as { status?: unknown } | null)?.status;
  if (status === 401) return { text: demo ? 'That demo account isn’t on this server' : 'That email and password don’t match an account', field: 'password' };
  if (status === 429) return { text: 'Too many tries, so try again in a minute', field: null };
  if (status === 0) {
    const timedOut = (e as { timedOut?: unknown }).timedOut;   // the wait ran out: not the network's fault
    return { text: timedOut ? 'Studio isn’t answering, so try again in a moment' : 'Studio can’t be reached, so check your connection and try again', field: null };
  }
  if (typeof status === 'number' && status >= 500) return { text: 'Something went wrong on Studio’s side, so try again in a moment', field: null };
  return { text: 'Sign in didn’t work, so try again in a moment', field: null };
}

/** Where signing in leads: the page a session ended on, else Home. */
const destination = () => returnPath(new URLSearchParams(window.location.search).get('next')) ?? '/';

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const login = useAuthStore((s) => s.login);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const mounted = useMounted();
  const { register, handleSubmit, formState: { errors }, setValue, setFocus, clearErrors } = useForm<Values>({
    resolver: zodResolver(loginSchema),
    // no defaultValues: they would be written into the fields when the page hydrates, over what was typed or autofilled before it did
    reValidateMode: 'onSubmit',
  });
  const [show, setShow] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<Who | null>(null);
  const working = useRef(false);
  const cinder = useRef<HTMLSpanElement>(null);

  useEffect(() => { if (hasHydrated && signedIn) router.replace(destination()); }, [hasHydrated, signedIn, router]);
  useEffect(() => { if (cinder.current) window.Kiln.cinder.mount(cinder.current); }, [mounted]);

  /** Cinder looks away while the password is typed: eyes closed (and stops listening to the email at once). */
  const eyes = (mood: 'idle' | 'asleep') => {
    const el = cinder.current;
    if (!el) return;
    if (mood === 'asleep') window.Kiln.cinder.settle(el);
    el.setAttribute('data-mood', mood);
  };

  const attempt = async (v: Values, who: Who) => {
    if (working.current) return;   // one at a time: a second Enter or click while it works does nothing
    working.current = true;
    setProblem(null);
    setBusy(who);
    try {
      const res = await authService.login({ email: v.email.trim(), password: v.password });
      arrived(qc, res.user.id);   // not the person who was here: what they left goes before Home is drawn
      login(res.user);
      router.replace(destination());   // stays busy: the page is leaving
    } catch (e) {
      const p = problemOf(e, who !== 'form');
      working.current = false;
      setBusy(null);
      setProblem(p);
      if (p.field === 'password') {
        if (who === 'form') setValue('password', '');   // wrong: not kept; the email is
        setFocus('password');
      }
    }
  };
  const demo = (d: (typeof DEMO)[number]) => {
    if (working.current) return;
    clearErrors();
    setValue('email', d.email);
    setValue('password', d.password);
    void attempt({ email: d.email, password: d.password }, d.key);
  };

  if (mounted && signedIn) return null;   // already in: Home (or the page they came from) is on its way

  // one thing at a time, the first that is wrong (the email before the password)
  const emailError = errors.email?.message;
  const passwordError = (emailError ? undefined : errors.password?.message) ?? (problem?.field === 'password' ? problem.text : undefined);
  const email = register('email');   // registered in field order: the first wrong one is the one focused
  const password = register('password');
  return (
    <form
      className="s-signin-form" data-cinder-scope noValidate method="post" aria-busy={busy ? true : undefined}
      onSubmit={(e) => {
        // what the browser holds is what is sent: an autofill that fired no event is not missed
        const typed = new FormData(e.currentTarget);
        setValue('email', String(typed.get('email') ?? ''));
        setValue('password', String(typed.get('password') ?? ''));
        return handleSubmit((v) => attempt(v, 'form'))(e);
      }}
      onInput={() => { if (problem) setProblem(null); clearErrors(); }}
    >
      <span className="s-signin-mark">
        {mounted && <span ref={cinder} className="k-cinder" data-cinder="portrait" data-scale="3" data-mood="idle" data-cinder-listen="#s-signin-email" />}
      </span>
      <h1 className="s-signin-title">Sign in to Studio</h1>
      <div className="k-field">
        <label className="k-field__label" htmlFor="s-signin-email">Email</label>
        <input
          className="k-input" id="s-signin-email" type="email" autoComplete="email" placeholder="you@company.com" autoFocus readOnly={!!busy}
          aria-invalid={emailError ? true : undefined} aria-describedby={emailError ? 's-signin-email-e' : undefined} {...email}
        />
        {emailError && <FieldError id="s-signin-email-e">{emailError}</FieldError>}
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="s-signin-password">Password</label>
        <div className="k-input-wrap">
          <input
            className="k-input k-input--trail" id="s-signin-password" type={show ? 'text' : 'password'} autoComplete="current-password" readOnly={!!busy}
            aria-invalid={passwordError ? true : undefined} aria-describedby={passwordError ? 's-signin-password-e' : undefined}
            {...password} onFocus={() => eyes('asleep')} onBlur={(e) => { void password.onBlur(e); eyes('idle'); }}
          />
          <span className="k-input-end">
            <button
              type="button" className="k-iconbtn k-iconbtn--xs" aria-pressed={show} aria-label={show ? 'Hide the password' : 'Show the password'}
              {...tip(show ? 'Hide the password' : 'Show the password')} onClick={() => setShow((s) => !s)}
            >
              <Icon name={show ? 'eye-slash' : 'eye'} size="sm" />
            </button>
          </span>
        </div>
        {passwordError && <FieldError id="s-signin-password-e">{passwordError}</FieldError>}
      </div>
      {problem && !problem.field && <FieldError>{problem.text}</FieldError>}
      {/* until the page is alive the button submits nothing, and looks it (a form sent by the browser itself, before there is a handler, would send the password in the address; `method="post"` keeps it out of the address whatever happens) */}
      <button className="k-btn k-btn--primary k-btn--lg s-signin-submit" type={mounted ? 'submit' : 'button'} aria-busy={busy === 'form' ? true : undefined} aria-disabled={!mounted || (busy && busy !== 'form') ? true : undefined}>
        <span className="k-btn__label">Sign in</span><span className="k-spinner" />
      </button>
      <div className="s-signin-demo">
        <span>Demo accounts</span>
        {DEMO.map((d) => (
          <button
            key={d.key} type="button" className="k-btn k-btn--secondary k-btn--sm" aria-label={`Sign in as ${d.label}`} {...tip(d.email)}
            aria-busy={busy === d.key ? true : undefined} aria-disabled={!mounted || (busy && busy !== d.key) ? true : undefined} onClick={() => demo(d)}
          >
            <span className="k-btn__label">{d.label}</span><span className="k-spinner" />
          </button>
        ))}
      </div>
    </form>
  );
}
