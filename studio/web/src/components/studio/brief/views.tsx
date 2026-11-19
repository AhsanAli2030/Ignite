'use client';

/**
 * Read views of each Brief section: prose, hairline tables and small diagrams, never form chrome.
 */
import { ArrowRight, Check } from 'lucide-react';
import { COMPONENTS, lookKey, publicSiteOf, RULE_KINDS, type Brief, type BriefField, type BriefLifecycle, type DesignTokens } from 'studio-shared';
import { cn } from '@/lib/utils';
import { Facts, LookView, Swatch } from '../look/look-view';
import { Eyebrow } from '../primitives';
import { Table } from './section';

const roleLabel = (b: Brief, k: string) => b.roles.find((r) => r.key === k)?.label ?? k;
const recordLabel = (b: Brief, k: string) => b.records.find((r) => r.key === k)?.label ?? k;
const roles = (b: Brief, ks: string[]) => (ks.length ? ks.map((k) => roleLabel(b, k)).join(', ') : '—');

function Def({ term, children, mono }: { term: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-4 border-b border-border py-3 last:border-b-0 sm:grid-cols-[9rem_1fr]">
      <dt className="studio-eyebrow pt-0.5">{term}</dt>
      <dd className={cn('min-w-0 text-[0.9375rem] leading-relaxed', mono && 'studio-num text-sm')}>{children || <span className="text-faint">—</span>}</dd>
    </div>
  );
}

/** What people who aren't signed in see, in words. */
export const PUBLIC_WORDS = {
  none: 'Nothing: the app opens on its sign-in page',
  pages: 'Only the public pages named below (no website)',
  site: 'A website with a home page, then sign-in',
} as const;

export function OverviewView({ b }: { b: Brief }) {
  return (
    <div className="space-y-5">
      {b.app.oneLiner && <p className="studio-display max-w-[44ch] text-[1.375rem] leading-[1.35] text-pretty">{b.app.oneLiner}</p>}
      <dl className="border-y border-border">
        <Def term="Name">{b.app.name}</Def>
        <Def term="Audience">{b.app.audience}</Def>
        <Def term="Before sign-in">{PUBLIC_WORDS[publicSiteOf(b)]}</Def>
        <Def term="Industry">{b.context.industry}</Def>
        <Def term="Scale">{b.context.scale}</Def>
        <Def term="Today">{b.context.today}</Def>
        <Def term="Goals">{b.context.goals}</Def>
        <Def term="Locale" mono>{b.app.locale}</Def>
        <Def term="Currency" mono>{b.app.currency}</Def>
        <Def term="Timezone" mono>{b.app.timezone}</Def>
      </dl>
    </div>
  );
}

