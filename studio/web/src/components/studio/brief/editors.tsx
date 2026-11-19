'use client';

/**
 * Editors for each Brief section. Each works on a draft copy of the whole Brief through `set`,
 * which clones before mutating, so the section can simply assign into it.
 */
import { COMPONENT_IDS, FIELD_TYPES, publicSiteOf, RULE_KINDS, SCREEN_KINDS, type Brief, type PublicSite } from 'studio-shared';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Eyebrow } from '../primitives';
import { AddButton, EditRow, Field, camel, csv } from './section';

type Set = (fn: (d: Brief) => void) => void;
type P = { d: Brief; set: Set };

function Sel({ value, options, onChange, label }: { value: string; options: readonly string[] | { value: string; label: string }[]; onChange: (v: string) => void; label: string }) {
  const items = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-full bg-card" aria-label={label}><SelectValue placeholder="Choose…" /></SelectTrigger>
      <SelectContent>{items.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

const inp = 'h-9 bg-card';
const roleOpts = (d: Brief) => d.roles.map((r) => ({ value: r.key, label: r.label }));

export function OverviewEdit({ d, set }: P) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><Input className={inp} value={d.app.name} onChange={(e) => set((x) => { x.app.name = e.target.value; })} /></Field>
      <Field label="Audience"><Input className={inp} value={d.app.audience} onChange={(e) => set((x) => { x.app.audience = e.target.value; })} /></Field>
      <Field label="Before sign-in" className="sm:col-span-2">
        <Sel
          label="What people see before they sign in"
          value={publicSiteOf(d)}
          options={[
            { value: 'none', label: 'Nothing: open on the sign-in page' },
            { value: 'pages', label: 'Only the public pages I named (no website)' },
            { value: 'site', label: 'A website with a home page' },
          ]}
          onChange={(v) => set((x) => { x.app.publicSite = v as PublicSite; })}
        />
      </Field>
      <Field label="One-liner" className="sm:col-span-2"><Textarea rows={2} className="bg-card" value={d.app.oneLiner} onChange={(e) => set((x) => { x.app.oneLiner = e.target.value; })} /></Field>
      <Field label="Industry"><Input className={inp} value={d.context.industry} onChange={(e) => set((x) => { x.context.industry = e.target.value; })} /></Field>
      <Field label="Scale"><Input className={inp} value={d.context.scale} onChange={(e) => set((x) => { x.context.scale = e.target.value; })} /></Field>
      <Field label="How it works today" className="sm:col-span-2"><Textarea rows={2} className="bg-card" value={d.context.today} onChange={(e) => set((x) => { x.context.today = e.target.value; })} /></Field>
      <Field label="Goals" className="sm:col-span-2"><Textarea rows={2} className="bg-card" value={d.context.goals} onChange={(e) => set((x) => { x.context.goals = e.target.value; })} /></Field>
      <div className="grid grid-cols-3 gap-3 sm:col-span-2">
        <Field label="Locale"><Input className={`${inp} studio-num`} value={d.app.locale} onChange={(e) => set((x) => { x.app.locale = e.target.value; })} /></Field>
        <Field label="Currency"><Input className={`${inp} studio-num`} value={d.app.currency} onChange={(e) => set((x) => { x.app.currency = e.target.value.toUpperCase(); })} /></Field>
        <Field label="Timezone"><Input className={`${inp} studio-num`} value={d.app.timezone} onChange={(e) => set((x) => { x.app.timezone = e.target.value; })} /></Field>
      </div>
    </div>
  );
}

export function RolesEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.roles.map((r, i) => (
        <EditRow key={i} label={r.label || 'role'} onRemove={() => set((x) => { x.roles.splice(i, 1); })}>
          <Field label="Role"><Input className={inp} value={r.label} onChange={(e) => set((x) => { x.roles[i].label = e.target.value; })} /></Field>
          <Field label="What they do"><Input className={inp} value={r.description} onChange={(e) => set((x) => { x.roles[i].description = e.target.value; })} /></Field>
          <Field label="Staff"><span className="flex h-9 items-center"><Switch checked={r.staff} onCheckedChange={(v) => set((x) => { x.roles[i].staff = v; })} aria-label="Staff" /></span></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.roles.push({ key: `role${x.roles.length + 1}`, label: '', description: '', staff: true }); })}>Add a role</AddButton>
    </div>
  );
}

