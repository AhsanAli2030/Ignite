/**
 * Sign in (signin.html, Kiln TextField and Button): Continue with Google, then a single centred email form. Every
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

type Who = 'form';

type Problem = { text: string; field: 'password' | null };
/** What a failed sign-in says, in one sentence: never the API's own words. */
function problemOf(e: unknown): Problem {
  const status = (e as { status?: unknown } | null)?.status;
  if (status === 401) return { text: 'That email and password don’t match an account', field: 'password' };
  if (status === 429) return { text: 'Too many tries, so try again in a minute', field: null };
  if (status === 0) {
    const timedOut = (e as { timedOut?: unknown }).timedOut;   // the wait ran out: not the network's fault
    return { text: timedOut ? 'Studio isn’t answering, so try again in a moment' : 'Studio can’t be reached, so check your connection and try again', field: null };
  }
  if (typeof status === 'number' && status >= 500) return { text: 'Something went wrong on Studio’s side, so try again in a moment', field: null };
  return { text: 'Sign in didn’t work, so try again in a moment', field: null };
}

/** What coming back from Google with `?error=` says (the API sends the person here when Google sign-in did not finish). */
const GOOGLE_ERRORS: Record<string, string> = {
  google: 'Signing in with Google didn’t work, so try again',
  google_denied: 'Google sign-in was cancelled',
  google_off: 'Google sign-in isn’t set up on this server',
  suspended: 'This account is suspended, so ask an admin',
};

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3201';

/** Google's "G", in its own colours (Google's sign-in branding asks for the mark as it is). */
function GoogleMark() {
  return (
    <svg className="s-signin-google__mark" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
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
  const [leaving, setLeaving] = useState(false);

  // a failed return from Google says why, once (a server without Google set up answers `google_off`)
  useEffect(() => {
    const url = new URL(window.location.href);
    const why = url.searchParams.get('error');
    if (why) {
      setProblem({ text: GOOGLE_ERRORS[why] ?? GOOGLE_ERRORS.google, field: null });
      url.searchParams.delete('error');
      window.history.replaceState(null, '', url);
    }
  }, []);
  const withGoogle = () => {
    if (working.current) return;
    working.current = true;
    setLeaving(true);
    window.location.href = `${API}/apis/v1/auth/google?next=${encodeURIComponent(destination())}`;
  };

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
      const p = problemOf(e);
      working.current = false;
      setBusy(null);
      setProblem(p);
      if (p.field === 'password') {
        if (who === 'form') setValue('password', '');   // wrong: not kept; the email is
        setFocus('password');
      }
    }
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
      <>
          <button
            type="button" className="k-btn k-btn--secondary k-btn--lg s-signin-google" onClick={withGoogle}
            aria-busy={leaving ? true : undefined} aria-disabled={!!busy || leaving ? true : undefined}
          >
            <GoogleMark /><span className="k-btn__label">Continue with Google</span><span className="k-spinner" />
          </button>
          <div className="s-signin-or" role="separator"><span>or with email</span></div>
      </>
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
    </form>
  );
}
