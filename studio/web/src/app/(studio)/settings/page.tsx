'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { PageHead } from '@/components/studio/frame/page-head';
import { Display, EmptyNote, Eyebrow, Ghost, SectionHead, StatusMark, ago } from '@/components/studio/primitives';
import { useContainers, useSettings, useUpdateSettings } from '@/lib/studio/api';
import type { Settings } from '@/lib/mock/studio/schemas';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';

const LIMITS: { key: keyof Settings['limits']; label: string; unit: string; hint: string; step: number }[] = [
  { key: 'turns', label: 'Turns', unit: 'turns', hint: 'Model turns before a build stops', step: 10 },
  { key: 'costUsd', label: 'Cost', unit: 'USD', hint: 'Spend before a build stops', step: 1 },
  { key: 'minutes', label: 'Time', unit: 'minutes', hint: 'Wall-clock before a build stops', step: 5 },
  { key: 'gateRounds', label: 'Gate rounds', unit: 'rounds', hint: 'Fix-and-recheck loops per gate', step: 1 },
];

/** How long a preview has been up: "42m", "5h 10m", "3d 4h". */
function uptime(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

function ClaudeAccess({ auth, present }: { auth: 'subscription' | 'api-key'; present: boolean }) {
  const code = 'studio-num rounded-[4px] bg-muted px-1.5 py-0.5 text-[0.8125rem] text-foreground';
  const sub = auth === 'subscription';
  return (
    <div className="grid gap-4 sm:grid-cols-[14rem_1fr] sm:gap-10">
      <div className="space-y-2">
        <StatusMark status={sub || present ? 'PASSED' : 'FAILED'} label={sub ? 'Claude subscription' : present ? 'API key' : 'API key missing'} />
      </div>
      <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        {sub ? (
          <>Interviews and builds run on the Claude account signed in with <code className={code}>claude</code> on this machine, so they count against that plan’s usage limits and nothing is billed to an API key. Costs shown on builds are API-equivalent estimates. To bill a key instead, set <code className={code}>STUDIO_CLAUDE_AUTH=api-key</code> and <code className={code}>ANTHROPIC_API_KEY</code> in <code className={code}>studio/api/.env</code>.</>
        ) : (
          <>Every interview turn and build is billed to <code className={code}>ANTHROPIC_API_KEY</code> in <code className={code}>studio/api/.env</code>. The key stays on the server and never reaches the browser.{!present && ' Interviews and builds stay paused until it is set.'} To use your Claude subscription instead, set <code className={code}>STUDIO_CLAUDE_AUTH=subscription</code>.</>
        )}
      </p>
    </div>
  );
}

function Limits({ s }: { s: Settings }) {
  const update = useUpdateSettings();
  const [draft, setDraft] = useState(s.limits);
  const dirty = LIMITS.some((l) => draft[l.key] !== s.limits[l.key]);
  const invalid = LIMITS.some((l) => !(draft[l.key] > 0));

  const save = async () => {
    try {
      await update.mutateAsync({ limits: draft });
      toast.success('Limits saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The limits couldn’t be saved');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:gap-x-8 xl:grid-cols-4">
        {LIMITS.map((l) => (
          <label key={l.key} className="flex flex-col gap-1.5">
            <span className="studio-eyebrow">{l.label}</span>
            <span className="flex items-baseline gap-2">
              <Input
                type="number"
                inputMode="decimal"
                min={1}
                step={l.step}
                value={Number.isFinite(draft[l.key]) ? draft[l.key] : ''}
                onChange={(e) => setDraft((d) => ({ ...d, [l.key]: e.target.value === '' ? NaN : Number(e.target.value) }))}
                className="studio-num h-10 w-24 bg-card text-base sm:w-28"
              />
              <span className="text-meta text-muted-foreground">{l.unit}</span>
            </span>
            <span className="text-meta text-faint">{l.hint}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={!dirty || invalid || update.isPending} className="inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-30">
          {update.isPending ? 'Saving…' : 'Save limits'}
        </button>
        {dirty && <button type="button" onClick={() => setDraft(s.limits)} className="h-9 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Reset</button>}
        {invalid && <span className="text-meta text-danger">Every limit needs a number above zero.</span>}
      </div>
    </div>
  );
}

function Concurrency({ value }: { value: number }) {
  const update = useUpdateSettings();
  const pick = async (n: number) => {
    if (n === value) return;
    try {
      await update.mutateAsync({ concurrency: n });
      toast.success(`Up to ${n} build${n === 1 ? '' : 's'} at once`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That couldn’t be saved');
    }
  };
  return (
    <div className="grid gap-4 sm:grid-cols-[14rem_1fr] sm:gap-10">
      <div role="radiogroup" aria-label="Builds at once" className="inline-flex w-max rounded-md border border-border-strong bg-card p-0.5">
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => pick(n)}
            className={cn('studio-num h-8 w-11 rounded-[4px] text-sm transition-colors', value === n ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Each build runs as its own process on this machine, with its own database and ports. Builds beyond this number wait in the queue.
      </p>
    </div>
  );
}

function BuilderImage({ s }: { s: Settings }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-[14rem_1fr] sm:gap-10">
      <div>
        <dt className="studio-eyebrow">Tag</dt>
        <dd className="studio-num mt-1.5 text-sm">{s.image.tag}</dd>
      </div>
      <div>
        <dt className="studio-eyebrow">Built</dt>
        <dd className="mt-1.5 text-[0.9375rem]">{ago(s.image.builtAt)} <span className="studio-num text-meta text-faint">· {new Date(s.image.builtAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></dd>
        <p className="mt-2 max-w-[60ch] text-meta text-muted-foreground">Builds run on this machine for now (the Docker runner needs more memory than Docker has here). The image tag applies once builds move into containers. Rebuild it with <code className="studio-num text-foreground">bun run studio:image</code> after changing the generator.</p>
      </div>
    </dl>
  );
}

function Previews() {
  const { data, isLoading, error } = useContainers();
  if (isLoading) return <div className="space-y-2">{[0, 1].map((i) => <Ghost key={i} className="h-10 w-full" />)}</div>;
  if (error) return <p className="text-[0.9375rem] text-muted-foreground">Running previews couldn’t be listed. Reload to try again.</p>;
  if (!data?.length) return <EmptyNote className="py-6" title="No previews are running.">A preview starts when a build passes, and stops after 30 idle minutes.</EmptyNote>;
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[36rem] border-collapse text-left text-[0.9375rem]">
        <thead>
          <tr className="border-b border-border-strong">
            {['Project', 'Ports', 'State', 'Up for', ''].map((h) => <th key={h} scope="col" className="studio-eyebrow py-2 pr-4 font-normal">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((c) => (
            <tr key={c.id} className="border-b border-border">
              <td className="py-3 pr-4">{c.projectName}</td>
              <td className="studio-num py-3 pr-4 text-sm">:{c.webPort} <span className="text-faint">·</span> :{c.apiPort}</td>
              <td className="py-3 pr-4"><StatusMark status={c.state === 'running' ? 'LIVE' : 'ARCHIVED'} label={c.state === 'running' ? 'Running' : 'Idle'} /></td>
              <td className="studio-num py-3 pr-4 text-sm text-muted-foreground">{uptime(c.startedAt)}</td>
              <td className="py-3 text-right">
                <button type="button" onClick={() => toast('Stopping isn’t wired in the prototype')} className="text-sm text-muted-foreground underline decoration-border-strong underline-offset-4 hover:text-danger hover:decoration-danger">
                  Stop<span className="sr-only"> {c.projectName}</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SettingsPage() {
  const { hasRole, hasHydrated } = useAuthStore();
  const { data: s, isLoading, error } = useSettings();
  const admin = hasRole('ADMIN');

  return (
    <>
    <PageHead />
    <div className="mx-auto w-full max-w-[1240px] px-4 pt-12 pb-24 sm:px-8 sm:pt-16">
      <div className="max-w-3xl space-y-4">
        <Eyebrow>Administration</Eyebrow>
        <Display size="md">Settings</Display>
        <p className="text-[1.0625rem] leading-relaxed text-muted-foreground">How builds run: the key they use, how far each may go, and the previews still running.</p>
      </div>

      {hasHydrated && !admin ? (
        <EmptyNote className="mx-0" title="Settings are for admins.">Ask an admin if a build limit or the API key needs changing.</EmptyNote>
      ) : isLoading || !hasHydrated ? (
        <div className="mt-14 space-y-12">{[0, 1, 2].map((i) => <div key={i} className="space-y-4"><Ghost className="h-6 w-40" /><Ghost className="h-10 w-full max-w-2xl" /></div>)}</div>
      ) : error || !s ? (
        <EmptyNote className="mx-0" title="Settings couldn’t be loaded.">Check that the Studio API is running, then reload.</EmptyNote>
      ) : (
        <div className="mt-14 space-y-14">
          <section className="space-y-6"><SectionHead n={1} title="Claude access" /><ClaudeAccess auth={s.auth} present={s.apiKeyPresent} /></section>
          <section className="space-y-6"><SectionHead n={2} title="Limits per build" /><p className="-mt-2 max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">A build that reaches any of these stops, is marked failed, and keeps every event it wrote.</p><Limits key={JSON.stringify(s.limits)} s={s} /></section>
          <section className="space-y-6"><SectionHead n={3} title="Builds at once" /><Concurrency value={s.concurrency} /></section>
          <section className="space-y-6"><SectionHead n={4} title="Builder image" /><BuilderImage s={s} /></section>
          <section className="space-y-6"><SectionHead n={5} title="Running previews" /><Previews /></section>
        </div>
      )}
    </div>
    </>
  );
}