export function RecordsEdit({ d, set }: P) {
  return (
    <div className="space-y-8">
      {d.records.map((r, i) => (
        <div key={i} className="space-y-4 rounded-lg border border-border p-4">
          <EditRow label={r.label || 'record'} onRemove={() => set((x) => { x.records.splice(i, 1); })}>
            <Field label="Record"><Input className={inp} value={r.label} onChange={(e) => set((x) => { x.records[i].label = e.target.value; })} /></Field>
            <Field label="Description"><Input className={inp} value={r.description} onChange={(e) => set((x) => { x.records[i].description = e.target.value; })} /></Field>
          </EditRow>
          <div className="space-y-3 pl-0 sm:pl-4">
            <Eyebrow>Fields</Eyebrow>
            {r.fields.map((f, j) => (
              <EditRow key={j} label={f.label || 'field'} onRemove={() => set((x) => { x.records[i].fields.splice(j, 1); })}>
                <Field label="Label"><Input className={inp} value={f.label} onChange={(e) => set((x) => { const fl = x.records[i].fields[j]; fl.label = e.target.value; if (!fl.key || fl.key.startsWith('field')) fl.key = camel(e.target.value); })} /></Field>
                <Field label="Key"><Input className={`${inp} studio-num`} value={f.key} onChange={(e) => set((x) => { x.records[i].fields[j].key = e.target.value; })} /></Field>
                <Field label="Type">
                  <Sel label="Type" value={f.type} options={FIELD_TYPES} onChange={(v) => set((x) => {
                    const fl = x.records[i].fields[j];
                    fl.type = v as typeof fl.type;
                    if (v === 'relation' && !fl.relation) fl.relation = { to: x.records.find((o) => o.key !== x.records[i].key)?.key ?? x.records[i].key, many: false };
                  })} />
                </Field>
                {f.type === 'relation' ? (
                  <Field label="Links to"><Sel label="Links to" value={f.relation?.to ?? ''} options={d.records.map((o) => ({ value: o.key, label: o.label }))} onChange={(v) => set((x) => { x.records[i].fields[j].relation = { to: v, many: false }; })} /></Field>
                ) : f.type === 'enum' ? (
                  <Field label="Options (comma-separated)"><Input className={inp} value={(f.options ?? []).join(', ')} onChange={(e) => set((x) => { x.records[i].fields[j].options = csv(e.target.value); })} /></Field>
                ) : (
                  <Field label="Required"><span className="flex h-9 items-center"><Switch checked={f.required} onCheckedChange={(v) => set((x) => { x.records[i].fields[j].required = v; })} aria-label="Required" /></span></Field>
                )}
              </EditRow>
            ))}
            <AddButton onClick={() => set((x) => { x.records[i].fields.push({ key: `field${x.records[i].fields.length + 1}`, label: '', type: 'text', required: false }); })}>Add a field</AddButton>
          </div>
        </div>
      ))}
      <AddButton onClick={() => set((x) => { x.records.push({ key: `record${x.records.length + 1}`, label: '', description: '', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] }); })}>Add a record</AddButton>
    </div>
  );
}

