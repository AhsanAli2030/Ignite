'use client';

/**
 * Where a website's interview ends: what Studio will build, in a few numbers, its design when the background design has
 * made it, where the forms send, and Approve — right in the conversation. The Brief opens beside it only if the person
 * wants to read it all. The website's counterpart of BuildCard (an app's).
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { PART_LABEL, SITE_APPROVE_AT, isEmail, siteLookKey, stylesOf, type SiteBrief } from 'studio-shared';
import { familyOf, useSiteFonts } from '@/components/studio/site/fonts';
import { Dots, Ghost } from '@/components/studio/primitives';
import { keys, useAnotherSiteLook, useJobs, useSiteBrief } from '@/lib/studio/api';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { useApproveAndBuild } from '@/lib/studio/use-approve-and-build';
import { useAuthStore } from '@/lib/stores/auth.store';
import { cn } from '@/lib/utils';

/** A number that counts up to its value once, as the card arrives. */
function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced || to <= 1) { el.textContent = String(to); return; }
    let frame = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / 750));
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, delay, reduced]);
  return <span ref={ref}>{reduced ? to : 0}</span>;
}

/** Where the site's forms send: one address for them all, the account's when none was given, or each form's. */
function sendsTo(b: SiteBrief, account: string | undefined): string | null {
  if (!b.contact.forms.length) return null;
  const set = [...new Set(b.contact.forms.map((f) => (isEmail(f.sendTo) ? f.sendTo.trim() : '')))];
  if (set.length === 1) return set[0] || (account ? `${account} (your account)` : 'your account’s email');
  return 'the addresses each form gives';
}

