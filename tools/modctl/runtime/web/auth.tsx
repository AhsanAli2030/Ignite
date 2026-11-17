'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, Phone, Star, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { authService } from '@/lib/services/auth.service';
import { transformUser } from '@/lib/services/auth.types';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { account, api, errorCode, errorMessage, type SignInAnswer } from './api';
import { ResendConfirmation, TwoFactorStep } from './account';
import type { BlockProps } from './blocks-data';
import { Brand, useAutoSignIn } from './layouts';
import { afterSignIn, pathFor, SPEC } from './spec';
import type { PageCtx, PageSpec } from './types';
import { Avatar, Icon, ImageBox } from './ui';
import { t, tn } from './text';

/** The photo side's copy: heading, text, icon highlights, a customer quote and the © line. */
function AsideCopy({ a }: { a: NonNullable<PageSpec['aside']> }) {
  return (
    <>
      <h2 className="ds-display text-3xl font-semibold leading-[1.12] tracking-tight xl:text-[40px]">{a.heading}</h2>
      {a.text && <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/80">{a.text}</p>}
      {a.highlights?.length ? (
        <ul className="mt-7 grid gap-3.5">
          {a.highlights.map((h) => (
            <li key={h.title} className="flex items-center gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 ring-1 ring-white/20 backdrop-blur">
                <Icon name={h.icon} className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{h.title}</span>
                {h.text && <span className="block text-[13px] text-white/70">{h.text}</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {a.quote && (
        <figure className="mt-8 rounded-2xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur-md">
          {a.quote.rating ? (
            <div className="mb-2.5 flex gap-0.5" aria-label={t('rating.aria', { rating: a.quote.rating })}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} className={cn('h-4 w-4', i < a.quote!.rating! ? 'fill-[var(--ds-star,#fbbf24)] text-[color:var(--ds-star,#fbbf24)]' : 'text-white/30')} />
              ))}
            </div>
          ) : null}
          <blockquote className="text-[15px] leading-relaxed text-white/95">&ldquo;{a.quote.text}&rdquo;</blockquote>
          <figcaption className="mt-4 flex items-center gap-3">
            <Avatar name={a.quote.author} size="sm" className="bg-white/20 text-white" />
            <span>
              <span className="block text-sm font-semibold">{a.quote.author}</span>
              {a.quote.role && <span className="block text-xs text-white/65">{a.quote.role}</span>}
            </span>
          </figcaption>
        </figure>
      )}
      <p className="mt-6 text-xs text-white/50">
        {t('shell.copyright', { year: String(new Date().getFullYear()) })}
        {SPEC.brand.tagline ? ` · ${SPEC.brand.tagline}` : ''}
      </p>
    </>
  );
}

/**
 * Sign-in / register (page `layout: "auth"`), no store chrome. With an `aside` the page is split
 * (`style: "panel"`, the photo card on `side` left or right) or set over a full-bleed photo
 * (`style: "cover"`, the copy on `side` and the form on a card); without one, a centred column.
 */
export function AuthLayout({ page, children }: { page: PageSpec; children: React.ReactNode }) {
  const a = page.aside;
  const home = SPEC.surfaces[page.surface] ? pathFor(SPEC.surfaces[page.surface].home) : '/';
  const right = a?.side === 'right';
  const back = (
    <Link href={home} className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="h-4 w-4" /> {t('auth.backTo')}
    </Link>
  );
  if (a?.style === 'cover') {
    return (
      <div className="relative isolate min-h-screen bg-zinc-900">
        <ImageBox src={a.image} alt="" width={1800} sizes="100vw" eager className="fixed inset-0 -z-10 h-full w-full" />
        <div className={cn('fixed inset-0 -z-10 from-black/85 via-black/55 to-black/25', right ? 'bg-gradient-to-l' : 'bg-gradient-to-r')} aria-hidden />
        <div className={cn('mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-5 py-8 sm:px-10 lg:gap-16', right ? 'lg:grid-cols-[minmax(0,460px)_1fr]' : 'lg:grid-cols-[1fr_minmax(0,460px)]')}>
          <div className={cn('hidden flex-col justify-between gap-12 self-stretch py-4 text-white lg:flex', right && 'lg:order-2')}>
            <Brand href={home} inverted />
            <div className="max-w-xl animate-in fade-in slide-in-from-bottom-3 duration-700 motion-reduce:animate-none">
              <AsideCopy a={a} />
            </div>
          </div>
          <main className="w-full rounded-[28px] bg-card p-6 text-card-foreground shadow-2xl sm:p-9">
            <div className="mb-8 flex items-center justify-between gap-4">
              <span className="lg:invisible">
                <Brand href={home} />
              </span>
              {back}
            </div>
            {children}
          </main>
        </div>
      </div>
    );
  }
  return (
    <div className={cn('grid min-h-screen bg-background', a && (right ? 'lg:grid-cols-[1fr_1.05fr]' : 'lg:grid-cols-[1.05fr_1fr]'))}>
      {a && (
        // An inset photo card that stays put while a long form scrolls. The photo shows at the top;
        // the copy sits at the bottom on a deep gradient, so it reads over any picture.
        <aside className={cn('sticky top-0 hidden h-screen p-3 lg:block', right && 'lg:order-2')}>
          <div className="relative flex h-full flex-col overflow-hidden rounded-[28px] bg-zinc-900 text-white">
            <ImageBox src={a.image} alt="" width={1200} sizes="55vw" eager className="absolute inset-0 h-full w-full" />
            <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/55 to-transparent" aria-hidden />
            <div className="absolute inset-x-0 bottom-0 h-[82%] bg-gradient-to-t from-black/95 via-black/70 to-transparent" aria-hidden />
            <div className="relative z-10 p-8 xl:p-10">
              <Brand href={home} inverted />
            </div>
            <div className="relative z-10 mt-auto max-w-xl p-8 animate-in fade-in slide-in-from-bottom-3 duration-700 motion-reduce:animate-none xl:p-10">
              <AsideCopy a={a} />
            </div>
          </div>
        </aside>
      )}
      <main className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <span className={cn(a && 'lg:invisible')}>
            <Brand href={home} />
          </span>
          {back}
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
      </main>
    </div>
  );
}

function nextOr(ctx: PageCtx, roles: string[]): string {
  return afterSignIn(ctx.query.next, roles);
}

/** Text input with a leading icon (and optional trailing control). */
function IconInput({
  id,
  label,
  icon: IconC,
  hint,
  required,
  trailing,
  ...rest
}: React.ComponentProps<typeof Input> & { id: string; label: string; icon?: React.ComponentType<{ className?: string }>; hint?: string; trailing?: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium">
        {label}
        {required && <span className="text-danger"> *</span>}
      </Label>
      <div className="relative">
        {IconC && <IconC className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />}
        <Input id={id} required={required} className={cn('h-11 rounded-xl bg-background text-[15px] shadow-none', IconC && 'pl-10', trailing && 'pr-11')} {...rest} />
        {trailing && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const fieldIcon = (name: string) => (/phone|mobile/i.test(name) ? Phone : /name/i.test(name) ? UserRound : undefined);

/** Sign-in / register form (block `authForm`). Copy comes from the block, demo accounts from `auth.demoAccounts`. */
export function AuthFormBlock({ block, ctx }: BlockProps) {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const [values, setValues] = React.useState<Record<string, any>>({});
  const [show, setShow] = React.useState(false);
  const [problem, setProblem] = React.useState<string>();
  const [busy, setBusy] = React.useState<string | null>(null);
  const isRegister = block.mode === 'register';
  // a named registration (one of several sign-ups) posts to its own route
  const named = block.registration ? SPEC.registrations?.find((r) => r.name === block.registration) : undefined;
  const reg = named ?? SPEC.registration;
  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  const [ticket, setTicket] = React.useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = React.useState<string | null>(null);
  const [sentConfirm, setSentConfirm] = React.useState(false);
  // no sign-in: the sign-in page only forwards, signed in as the app's one person (the form shows only if that fails)
  const autoSignIn = useAutoSignIn();
  const [autoState, setAutoState] = React.useState<'idle' | 'opening' | 'failed'>(SPEC.auth.auto && !isRegister ? 'opening' : 'idle');
  React.useEffect(() => {
    if (autoState !== 'opening') return;
    void autoSignIn().then((ok) => {
      if (!ok) return setAutoState('failed');
      const user = useAuthStore.getState().user;
      router.replace(nextOr(ctx, user?.roles ?? []));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  const signIn = async (email: string, password: string, who = 'form') => {
    setBusy(who);
    setProblem(undefined);
    setUnconfirmed(null);
    try {
      if (SPEC.account) {
        // U2/U5: the answer may be the second step, or a session for a role that must set up two-factor first
        const a = await account.signIn(email, password);
        if (a.twoFactor) {
          setTicket(a.twoFactor.ticket);
          setBusy(null);
          return;
        }
        afterSignIn(a);
        return;
      }
      const res = await authService.login({ email, password });
      login(res.user);
      router.replace(nextOr(ctx, res.user.roles));
    } catch (err) {
      if (errorCode(err) === 'VERIFY_EMAIL') setUnconfirmed(email);
      setProblem(errorMessage(err, t('auth.signIn.failed')));
      setBusy(null);
    }
  };
  const afterSignIn = (a: SignInAnswer) => {
    if (!a.user) return;
    const user = transformUser(a.user);
    login(user);
    const next = nextOr(ctx, user.roles);
    router.replace(a.twoFactorSetup ? `/two-factor/setup?next=${encodeURIComponent(next)}` : next);
  };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!isRegister) return signIn(values.email ?? '', values.password ?? '');
    setBusy('form');
    setProblem(undefined);
    try {
      const res = await api.register(values, named?.route);
      // U2: a role that confirms its address first: the link is in its inbox
      if ((res as { verify?: boolean }).verify) {
        setUnconfirmed(values.email ?? '');
        setProblem(undefined);
        setBusy(null);
        setSentConfirm(true);
        return;
      }
      const user = transformUser(res.user);
      login(user);
      toast.success(t('auth.register.welcome', { name: user.firstName }));
      router.replace(nextOr(ctx, user.roles));
    } catch (err) {
      setProblem(errorMessage(err));
      setBusy(null);
    }
  };

  const heading = block.heading ?? (isRegister ? t('auth.register.title') : t('auth.signIn.title'));
  const sub = block.subheading ?? (isRegister ? t('auth.register.subtitle') : t('auth.signIn.subtitle'));
  const otherHref = isRegister ? pathFor(SPEC.auth.signInPage) : SPEC.auth.registerPage ? pathFor(SPEC.auth.registerPage) : undefined;
  const nextQ = ctx.query.next ? `?next=${encodeURIComponent(ctx.query.next)}` : '';
  const textFields = (reg?.fields ?? []).filter((f) => f.type !== 'boolean');
  const toggles = (reg?.fields ?? []).filter((f) => f.type === 'boolean');

  // no sign-in: a moment while the app opens as its one person
  if (autoState === 'opening') {
    return <p role="status" className="py-10 text-center text-sm text-muted-foreground">{t('auth.auto.opening')}</p>;
  }
  if (sentConfirm && unconfirmed) {
    return (
      <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
        <h1 className="ds-display ds-page text-[28px] font-semibold leading-tight tracking-tight">{t('account.signUp.checkTitle')}</h1>
        <p role="status" className="text-sm text-muted-foreground">{t('account.signUp.checkInbox', { email: unconfirmed })}</p>
        <ResendConfirmation email={unconfirmed} />
      </div>
    );
  }
  if (ticket) {
    return (
      <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
        <TwoFactorStep ticket={ticket} onDone={(a) => afterSignIn(a)} onRestart={() => setTicket(null)} />
      </div>
    );
  }

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 motion-reduce:animate-none">
      <h1 className="ds-display ds-page text-[28px] font-semibold leading-tight tracking-tight">{heading}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{sub}</p>

      <form onSubmit={submit} className="mt-8 grid gap-4">
        <IconInput id="f-email" label={t('auth.email')} icon={Mail} type="email" autoComplete="email" placeholder={t('auth.emailPlaceholder')} required value={values.email ?? ''} onChange={(e) => set('email', e.target.value)} />
        <IconInput
          id="f-password"
          label={t('auth.password')}
          icon={Lock}
          type={show ? 'text' : 'password'}
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          placeholder={isRegister ? t('auth.register.passwordPlaceholder') : t('auth.signIn.passwordPlaceholder')}
          required
          hint={isRegister && reg ? tn('auth.register.passwordHint', reg.minPassword) : undefined}
          value={values.password ?? ''}
          onChange={(e) => set('password', e.target.value)}
          trailing={
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />
        {isRegister && textFields.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {textFields.map((f) => (
              <IconInput
                key={f.name}
                id={`f-${f.name}`}
                label={f.label}
                icon={fieldIcon(f.name)}
                required={f.required}
                maxLength={f.max}
                autoComplete={/first/i.test(f.name) ? 'given-name' : /last/i.test(f.name) ? 'family-name' : /phone/i.test(f.name) ? 'tel' : undefined}
                value={values[f.name] ?? ''}
                onChange={(e) => set(f.name, e.target.value)}
              />
            ))}
          </div>
        )}
        {isRegister &&
          toggles.map((f) => (
            <label key={f.name} htmlFor={`f-${f.name}`} className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
              <span className="text-sm">{f.label}</span>
              <Switch id={`f-${f.name}`} checked={!!values[f.name]} onCheckedChange={(v) => set(f.name, v)} />
            </label>
          ))}
        {!isRegister && SPEC.account?.reset && (
          <Link href="/forgot" className="-mt-2 justify-self-end rounded text-[13px] font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            {t('account.forgot.link')}
          </Link>
        )}
        {problem && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {problem}
          </p>
        )}
        {unconfirmed && <ResendConfirmation email={unconfirmed} />}
        <Button type="submit" size="lg" className="mt-1 h-11 rounded-xl text-[15px]" disabled={busy !== null}>
          {busy === 'form' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isRegister ? t('auth.register.submit') : t('auth.signIn.submit')}
        </Button>
        {!isRegister && SPEC.account?.magicLink && (
          <Button asChild type="button" variant="outline" size="lg" className="h-11 rounded-xl text-[15px]">
            <Link href="/sign-in-link">
              <Mail className="mr-2 h-4 w-4" aria-hidden /> {t('account.magic.instead')}
            </Link>
          </Button>
        )}
        {!isRegister && !otherHref && SPEC.tenancy?.signUp && (
          <p className="text-center text-sm text-muted-foreground">
            {t('account.signUp.prompt')}{' '}
            <Link href={`/signup${nextQ}`} className="font-semibold text-primary hover:underline">
              {t('account.signUp.link')}
            </Link>
          </p>
        )}
        {otherHref && (
          <p className="text-center text-sm text-muted-foreground">
            {isRegister ? t('auth.register.haveAccount') : t('auth.signIn.noAccount')}{' '}
            <Link href={`${otherHref}${nextQ}`} className="font-semibold text-primary hover:underline">
              {isRegister ? t('auth.register.signInLink') : t('auth.signIn.registerLink')}
            </Link>
          </p>
        )}
      </form>

      {!isRegister && block.demo !== false && SPEC.auth.demoAccounts.length > 0 && (
        <div className="mt-10">
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="ds-eyebrow text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{t('auth.demo.title')}</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {SPEC.auth.demoAccounts.map((a, i, all) => {
              // An odd count would leave a lone card on the last row: the first account spans instead.
              const wide = i === 0 && all.length % 2 === 1;
              return (
                <button
                  key={a.email}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => signIn(a.email, a.password, a.email)}
                  className={cn(
                    'group flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left outline-none transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_30px_-18px_var(--primary)] focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:hover:translate-y-0',
                    wide && 'sm:col-span-2',
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    {busy === a.email ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon name={a.icon} fallback={UserRound} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug">{a.label}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">{a.description ?? a.email}</span>
                  </span>
                  <ArrowRight
                    className={cn(
                      'h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary',
                      !wide && 'sm:hidden',
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