export function LifecyclesEdit({ d, set }: P) {
  return (
    <div className="space-y-8">
      {d.lifecycles.map((l, i) => (
        <div key={i} className="space-y-4 rounded-lg border border-border p-4">
          <EditRow label="lifecycle" onRemove={() => set((x) => { x.lifecycles.splice(i, 1); })}>
            <Field label="For record"><Sel label="Record" value={l.record} options={d.records.map((r) => ({ value: r.key, label: r.label }))} onChange={(v) => set((x) => { x.lifecycles[i].record = v; })} /></Field>
          </EditRow>
          <div className="space-y-3">
            <Eyebrow>States, in order</Eyebrow>
            {l.states.map((s, j) => (
              <EditRow key={j} label={s.label || 'state'} onRemove={() => set((x) => { x.lifecycles[i].states.splice(j, 1); })}>
                <Field label="State"><Input className={inp} value={s.label} onChange={(e) => set((x) => { const st = x.lifecycles[i].states[j]; st.label = e.target.value; st.key = e.target.value.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || st.key; })} /></Field>
                <Field label="Final"><span className="flex h-9 items-center"><Switch checked={!!s.final} onCheckedChange={(v) => set((x) => { x.lifecycles[i].states[j].final = v; })} aria-label="Final state" /></span></Field>
              </EditRow>
            ))}
            <AddButton onClick={() => set((x) => { x.lifecycles[i].states.push({ key: `STATE_${x.lifecycles[i].states.length + 1}`, label: '' }); })}>Add a state</AddButton>
          </div>
          <div className="space-y-3">
            <Eyebrow>Moves</Eyebrow>
            {l.moves.map((m, j) => (
              <EditRow key={j} label={m.label || 'move'} onRemove={() => set((x) => { x.lifecycles[i].moves.splice(j, 1); })}>
                <Field label="Move"><Input className={inp} value={m.label} onChange={(e) => set((x) => { const mv = x.lifecycles[i].moves[j]; mv.label = e.target.value; mv.key = camel(e.target.value); })} /></Field>
                <Field label="From"><Sel label="From" value={m.from[0] ?? ''} options={l.states.map((s) => ({ value: s.key, label: s.label }))} onChange={(v) => set((x) => { x.lifecycles[i].moves[j].from = [v]; })} /></Field>
                <Field label="To"><Sel label="To" value={m.to} options={l.states.map((s) => ({ value: s.key, label: s.label }))} onChange={(v) => set((x) => { x.lifecycles[i].moves[j].to = v; })} /></Field>
                <Field label="Who (keys)"><Input className={`${inp} studio-num`} value={m.roles.join(', ')} onChange={(e) => set((x) => { x.lifecycles[i].moves[j].roles = csv(e.target.value); })} /></Field>
              </EditRow>
            ))}
            <AddButton onClick={() => set((x) => { const lc = x.lifecycles[i]; lc.moves.push({ key: `move${lc.moves.length + 1}`, label: '', from: lc.states[0] ? [lc.states[0].key] : [], to: lc.states[1]?.key ?? lc.states[0]?.key ?? '', roles: x.roles.map((r) => r.key) }); })}>Add a move</AddButton>
          </div>
        </div>
      ))}
      {d.records.length > 0 && (
        <AddButton onClick={() => set((x) => { const rec = x.records.find((r) => !x.lifecycles.some((l) => l.record === r.key)) ?? x.records[0]; x.lifecycles.push({ record: rec.key, states: [{ key: 'OPEN', label: 'Open' }, { key: 'DONE', label: 'Done', final: true }], moves: [{ key: 'finish', label: 'Finish', from: ['OPEN'], to: 'DONE', roles: x.roles.map((r) => r.key) }] }); })}>Add a lifecycle</AddButton>
      )}
    </div>
  );
}

export function RulesEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.rules.map((r, i) => (
        <EditRow key={i} label="rule" onRemove={() => set((x) => { x.rules.splice(i, 1); })}>
          <Field label="Rule" className="sm:col-span-2"><Input className={inp} value={r.text} onChange={(e) => set((x) => { x.rules[i].text = e.target.value; })} /></Field>
          <Field label="Kind"><Sel label="Kind" value={r.kind} options={RULE_KINDS} onChange={(v) => set((x) => { x.rules[i].kind = v as (typeof RULE_KINDS)[number]; })} /></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.rules.push({ text: '', kind: 'validation' }); })}>Add a rule</AddButton>
    </div>
  );
}

export function ScreensEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.screens.map((s, i) => (
        <EditRow key={i} label={s.title || 'screen'} onRemove={() => set((x) => { x.screens.splice(i, 1); })}>
          <Field label="Screen"><Input className={inp} value={s.title} onChange={(e) => set((x) => { x.screens[i].title = e.target.value; })} /></Field>
          <Field label="Kind"><Sel label="Kind" value={s.kind} options={SCREEN_KINDS} onChange={(v) => set((x) => { x.screens[i].kind = v as (typeof SCREEN_KINDS)[number]; })} /></Field>
          <Field label="Who (keys)"><Input className={`${inp} studio-num`} value={s.roles.join(', ')} onChange={(e) => set((x) => { x.screens[i].roles = csv(e.target.value); })} /></Field>
          <Field label="Purpose"><Input className={inp} value={s.purpose} onChange={(e) => set((x) => { x.screens[i].purpose = e.target.value; })} /></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.screens.push({ key: `screen${x.screens.length + 1}`, title: '', roles: x.roles.slice(0, 1).map((r) => r.key), purpose: '', kind: 'list' }); })}>Add a screen</AddButton>
    </div>
  );
}