export function RolesView({ b }: { b: Brief }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {b.roles.map((r) => (
        <li key={r.key} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr] sm:gap-6">
          <div>
            <div className="studio-display text-[1.1875rem] leading-tight">{r.label}</div>
            <div className="studio-num mt-1 text-[0.6875rem] text-faint">{r.key}</div>
          </div>
          <div className="space-y-1.5">
            <p className="text-[0.9375rem] leading-relaxed">{r.description || <span className="text-faint">No description yet</span>}</p>
            <p className="text-meta text-muted-foreground">
              {r.staff ? 'Staff' : 'Outside the team'}
              {r.landsOn && <> · lands on <span className="text-foreground">{b.screens.find((s) => s.key === r.landsOn)?.title ?? r.landsOn}</span></>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const HOW = { self: 'Signs up themselves', invite: 'Invited', created: 'Has an account from the start' } as const;

/** Sign-in and accounts: how each kind of person gets in, and the account features the app has. */
export function AccessView({ b }: { b: Brief }) {
  const a = b.access;
  const names = (keys: string[]) => keys.map((k) => b.roles.find((r) => r.key === k)?.label ?? k).join(', ');
  if (a?.signIn === 'none') {
    return (
      <div className="mt-8 space-y-2">
        <div className="studio-eyebrow">Sign-in and accounts</div>
        <p className="border-y border-border py-3.5 text-[0.9375rem]">No sign-in: the app opens straight away for {b.roles[0]?.label ?? 'its one person'}. <span className="text-muted-foreground">Anyone using that device can see it — best for a private tool on your own computer.</span></p>
      </div>
    );
  }
  if (!a?.signUp?.length) {
    return <p className="mt-6 border-y border-border py-3.5 text-[0.9375rem] text-muted-foreground">Sign-in isn’t decided yet: the app signs people in with accounts set up for them.</p>;
  }
  const lines = [
    a.inviteBy.length ? `${names(a.inviteBy)} can invite people by email` : 'Nobody invites people',
    a.manageAccountsBy.length ? `${names(a.manageAccountsBy)} look${a.manageAccountsBy.length === 1 ? 's' : ''} after everyone’s accounts` : '',
    a.reset ? 'A reset link by email for a forgotten password' : 'No password reset by email',
    a.signUp.some((s) => s.how === 'self') ? (a.verifyEmail ? 'People who sign up confirm their email first' : 'Sign-ups can use the app at once') : '',
    a.twoFactor === 'off' ? 'No two-step sign-in' : a.twoFactor === 'required' ? `Two-step sign-in required for ${names(a.requireFor) || 'nobody yet'}, offered to everyone` : 'Two-step sign-in offered to whoever wants it',
    a.magicLink ? 'Sign in with a link by email, too' : '',
    a.closeAccount ? 'People can close their own account' : '',
  ].filter(Boolean);
  return (
    <div className="mt-8 space-y-4">
      <div className="studio-eyebrow">Sign-in and accounts</div>
      <ul className="divide-y divide-border border-y border-border">
        {b.roles.map((r) => {
          const s = a.signUp.find((x) => x.role === r.key);
          return (
            <li key={r.key} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
              <span className="text-[0.9375rem] text-foreground">{r.label}</span>
              <span className={s ? 'text-[0.9375rem] text-muted-foreground' : 'text-[0.9375rem] text-danger'}>{s ? HOW[s.how] : 'Not decided'}{s?.how === 'invite' && a.inviteBy.length ? ` by ${names(a.inviteBy)}` : ''}</span>
            </li>
          );
        })}
      </ul>
      <ul className="space-y-1.5 text-meta text-muted-foreground">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}

function fieldType(b: Brief, f: BriefField) {
  if (f.type === 'relation') return <span>→ {recordLabel(b, f.relation?.to ?? '?')}{f.relation?.many && <span className="text-muted-foreground"> (many)</span>}</span>;
  if (f.type === 'enum') return <span><span className="studio-num text-sm text-muted-foreground">one of </span>{f.options?.length ? f.options.join(' · ') : <span className="text-faint">no options yet</span>}</span>;
  return <span className="studio-num text-sm">{f.type}</span>;
}

export function RecordsView({ b }: { b: Brief }) {
  return (
    <div className="space-y-10">
      {b.records.map((r) => (
        <article key={r.key} className="space-y-3">
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="studio-display text-[1.25rem] leading-tight">{r.label}</h3>
            <span className="studio-num text-[0.6875rem] text-faint">{r.key}</span>
            {r.ownedBy && <span className="text-meta text-muted-foreground">· each {roleLabel(b, r.ownedBy).toLowerCase()} sees their own</span>}
          </header>
          {r.description && <p className="max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">{r.description}</p>}
          {r.fields.length ? (
            <Table head={['Field', 'Type', 'Required', 'Notes']} cols={['28%', '42%', '12%', '18%']}>
              {r.fields.map((f) => (
                <tr key={f.key}>
                  <td><div>{f.label}</div><div className="studio-num text-[0.6875rem] text-faint">{f.key}</div></td>
                  <td className="max-w-[22rem]">{fieldType(b, f)}</td>
                  <td>{f.required ? <Check className="size-3.5 text-foreground" aria-label="Required" /> : <span className="text-faint">—</span>}</td>
                  <td className="text-muted-foreground">{f.notes ?? ''}</td>
                </tr>
              ))}
            </Table>
          ) : <p className="text-meta text-faint">No fields yet.</p>}
        </article>
      ))}
    </div>
  );
}

/** States in order as small labelled marks joined by hairline arrows; final states are ringed. */
function StateRow({ l }: { l: BriefLifecycle }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label="States">
      {l.states.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          {i > 0 && <ArrowRight className="size-3 text-faint" aria-hidden />}
          <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm', s.final ? 'border-foreground/60 text-foreground' : 'border-border-strong text-foreground/85')}>
            {s.final && <span className="size-1.5 rounded-full bg-foreground" aria-hidden />}
            {s.label}
            {s.final && <span className="sr-only">(final)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function LifecyclesView({ b }: { b: Brief }) {
  return (
    <div className="space-y-10">
      {b.lifecycles.map((l) => (
        <article key={l.record} className="space-y-4">
          <h3 className="studio-display text-[1.25rem] leading-tight">{recordLabel(b, l.record)}</h3>
          <StateRow l={l} />
          {l.moves.length > 0 && (
            <Table head={['Move', 'From → to', 'Who', 'Guard']} cols={['20%', '30%', '25%', '25%']}>
              {l.moves.map((m) => {
                const st = (k: string) => l.states.find((s) => s.key === k)?.label ?? k;
                return (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    <td className="text-muted-foreground">{m.from.map(st).join(', ') || 'start'} <span className="text-faint">→</span> <span className="text-foreground">{st(m.to)}</span></td>
                    <td>{roles(b, m.roles)}</td>
                    <td className="text-muted-foreground">{m.guard ?? (m.needsNote ? 'A note is required' : '—')}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </article>
      ))}
    </div>
  );
}

const KIND_LABEL: Record<(typeof RULE_KINDS)[number], string> = { validation: 'Must hold', permission: 'Who can see and do what', computation: 'Calculated', automation: 'Happens on its own' };

export function RulesView({ b }: { b: Brief }) {
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {RULE_KINDS.filter((k) => b.rules.some((r) => r.kind === k)).map((k) => (
        <div key={k} className="space-y-2">
          <Eyebrow>{KIND_LABEL[k]}</Eyebrow>
          <ul className="space-y-2.5">
            {b.rules.filter((r) => r.kind === k).map((r, i) => (
              <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] leading-relaxed">{r.text}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ScreensView({ b }: { b: Brief }) {
  return (
    <Table head={['Screen', 'Kind', 'Who', 'Purpose']} cols={['22%', '14%', '28%', '36%']}>
      {b.screens.map((s) => (
        <tr key={s.key}>
          <td>{s.title}</td>
          <td className="studio-num text-sm text-muted-foreground">{s.kind}</td>
          <td>{roles(b, s.roles)}</td>
          <td className="text-muted-foreground">{s.purpose}</td>
        </tr>
      ))}
    </Table>
  );
}

/** The UI components the person asked for: what each is, in their words, and where it goes. */
export function ComponentsView({ b }: { b: Brief }) {
  const label = (id: string) => (COMPONENTS as Record<string, { label: string }>)[id]?.label ?? id;
  const screen = (k?: string) => (k ? b.screens.find((s) => s.key === k)?.title ?? k : '—');
  const record = (k?: string, f?: string) => {
    const r = k ? b.records.find((x) => x.key === k) : undefined;
    const fl = f ? r?.fields.find((x) => x.key === f)?.label ?? f : undefined;
    return r ? `${r.label}${fl ? ` · ${fl}` : ''}` : '—';
  };
  return (
    <Table head={['Component', 'In their words', 'Screen', 'Works on']} cols={['22%', '38%', '20%', '20%']}>
      {b.components.map((c, i) => (
        <tr key={i}>
          <td className="first-letter:uppercase">{label(c.id)}</td>
          <td className="text-muted-foreground">{c.ask}</td>
          <td>{screen(c.screen)}</td>
          <td className="text-muted-foreground">{record(c.record, c.field)}</td>
        </tr>
      ))}
    </Table>
  );
}

/** An optional part the interview decided this app doesn't need. */
function NotNeeded({ what }: { what: string }) {
  return <p className="border-y border-border py-3.5 text-[0.9375rem] text-muted-foreground">Studio decided this app doesn’t need {what}. Add one if it should.</p>;
}

export function NotificationsView({ b }: { b: Brief }) {
  if (!b.notifications.length && (b.notNeeded ?? []).includes('notifications')) return <NotNeeded what="any alerts" />;
  return (
    <Table head={['When', 'Who hears']}>
      {b.notifications.map((n, i) => (
        <tr key={i}><td>{n.when}</td><td className="text-muted-foreground">{n.to}</td></tr>
      ))}
    </Table>
  );
}

export function ReportsView({ b }: { b: Brief }) {
  if (!b.reports.length && (b.notNeeded ?? []).includes('reports')) return <NotNeeded what="any reports" />;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {b.reports.map((r, i) => (
        <li key={i} className="grid gap-1 py-3.5 sm:grid-cols-[14rem_1fr_auto] sm:gap-6">
          <span className="studio-display text-[1.125rem] leading-snug">{r.title}</span>
          <span className="text-[0.9375rem] text-muted-foreground">{r.measures || '—'}</span>
          <span className="text-meta text-muted-foreground">{roles(b, r.roles)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Before the Spec stage: what Studio will design, never empty boxes. */
function PendingLook({ designing = false }: { designing?: boolean }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        {['Canvas', 'Ink', 'Accent'].map((name, i) => (
          <div key={name} className="min-w-0">
            <div className="relative h-20 overflow-hidden rounded-md border border-dashed border-border-strong bg-muted/40" aria-hidden>
              <div className="build-shimmer absolute inset-0" style={{ animationDelay: `${i * 400}ms` }} />
            </div>
            <div className="mt-2 text-sm">{name}</div>
            <div className="text-[0.6875rem] text-muted-foreground">{designing ? 'Designing your look…' : 'Chosen with the spec'}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-6 border-y border-border py-6 sm:grid-cols-2">
        <div>
          <Eyebrow>Headings · chosen with the spec</Eyebrow>
          <p className="studio-display mt-2 text-[2.25rem] leading-none text-muted-foreground">Aa Bb Qq</p>
        </div>
        <div>
          <Eyebrow>Body · chosen with the spec</Eyebrow>
          <p className="mt-2 text-[2.25rem] leading-none tracking-tight text-muted-foreground">Aa Bb Qq</p>
        </div>
      </div>
      <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Studio designs an original look in the Spec stage, beside the data model — colours, type and shape, never a template — and you review it there before anything is built. Have something in mind? Use Edit.
      </p>
    </div>
  );
}

/** The look the person described, before it is built. */
function PersonLook({ b }: { b: Brief }) {
  const d = b.design;
  return (
    <div className="space-y-8">
      <div className="flex gap-3">
        <Swatch name="Canvas" hex={d.palette.canvas} />
        <Swatch name="Ink" hex={d.palette.ink} />
        <Swatch name="Accent" hex={d.palette.accent} />
      </div>
      <div className="grid gap-6 border-y border-border py-6 sm:grid-cols-2">
        <div>
          <Eyebrow>Headings · {d.typeface.heading || 'Studio picks'}</Eyebrow>
          <p className="studio-display mt-2 text-[2.25rem] leading-none">Aa Bb Qq</p>
          <p className="studio-display mt-2 text-[1.125rem] text-muted-foreground">{b.app.name || 'The app'}, set in the heading face</p>
        </div>
        <div>
          <Eyebrow>Body · {d.typeface.body || 'Studio picks'}</Eyebrow>
          <p className="mt-2 text-[2.25rem] leading-none tracking-tight">Aa Bb Qq</p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">Tables, forms and long reading text use the body face.</p>
        </div>
      </div>
      <Facts items={[['Density', d.density], ['Corners', d.corners], ['Dark mode', d.darkMode ? 'yes' : 'no'], ...(d.avoid ? ([['Not like', d.avoid]] as [string, string][]) : [])]} />
      <p className="text-meta text-faint">Font names are what the generated app will use; here they’re shown in Studio’s own faces.</p>
    </div>
  );
}

/** `look`: the app's look as built now (from its manifest), once there is one. */
/**
 * `look`: the spec's look once there is a spec, else the one designed for this Brief when its interview finished.
 * `designing`: that look is being made right now.
 */
export function DesignView({ b, look, designing = false }: { b: Brief; look?: DesignTokens | null; designing?: boolean }) {
  const d = b.design;
  const own = !look && b.look ? (b.look.tokens as DesignTokens) : null;
  const shown = look ?? own;
  const source = b.look?.direction.source;
  // the Brief's look was made for an earlier version of it: the job already at it, or Approve, makes it again
  const stale = !!own && !!b.look && b.look.key !== lookKey(b);
  const caption = own
    ? stale
      ? designing ? 'Updating the look for your latest answers…' : 'Made for an earlier version of this brief'
      : source?.kind === 'reused' ? 'A saved design, made this business’s own' : d.fromPerson ? 'Your look, as Studio designed it' : 'Designed by Studio for this brief'
    : d.fromPerson ? 'Your look, as Studio designed it' : 'Designed by Studio in the Spec stage';
  const note = own
    ? stale
      ? designing
        ? 'Studio is making the look again in the background, from the brief as it is now. You can approve at any time: the build waits for it.'
        : 'The brief changed after this look was made. Approving makes it again from the brief as it is now, before the build uses it.'
      : `${source?.text ? `${source.text} ` : ''}Ready for Approve: the build takes it as it is. Describe the look you want with Edit to have it made again.`
    : 'Approved: every page of the app is built in it. Try another look on the Build tab, or describe the look you want with Edit.';
  return (
    <div className="space-y-8">
      {d.direction && <p className="studio-display max-w-[48ch] text-[1.25rem] leading-[1.4] text-pretty">{d.direction}</p>}
      {shown ? (
        <LookView
          look={shown}
          appName={b.app.name}
          caption={caption}
          note={note}
          fallback={{ density: d.density, corners: d.corners }}
        />
      ) : d.fromPerson ? <PersonLook b={b} /> : <PendingLook designing={designing} />}
    </div>
  );
}

/** `preparing`: the demo rows are being made for this Brief right now (with its look). */
export function DemoView({ b, preparing = false }: { b: Brief; preparing?: boolean }) {
  const seed = b.demo.seed;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {b.demo.personas.map((p, i) => (
          <article key={i} className="rounded-lg border border-border bg-card p-4">
            <Eyebrow>{roleLabel(b, p.role)}</Eyebrow>
            <h3 className="studio-display mt-1.5 text-[1.25rem] leading-tight">{p.name}</h3>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">{p.story}</p>
          </article>
        ))}
      </div>
      <p className="text-meta text-muted-foreground">Volume: <span className="text-foreground">{b.demo.volume}</span> — about a month of believable activity.</p>
      {seed ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Eyebrow>The demo data · ready for Approve</Eyebrow>
            <span className="studio-num text-meta text-muted-foreground">{seed.rows} rows · {seed.people} people</span>
          </div>
          <p className="text-[0.875rem] text-muted-foreground">
            {Object.entries(seed.counts).map(([table, n]) => `${table} ${n}`).join(' · ')}
          </p>
          {seed.logins.length > 0 && (
            <ul className="space-y-1 text-[0.875rem]">
              {seed.logins.map((u) => (
                <li key={u.email} className="flex flex-wrap gap-x-3">
                  <span className="text-foreground">{[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email}</span>
                  <span className="text-muted-foreground">{u.role.toLowerCase().replace(/_/g, ' ')}</span>
                  <span className="studio-num text-muted-foreground">{u.email} / {u.password}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-meta text-muted-foreground">Approve loads these rows into the app’s database as they are.</p>
        </div>
      ) : preparing ? (
        <p className="text-meta text-muted-foreground">Preparing your demo data…</p>
      ) : null}
      {b.demo.names && Object.keys(b.demo.names).length > 0 && (
        <div className="space-y-3">
          <Eyebrow>The demo records, in your words</Eyebrow>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(b.demo.names).map(([record, fields]) => (
              <article key={record} className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-medium">{b.records.find((r) => r.key === record)?.label ?? record}</h3>
                {Object.entries(fields).map(([field, values]) => (
                  <p key={field} className="mt-1.5 text-[0.875rem] leading-relaxed text-muted-foreground">
                    <span className="text-foreground">{b.records.find((r) => r.key === record)?.fields.find((f) => f.key === field)?.label ?? field}:</span>{' '}
                    {values.slice(0, 6).join(' · ')}{values.length > 6 ? ` · +${values.length - 6} more` : ''}
                  </p>
                ))}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