export function SiteBuildCard({ slug, decided, onOpenBrief }: { slug: string; decided: string[]; onOpenBrief: () => void }) {
  const { data: view } = useSiteBrief(slug);
  const { data: jobs } = useJobs(slug);
  const approve = useApproveAndBuild(slug);
  const another = useAnotherSiteLook(slug);
  const account = useAuthStore((s) => s.user?.email);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const b = view?.data;
  const prepared = b?.prepared && b.prepared.key === siteLookKey(b) ? b.prepared : null;
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  useSiteFonts([prepared?.look.type.heading, prepared?.look.type.body]);
  // the Brief is read again when the design lands, so the card shows it
  const was = useRef(preparing);
  useEffect(() => {
    if (was.current && !preparing) void qc.invalidateQueries({ queryKey: keys.brief(slug) });
    was.current = preparing;
  }, [preparing, qc, slug]);
  if (!view || !b) return <Ghost className="h-56 w-full max-w-2xl" />;

  const spec = jobs?.find((j) => j.kind === 'SPEC' && j.briefVersion === view.version);
  const blocking = view.lint.filter((l) => l.level === 'blocking').length;
  const state = view.approvedAt ? 'approved' : blocking ? 'blocked' : view.detail.total < SITE_APPROVE_AT ? 'short' : 'ready';
  const sections = b.pages.reduce((n, p) => n + p.sections.length, 0);
  const photos = b.assets.filter((a) => a.kind === 'photo').length;
  const logo = b.assets.some((a) => a.kind === 'logo');
  const parts = stylesOf(b);
  const facts: [number, string][] = [
    [b.pages.length, b.pages.length === 1 ? 'page' : 'pages'],
    [sections, sections === 1 ? 'section' : 'sections'],
    [b.contact.forms.length, b.contact.forms.length === 1 ? 'form' : 'forms'],
    ...(photos ? [[photos, photos === 1 ? 'photo of yours' : 'photos of yours'] as [number, string]] : []),
  ];
  const c = prepared?.look.palette.light;
  const heading = prepared ? familyOf(prepared.look.type.heading) : undefined;
  const forms = sendsTo(b, account);

  return (
    <section aria-label="Ready to build" className="studio-rise overflow-hidden rounded-2xl border border-border-strong bg-card shadow-[var(--shadow-md)]">
      {/* the site as it will look: its own canvas, ink and type when the design is ready */}
      <div className={cn('space-y-3 px-6 pt-6 pb-5 sm:px-7', c && 'transition-colors')} style={c ? { background: c.canvas, color: c.ink } : undefined}>
        <p className={cn('text-[0.8125rem]', !c && 'text-muted-foreground')} style={c ? { opacity: 0.7 } : undefined}>{state === 'approved' ? 'Approved' : 'Ready to build'}{parts.length ? ` · ${parts.map((p) => PART_LABEL[p]).join(' · ')}` : ''}</p>
        <h3 className="text-[2.125rem] leading-[1.05] text-pretty" style={{ fontFamily: heading ? `"${heading}"` : 'var(--font-serif)', ...(c ? {} : { color: 'var(--foreground)' }) }}>{b.site.name || 'Your website'}</h3>
        {b.site.oneLiner && <p className={cn('line-clamp-2 max-w-2xl text-[0.9375rem] leading-relaxed', !c && 'text-muted-foreground')} style={c ? { opacity: 0.8 } : undefined}>{b.site.oneLiner}</p>}
        <div className="flex flex-wrap items-center gap-3 pt-1" aria-label="The design">
          {prepared && c ? (
            <>
              <div className="flex gap-1">
                {[c.canvas, c.surface, c.ink, c.accent].map((x, i) => (
                  <span key={i} className="world-pop size-6 rounded-md border border-black/10 shadow-[var(--shadow-sm)]" style={{ background: x, animationDelay: `${300 + i * 70}ms` }} title={x} />
                ))}
              </div>
              <p className="text-[0.8125rem]" style={{ opacity: 0.75 }}>{prepared.library ? `“${prepared.library.name}” from the design library, made yours` : `A new design family: ${prepared.family.name}`}</p>
            </>
          ) : preparing ? (
            <>
              <div className="flex gap-1" aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} className="size-6 rounded-md bg-muted motion-safe:animate-pulse" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
              <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground"><Dots className="text-primary" /> Designing the look</p>
            </>
          ) : (
            <p className="text-[0.8125rem] text-muted-foreground">The design is made when you approve.</p>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 border-y border-border sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
        {facts.map(([n, label], i) => (
          <div key={label} className={cn('flex flex-col-reverse px-6 py-4 sm:px-7', i > 0 && 'border-l border-border', i >= 2 && 'border-t border-border sm:border-t-0')}>
            <dt className="mt-1.5 text-[0.8125rem] text-muted-foreground">{label}</dt>
            <dd className="studio-num text-[1.75rem] leading-none text-foreground"><CountUp to={n} delay={120 + i * 90} /></dd>
          </div>
        ))}
      </dl>

      {(forms || logo) && (
        <p className="border-b border-border px-6 py-3 text-[0.8125rem] text-muted-foreground sm:px-7">
          {forms && <>Form messages go to <span className="text-foreground">{forms}</span>.</>}{forms && logo ? ' ' : ''}{logo && <>Your logo leads the header.</>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 px-6 py-5 sm:px-7">
        {state === 'approved' ? (
          <Link href={`/p/${slug}/spec`} className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-[0.9375rem] text-primary-foreground hover:bg-primary-bright">
            <Check className="size-4" /> {spec ? 'Watch the build' : 'Open the build'} <ArrowRight className="size-4" />
          </Link>
        ) : state === 'ready' ? (
          <button type="button" onClick={() => void approve.approve()} disabled={approve.pending} className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-[0.9375rem] text-primary-foreground transition-colors hover:bg-primary-bright disabled:opacity-60">
            {approve.pending ? <><Loader2 className="size-4 motion-safe:animate-spin" /> Starting the build</> : <>Approve and build <ArrowRight className="size-4" /></>}
          </button>
        ) : (
          <p className="text-[0.875rem] text-foreground">
            {state === 'blocked' ? `${blocking} thing${blocking === 1 ? '' : 's'} to settle in the brief first.` : `The brief needs ${SITE_APPROVE_AT - view.detail.total} more points before it can be built.`}
          </p>
        )}
        <button type="button" onClick={onOpenBrief} className={cn('inline-flex h-11 items-center gap-2 rounded-md px-4 text-[0.9375rem]', state === 'ready' || state === 'approved' ? 'border border-border-strong text-foreground hover:bg-muted' : 'bg-primary text-primary-foreground hover:bg-primary-bright')}>
          Open the brief
        </button>
        {prepared && state !== 'approved' && (
          <button type="button" disabled={preparing || another.isPending} onClick={() => another.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : 'Another look couldn’t start') })} className="inline-flex h-11 items-center rounded-md px-3 text-[0.875rem] text-muted-foreground hover:text-foreground disabled:opacity-50">
            {preparing || another.isPending ? 'Designing another look…' : 'Try another look'}
          </button>
        )}
        {decided.length > 0 && (
          <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="ml-auto inline-flex items-center gap-1 text-[0.8125rem] text-muted-foreground hover:text-foreground">
            Studio decided {decided.length} thing{decided.length === 1 ? '' : 's'} for you <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>
      {open && (
        <ul className="studio-rise space-y-1.5 border-t border-border px-6 py-4 text-[0.875rem] leading-snug text-muted-foreground sm:px-7">
          {decided.map((d) => <li key={d} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />{d}</li>)}
        </ul>
      )}
    </section>
  );
}