export function ComponentsEdit({ d, set }: P) {
  const ids = [...COMPONENT_IDS, 'other'];
  return (
    <div className="space-y-3">
      {d.components.map((c, i) => (
        <EditRow key={i} label={c.id} onRemove={() => set((x) => { x.components.splice(i, 1); })}>
          <Field label="Component"><Sel label="Component" value={c.id} options={ids} onChange={(v) => set((x) => { x.components[i].id = v; })} /></Field>
          <Field label="In their words"><Input className={inp} value={c.ask} onChange={(e) => set((x) => { x.components[i].ask = e.target.value; })} /></Field>
          <Field label="Screen (key)"><Input className={`${inp} studio-num`} value={c.screen ?? ''} onChange={(e) => set((x) => { x.components[i].screen = e.target.value || undefined; })} /></Field>
          <Field label="Record.field (keys)"><Input className={`${inp} studio-num`} value={[c.record, c.field].filter(Boolean).join('.')} onChange={(e) => set((x) => { const [r, f] = e.target.value.split('.'); x.components[i].record = r || undefined; x.components[i].field = f || undefined; })} /></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.components.push({ id: 'other', ask: '', roles: [] }); })}>Add a component</AddButton>
    </div>
  );
}

/** Pick any of the brief's roles: a row of toggles. */
function RolePicks({ d, value, onChange, label }: { d: Brief; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {d.roles.map((r) => {
        const on = value.includes(r.key);
        return (
          <button key={r.key} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((k) => k !== r.key) : [...value, r.key])}
            className={`rounded-full border px-2.5 py-1 text-meta transition-colors ${on ? 'border-foreground/60 bg-card-raised text-foreground' : 'border-border text-muted-foreground hover:border-border-strong'}`}>
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

const HOW_OPTS = [{ value: 'self', label: 'Signs up themselves' }, { value: 'invite', label: 'Invited' }, { value: 'created', label: 'Account from the start' }];

/** Sign-in and accounts: how each role gets in, who invites and manages accounts, and the account features. */
export function AccessEdit({ d, set }: P) {
  const a = d.access;
  const toggle = (k: 'reset' | 'verifyEmail' | 'magicLink' | 'closeAccount', label: string) => (
    <Field label={label}><span className="flex h-9 items-center"><Switch checked={a[k]} onCheckedChange={(v) => set((x) => { x.access[k] = v; })} aria-label={label} /></span></Field>
  );
  const single = d.roles.length === 1;
  return (
    <div className="mt-8 space-y-4">
      <Eyebrow>Sign-in and accounts</Eyebrow>
      <Field label="Sign-in">
        <Sel
          label="Sign-in"
          value={a.signIn}
          options={[{ value: 'accounts', label: 'People sign in' }, ...(single || a.signIn === 'none' ? [{ value: 'none', label: 'No sign-in: opens straight away' }] : [])]}
          onChange={(v) => set((x) => {
            x.access.signIn = v as 'accounts' | 'none';
            // no sign-in: the one person has their account from the start, and nobody invites or signs up
            if (v === 'none') { x.access.signUp = x.roles.slice(0, 1).map((r) => ({ role: r.key, how: 'created' as const })); x.access.inviteBy = []; x.access.manageAccountsBy = []; }
          })}
        />
      </Field>
      {a.signIn === 'none' ? null : <>
      {d.roles.map((r) => (
        <Field key={r.key} label={r.label}>
          <Sel label={`How ${r.label} gets an account`} value={a.signUp.find((s) => s.role === r.key)?.how ?? ''} options={HOW_OPTS}
            onChange={(v) => set((x) => { x.access.signUp = [...x.access.signUp.filter((s) => s.role !== r.key), { role: r.key, how: v as 'self' | 'invite' | 'created' }]; })} />
        </Field>
      ))}
      <Field label="Who can invite people"><RolePicks d={d} label="Who can invite" value={a.inviteBy} onChange={(v) => set((x) => { x.access.inviteBy = v; })} /></Field>
      <Field label="Who looks after accounts"><RolePicks d={d} label="Who manages accounts" value={a.manageAccountsBy} onChange={(v) => set((x) => { x.access.manageAccountsBy = v; })} /></Field>
      <Field label="Two-step sign-in">
        <Sel label="Two-step sign-in" value={a.twoFactor} options={[{ value: 'off', label: 'Off' }, { value: 'offered', label: 'Offered' }, { value: 'required', label: 'Required for some' }]} onChange={(v) => set((x) => { x.access.twoFactor = v as 'off' | 'offered' | 'required'; })} />
      </Field>
      {a.twoFactor === 'required' && <Field label="Required for"><RolePicks d={d} label="Two-step sign-in required for" value={a.requireFor} onChange={(v) => set((x) => { x.access.requireFor = v; })} /></Field>}
      <div className="grid gap-3 sm:grid-cols-2">
        {toggle('reset', 'Password reset by email')}
        {toggle('verifyEmail', 'Sign-ups confirm their email')}
        {toggle('magicLink', 'Sign in with a link by email')}
        {toggle('closeAccount', 'People can close their account')}
      </div>
      </>}
    </div>
  );
}

export function NotificationsEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.notifications.map((n, i) => (
        <EditRow key={i} label="notification" onRemove={() => set((x) => { x.notifications.splice(i, 1); })}>
          <Field label="When"><Input className={inp} value={n.when} onChange={(e) => set((x) => { x.notifications[i].when = e.target.value; })} /></Field>
          <Field label="Who hears"><Input className={inp} value={n.to} onChange={(e) => set((x) => { x.notifications[i].to = e.target.value; })} /></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.notifications.push({ when: '', to: '' }); })}>Add a notification</AddButton>
    </div>
  );
}

export function ReportsEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.reports.map((r, i) => (
        <EditRow key={i} label={r.title || 'report'} onRemove={() => set((x) => { x.reports.splice(i, 1); })}>
          <Field label="Report"><Input className={inp} value={r.title} onChange={(e) => set((x) => { x.reports[i].title = e.target.value; })} /></Field>
          <Field label="Measures"><Input className={inp} value={r.measures} onChange={(e) => set((x) => { x.reports[i].measures = e.target.value; })} /></Field>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { x.reports.push({ title: '', measures: '', roles: x.roles.filter((r) => r.staff).slice(0, 1).map((r) => r.key) }); })}>Add a report</AddButton>
    </div>
  );
}

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <Field label={label}>
      <span className="flex items-center gap-2">
        <input type="color" value={valid ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-10 shrink-0 cursor-pointer rounded-md border border-border bg-card p-1" aria-label={`${label} colour`} />
        <Input className={`${inp} studio-num uppercase`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="#RRGGBB" />
      </span>
    </Field>
  );
}

