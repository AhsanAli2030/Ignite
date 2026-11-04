'use client';

/**
 * Starting a website from one that exists: its address, what should change, how much of it to read, and the person's
 * word that they may use it. Studio then explores it instead of asking questions.
 */
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dots } from '@/components/studio/primitives';
import { useCreateProject } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const DEPTHS = [
  { key: 'quick', label: 'Quick', count: 'Up to 5 pages', blurb: 'The home page and the main pages. A couple of minutes.' },
  { key: 'standard', label: 'Standard', count: 'Up to 12 pages', blurb: 'Right for most sites. Up to 5 minutes.' },
  { key: 'thorough', label: 'Thorough', count: 'Up to 25 pages', blurb: 'A larger site, with more of its images and words. Up to 10 minutes.' },
] as const;
type Depth = (typeof DEPTHS)[number]['key'];

/** Only tells an address from a sentence. The API does the real checks and says what's wrong, so nothing is refused silently here. */
const looksLikeUrl = (s: string) => /^\S{3,}$/.test(s.trim());

export function FromUrl() {
  const router = useRouter();
  const create = useCreateProject();
  const [url, setUrl] = useState('');
  const [request, setRequest] = useState('');
  const [depth, setDepth] = useState<Depth>('standard');
  const [permission, setPermission] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const ready = looksLikeUrl(url) && permission;

  const start = async () => {
    if (!ready || starting) return;
    setError(null);
    setStarting(true);
    try {
      const line = request.trim() || url.trim();
      const p = await create.mutateAsync({ line, depth, kind: 'SITE', source: { url: url.trim(), request: request.trim(), permission: true } });
      router.push(`/p/${p.slug}`);
    } catch (e) {
      setStarting(false);
      setError(e instanceof Error ? e.message : 'That couldn’t start. Try again.');
      urlRef.current?.focus();
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void start(); }} className="w-full" aria-busy={starting}>
      <label htmlFor="site-url" className="sr-only">The website’s address</label>
      <div className={cn('group relative border-b pb-2 transition-colors focus-within:border-foreground', error ? 'border-danger/60' : starting ? 'border-border' : 'border-border-strong')}>
        <input
          id="site-url"
          ref={urlRef}
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          value={url}
          readOnly={starting}
          aria-invalid={!!error}
          aria-describedby={error ? 'site-url-error' : undefined}
          onChange={(e) => { setUrl(e.target.value); setError(null); }}
          placeholder="https://www.example.com"
          className={cn('studio-display block w-full bg-transparent text-[1.5rem] leading-snug transition-opacity placeholder:text-faint/80 focus:outline-none sm:text-[1.75rem]', starting && 'opacity-60')}
        />
        {starting && <div className="studio-sweep absolute inset-x-0 -bottom-px h-px" aria-hidden />}
      </div>
      {error && <p id="site-url-error" role="alert" className="mt-2 text-sm text-danger">{error}</p>}

      <div className="mt-6 space-y-1.5">
        <label htmlFor="site-request" className="block text-[0.9375rem] text-foreground">What should stay, and what should change? <span className="text-muted-foreground">Optional</span></label>
        <textarea
          id="site-request"
          rows={2}
          value={request}
          readOnly={starting}
          onChange={(e) => { setRequest(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`; }}
          placeholder="Keep the layout and colours. Make it darker, and add a pricing page."
          className="block w-full resize-none rounded-lg border border-border-strong bg-card px-3.5 py-2.5 text-[1rem] leading-relaxed transition-colors placeholder:text-faint focus:border-foreground/50 focus:outline-none"
        />
      </div>

      <div role="radiogroup" aria-label="How much of the site to explore" className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {DEPTHS.map((d) => {
          const on = depth === d.key;
          return (
            <button
              key={d.key}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={starting}
              onClick={() => setDepth(d.key)}
              className={cn('rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none', on ? 'border-foreground/70 bg-card-raised' : 'border-border bg-card hover:border-border-strong', starting && !on && 'opacity-40')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[0.9375rem] text-foreground">
                  <span className={cn('grid size-3.5 place-items-center rounded-full border', on ? 'border-primary' : 'border-border-strong')} aria-hidden>
                    {on && <span className="size-1.5 rounded-full bg-primary" />}
                  </span>
                  {d.label}
                </span>
                <span className="studio-num text-[0.6875rem] text-faint">{d.count}</span>
              </div>
              <p className="mt-1.5 text-meta leading-snug text-muted-foreground">{d.blurb}</p>
            </button>
          );
        })}
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-[0.9375rem] leading-snug text-foreground">
        <Checkbox checked={permission} disabled={starting} onCheckedChange={(v) => setPermission(v === true)} className="mt-0.5" />
        <span>I own this site or have permission to use its logo, photos and words.</span>
      </label>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="submit"
          disabled={!ready || starting}
          className={cn('inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:pointer-events-none', starting ? 'disabled:opacity-100' : 'disabled:opacity-30')}
        >
          {starting ? <><Loader2 className="size-3.5 motion-safe:animate-spin" /> Starting</> : <>Explore the site <ArrowRight className="size-3.5" /></>}
        </button>
        {starting ? (
          <p className="studio-rise flex items-center gap-2.5 text-meta text-muted-foreground" role="status"><Dots className="text-primary" /> Setting up the project…</p>
        ) : (
          <p className="text-meta text-muted-foreground">{!url.trim() ? 'Enter the site’s address to begin.' : !looksLikeUrl(url) ? 'An address has no spaces in it.' : !permission ? 'Tick the box above to begin.' : 'No questions. You check the brief before anything is built.'}</p>
        )}
      </div>
    </form>
  );
}