export function DesignEdit({ d, set }: P) {
  const g = d.design;
  return (
    <div className="space-y-5">
      <Field label="Direction"><Textarea rows={2} className="bg-card" value={g.direction} onChange={(e) => set((x) => { x.design.direction = e.target.value; })} placeholder="Calm and focused: light canvas, one confident accent…" /></Field>
      <Field label="What it must not look like (optional)" hint="A competitor, or a style you are tired of. Studio keeps away from it."><Textarea rows={2} className="bg-card" value={g.avoid} onChange={(e) => set((x) => { x.design.avoid = e.target.value; })} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Colour label="Canvas" value={g.palette.canvas} onChange={(v) => set((x) => { x.design.palette.canvas = v; })} />
        <Colour label="Ink" value={g.palette.ink} onChange={(v) => set((x) => { x.design.palette.ink = v; })} />
        <Colour label="Accent" value={g.palette.accent} onChange={(v) => set((x) => { x.design.palette.accent = v; })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Heading face"><Input className={inp} value={g.typeface.heading} onChange={(e) => set((x) => { x.design.typeface.heading = e.target.value; })} placeholder="Fraunces" /></Field>
        <Field label="Body face"><Input className={inp} value={g.typeface.body} onChange={(e) => set((x) => { x.design.typeface.body = e.target.value; })} placeholder="Inter" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Density"><Sel label="Density" value={g.density} options={['compact', 'comfortable']} onChange={(v) => set((x) => { x.design.density = v as typeof g.density; })} /></Field>
        <Field label="Corners"><Sel label="Corners" value={g.corners} options={['sharp', 'rounded', 'pill']} onChange={(v) => set((x) => { x.design.corners = v as typeof g.corners; })} /></Field>
        <Field label="Dark mode"><span className="flex h-9 items-center"><Switch checked={g.darkMode} onCheckedChange={(v) => set((x) => { x.design.darkMode = v; })} aria-label="Dark mode" /></span></Field>
      </div>
    </div>
  );
}

export function DemoEdit({ d, set }: P) {
  return (
    <div className="space-y-3">
      {d.demo.personas.map((p, i) => (
        <EditRow key={i} label={p.name || 'person'} onRemove={() => set((x) => { x.demo.personas.splice(i, 1); })}>
          <Field label="Name"><Input className={inp} value={p.name} onChange={(e) => set((x) => { x.demo.personas[i].name = e.target.value; })} /></Field>
          <Field label="Role"><Sel label="Role" value={p.role} options={roleOpts(d)} onChange={(v) => set((x) => { x.demo.personas[i].role = v; })} /></Field>
          <Field label="Their story"><Input className={inp} value={p.story} onChange={(e) => set((x) => { x.demo.personas[i].story = e.target.value; })} /></Field>
        </EditRow>
      ))}
      {d.roles.length > 0 && <AddButton onClick={() => set((x) => { x.demo.personas.push({ name: '', role: x.roles[0].key, story: '' }); })}>Add a person</AddButton>}
      <div className="max-w-xs pt-2">
        <Field label="How much demo data"><Sel label="Volume" value={d.demo.volume} options={['small', 'medium', 'large']} onChange={(v) => set((x) => { x.demo.volume = v as typeof d.demo.volume; })} /></Field>
      </div>
    </div>
  );
}

/**
 * Make keys valid before saving: new roles and records get a key from their label, and every key is
 * camelCase, which the Brief schema requires.
 */
export function normaliseKeys(b: Brief): Brief {
  const out = structuredClone(b);
  const fix = (k: string, label: string, auto: RegExp) => (auto.test(k) && label ? camel(label) : /^[a-z][a-zA-Z0-9]*$/.test(k) ? k : camel(k || label));
  const roleMap = new Map<string, string>();
  out.roles.forEach((r) => { const k = fix(r.key, r.label, /^role\d+$/); roleMap.set(r.key, k); r.key = k; });
  const recMap = new Map<string, string>();
  out.records.forEach((r) => {
    const k = fix(r.key, r.label, /^record\d+$/); recMap.set(r.key, k); r.key = k;
    r.fields.forEach((f) => { f.key = fix(f.key, f.label, /^field\d+$/); });
  });
  const role = (k: string) => roleMap.get(k) ?? k;
  const rec = (k: string) => recMap.get(k) ?? k;
  out.records.forEach((r) => { if (r.ownedBy) r.ownedBy = role(r.ownedBy); r.fields.forEach((f) => { if (f.relation) f.relation.to = rec(f.relation.to); }); });
  out.lifecycles.forEach((l) => { l.record = rec(l.record); l.moves.forEach((m) => { m.key = fix(m.key, m.label, /^move\d+$/); m.roles = m.roles.map(role); }); });
  out.screens.forEach((s) => { s.key = fix(s.key, s.title, /^screen\d+$/); s.roles = s.roles.map(role); });
  out.reports.forEach((r) => { r.roles = r.roles.map(role); });
  out.demo.personas.forEach((p) => { p.role = role(p.role); });
  // the skeleton's references follow a renamed role or record
  const roles = (ks?: string[]) => ks?.map(role);
  out.records.forEach((r) => {
    if (r.profileOf) r.profileOf = role(r.profileOf);
    if (r.access) r.access = { see: roles(r.access.see), create: roles(r.access.create), edit: roles(r.access.edit), delete: roles(r.access.delete) };
    r.fields.forEach((f) => { if (f.see) f.see = roles(f.see); if (f.edit) f.edit = roles(f.edit); });
  });
  out.lifecycles.forEach((l) => l.moves.forEach((m) => { if (m.creates) m.creates.record = rec(m.creates.record); if (m.notify) m.notify = m.notify.map(role); }));
  out.actions.forEach((a) => {
    a.roles = a.roles.map(role);
    if (a.notify) a.notify = a.notify.map(role);
    if (a.record) a.record = rec(a.record);
    if (a.creates) a.creates.record = rec(a.creates.record);
  });
  return out;
}
