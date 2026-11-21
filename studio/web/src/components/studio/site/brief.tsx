'use client';

/**
 * A website's Brief: eight sections that read as a document, each editable in place, its images, the lint panel
 * and "Approve and plan the site". The same rhythm as an app's Brief page, over the site Brief.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import {
  IMAGERY, MOTION_LEVELS, PROOF_KINDS, SITE_APPROVE_AT, SITE_DIMENSIONS, SITE_FIELD_TYPES, SITE_TYPES, siteLookKey, stylesOf,
  type SiteBrief, type SiteDimensionKey, type SiteForm,
} from 'studio-shared';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LintPanel } from '@/components/studio/brief/chrome';
import { AddButton, EditRow, Field, Table, camel } from '@/components/studio/brief/section';
import { Dots, EmptyNote, Eyebrow, Ghost, Meter, SectionHead, ago } from '@/components/studio/primitives';
import type { Job } from '@/lib/mock/studio/schemas';
import type { SiteView } from '@/lib/mock/studio/site/schemas';
import { keys, srcUrl, useAnotherSiteLook, useApproveBrief, useJobs, usePatchSiteBrief, useSite, useSiteBrief, type SiteBriefView } from '@/lib/studio/api';
import { familyOf, useSiteFonts } from './fonts';
import { cn } from '@/lib/utils';
import { AssetGrid, AssetImage } from './assets';
import { ExploreAgain } from './explore';
import { KitSummary, kitChange } from './kit';
import { OwnModels } from './own-models';
import { OwnVideos } from './own-videos';

type Set = (fn: (d: SiteBrief) => void) => void;
type P = { d: SiteBrief; set: Set };
const inp = 'h-9 bg-card';

export const SITE_SECTIONS: { id: string; title: string; dims: SiteDimensionKey[] }[] = [
  { id: 'overview', title: 'Overview', dims: ['purpose'] },
  { id: 'audience', title: 'Audience & voice', dims: ['audience', 'voice'] },
  { id: 'pages', title: 'Pages', dims: ['pages'] },
  { id: 'content', title: 'Content', dims: ['content'] },
  { id: 'contact', title: 'Contact & forms', dims: ['contact'] },
  { id: 'images', title: 'Images', dims: [] },
  { id: 'look', title: 'Look', dims: ['look'] },
  { id: 'motion', title: 'Motion', dims: ['motion'] },
];
/** A site started from a URL opens with where it came from. */
const SOURCE_SECTION: (typeof SITE_SECTIONS)[number] = { id: 'source', title: 'Source', dims: [] };
const SECTIONS_FROM_URL = [SOURCE_SECTION, ...SITE_SECTIONS];

function Sel({ value, options, onChange, label }: { value: string; options: readonly string[]; onChange: (v: string) => void; label: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-full bg-card capitalize" aria-label={label}><SelectValue placeholder="Choose…" /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o} value={o} className="capitalize">{o}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function Def({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-4 border-b border-border py-3 last:border-b-0 sm:grid-cols-[9rem_1fr]">
      <dt className="studio-eyebrow pt-0.5">{term}</dt>
      <dd className="min-w-0 text-[0.9375rem] leading-relaxed">{children || <span className="text-faint">—</span>}</dd>
    </div>
  );
}

/** One numbered section: a read view, and "Edit" for a small form over a draft of the whole brief. */
function SiteSection({ n, id, title, brief, editable, onSave, view, edit, empty, aside, fromUrl }: {
  n: number; id: string; title: string; brief: SiteBrief; editable: boolean; onSave: (next: SiteBrief) => Promise<void>;
  view: ReactNode; edit?: (draft: SiteBrief, set: Set) => ReactNode; empty?: boolean; aside?: ReactNode; fromUrl?: boolean;
}) {
  const [draft, setDraft] = useState<SiteBrief | null>(null);
  const [saving, setSaving] = useState(false);
  const set: Set = (fn) => setDraft((d) => { const next = structuredClone(d ?? brief); fn(next); return next; });
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try { await onSave(draft); setDraft(null); } catch (e) { toast.error(e instanceof Error ? e.message : 'That change couldn’t be saved'); } finally { setSaving(false); }
  };
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28">
      <SectionHead n={n} title={title} aside={
        <div className="flex items-center gap-4">
          {aside}
          {editable && edit && !draft && <button type="button" onClick={() => setDraft(structuredClone(brief))} className="text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">Edit<span className="sr-only"> {title}</span></button>}
        </div>
      } />
      <span id={`${id}-h`} className="sr-only">{title}</span>
      <div className="pt-5">
        {draft && edit ? (
          <div className="studio-rise space-y-5">
            {edit(draft, set)}
            <div className="flex items-center gap-3 border-t border-border pt-4">
              <button type="button" onClick={save} disabled={saving} className="inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
              <button type="button" onClick={() => setDraft(null)} disabled={saving} className="h-9 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Cancel</button>
            </div>
          </div>
        ) : empty ? (
          <p className="text-[0.9375rem] text-faint">{fromUrl ? `Not found on the site.${editable && edit ? ' Edit to add it.' : ''}` : `Not discussed yet.${editable && edit ? ' Edit to add it, or answer the interview.' : ''}`}</p>
        ) : view}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- views */

/** Where the site came from, what was asked, how Studio read it, and what it left out. */
function SourceView({ slug, s, reference, editable }: { slug: string; s: NonNullable<SiteBrief['source']>; reference: SiteView['reference']; editable: boolean }) {
  const router = useRouter();
  const [again, setAgain] = useState(false);
  return (
    <div className="space-y-6">
      <dl className="border-y border-border">
        <Def term="The site"><a href={s.url} target="_blank" rel="noreferrer noopener" className="studio-num text-sm break-all text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">{s.url}</a></Def>
        <Def term="You asked">{s.request || <span className="text-muted-foreground">No changes. Studio follows the site as it is.</span>}</Def>
        {s.changes.length > 0 && <Def term="How Studio read it"><ul className="space-y-1">{s.changes.map((c, i) => <li key={i} className="border-l border-border-strong pl-3">{c}</li>)}</ul></Def>}
        <Def term="The design">{s.design === 'new' ? 'A completely new design. Only the site’s information, logo and pictures come across.' : 'Follows the site, with your changes.'}</Def>
        <Def term="Permission">You confirmed you own this site or have permission to use its logo, photos and words.</Def>
      </dl>
      {!!reference?.pages.length && (
        <ul aria-label="Pages Studio read" className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {reference.pages.map((p) => (
            <li key={p.path} className="w-36 shrink-0 overflow-hidden rounded-md border border-border bg-card">
              {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API */}
              <img src={srcUrl(p.shot)} alt={`The page ${p.title}`} loading="lazy" className="aspect-[16/10] w-full border-b border-border object-cover object-top" />
              <div className="px-2 py-1.5"><p className="truncate text-[0.8125rem]">{p.title}</p><p className="studio-num truncate text-[0.6875rem] text-faint">{p.path}</p></div>
            </li>
          ))}
        </ul>
      )}
      {s.skipped.length > 0 && (
        <div className="space-y-2">
          <p className="text-meta text-muted-foreground">Left out</p>
          <ul className="space-y-1 text-[0.9375rem] text-muted-foreground">{s.skipped.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {editable && (again
        ? <ExploreAgain slug={slug} url={s.url} request={s.request} onCancel={() => setAgain(false)} onDone={() => router.push(`/p/${slug}`)} />
        : <button type="button" onClick={() => setAgain(true)} className="text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">Explore again</button>)}
    </div>
  );
}

function OverviewView({ b }: { b: SiteBrief }) {
  return (
    <div className="space-y-5">
      {b.site.oneLiner && <p className="studio-display max-w-[44ch] text-[1.375rem] leading-[1.35] text-pretty">{b.site.oneLiner}</p>}
      <dl className="border-y border-border">
        <Def term="Name">{b.site.name}</Def>
        <Def term="Kind of site"><span className="capitalize">{b.site.type}</span></Def>
        <Def term="Main action">{b.site.primaryAction.label && <>{b.site.primaryAction.label}{b.site.primaryAction.goal && <span className="text-muted-foreground"> — {b.site.primaryAction.goal}</span>}</>}</Def>
        <Def term="Industry">{b.context.industry}</Def>
        <Def term="Today">{b.context.today}</Def>
        <Def term="Goals">{b.context.goals}</Def>
        <Def term="In search">{b.seo.title && <><span className="text-foreground">{b.seo.title}</span><br /><span className="text-muted-foreground">{b.seo.description}</span></>}</Def>
      </dl>
    </div>
  );
}

function AudienceView({ b }: { b: SiteBrief }) {
  return <dl className="border-y border-border"><Def term="Who visits">{b.site.audience}</Def><Def term="Tone">{b.voice.tone}</Def><Def term="Never say">{b.voice.avoid}</Def></dl>;
}

function PagesView({ b }: { b: SiteBrief }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {b.pages.map((p, i) => (
        <li key={p.key} className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-baseline justify-between gap-3"><span className="studio-display text-[1.1875rem]">{p.title}</span><span className="studio-num text-meta text-faint">{p.path}</span></div>
          {p.purpose && <p className="mt-1 text-meta text-muted-foreground">{p.purpose}</p>}
          {p.sections.length > 0 && <ol className="mt-3 space-y-1 border-t border-border pt-3">{p.sections.map((s, j) => <li key={j} className="grid grid-cols-[1.25rem_1fr] text-sm"><span className="studio-num text-[0.6875rem] text-faint">{j + 1}</span><span>{s}</span></li>)}</ol>}
          <span className="sr-only">Page {i + 1}</span>
        </li>
      ))}
    </ol>
  );
}

function ContentView({ b }: { b: SiteBrief }) {
  const c = b.content;
  return (
    <div className="space-y-6">
      {c.story && <p className="max-w-[60ch] text-[1.0625rem] leading-relaxed">{c.story}</p>}
      {c.offerings.length > 0 && <div><Eyebrow className="mb-2">What’s offered</Eyebrow><Table head={['Offering', 'In a line', 'Price']} cols={['30%', '52%', '18%']}>{c.offerings.map((o, i) => <tr key={i}><td>{o.title}</td><td className="text-muted-foreground">{o.text}</td><td className="studio-num">{o.price ?? '—'}</td></tr>)}</Table></div>}
      <div className="grid gap-6 sm:grid-cols-2">
        {c.people.length > 0 && <div><Eyebrow className="mb-2">People</Eyebrow><ul className="space-y-1.5 text-[0.9375rem]">{c.people.map((p, i) => <li key={i}>{p.name} <span className="text-muted-foreground">· {p.role}</span></li>)}</ul></div>}
        {c.places.length > 0 && <div><Eyebrow className="mb-2">Places</Eyebrow><ul className="space-y-1.5 text-[0.9375rem]">{c.places.map((p, i) => <li key={i}>{p.name} <span className="text-muted-foreground">· {p.address}{p.hours ? ` · ${p.hours}` : ''}</span></li>)}</ul></div>}
      </div>
      {c.proof.length > 0 && <div><Eyebrow className="mb-2">Proof</Eyebrow><ul className="space-y-2">{c.proof.map((p, i) => <li key={i} className="grid grid-cols-[6.5rem_1fr] gap-3 text-[0.9375rem]"><span className="studio-eyebrow pt-0.5">{p.kind}</span><span>{p.text}{p.by && <span className="text-muted-foreground"> — {p.by}</span>}</span></li>)}</ul></div>}
      {c.faqs.length > 0 && <div><Eyebrow className="mb-2">Questions people ask</Eyebrow><dl className="border-y border-border">{c.faqs.map((f, i) => <Def key={i} term={`Q${i + 1}`}><span className="text-foreground">{f.q}</span>{f.a && <span className="block text-muted-foreground">{f.a}</span>}</Def>)}</dl></div>}
    </div>
  );
}

export function FormCard({ f }: { f: SiteForm }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="studio-display text-[1.1875rem]">{f.title}</span><span className="text-meta text-muted-foreground">to <span className="studio-num text-foreground">{f.sendTo || '—'}</span></span></div>
      {f.purpose && <p className="mt-1 text-meta text-muted-foreground">{f.purpose}</p>}
      <ul className="mt-3 flex flex-wrap gap-1.5">{f.fields.map((x) => <li key={x.key} className="rounded border border-border px-2 py-0.5 text-[0.8125rem]">{x.label}<span className="text-faint"> · {x.type}{x.required ? ' · required' : ''}</span></li>)}</ul>
      {f.success && <p className="mt-3 border-t border-border pt-3 text-meta text-muted-foreground">After sending: “{f.success}”</p>}
    </div>
  );
}

function ContactView({ b }: { b: SiteBrief }) {
  return (
    <div className="space-y-5">
      <dl className="border-y border-border">
        <Def term="Email">{b.contact.email}</Def><Def term="Phone">{b.contact.phone}</Def><Def term="Address">{b.contact.address}</Def>
        <Def term="Social">{b.contact.socials.map((s) => s.network).join(' · ')}</Def>
      </dl>
      {b.contact.forms.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{b.contact.forms.map((f) => <FormCard key={f.key} f={f} />)}</div>}
    </div>
  );
}

/**
 * The design made for this Brief while the person was in the interview or here (a LOOK job): its palette, its type and
 * where it came from; "Designing your look" while it is made; nothing for a site read from an address (its look is made
 * in its Plan).
 */
function PreparedDesign({ b, slug, preparing, editable }: { b: SiteBrief; slug: string; preparing: boolean; editable: boolean }) {
  const another = useAnotherSiteLook(slug);
  const p = b.prepared && b.prepared.key === siteLookKey(b) ? b.prepared : null;
  useSiteFonts([p?.look.type.heading, p?.look.type.body]);
  if (b.source) return null;
  if (!p) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-3.5 text-meta text-muted-foreground">
        {preparing ? <><Dots className="text-primary" /> {b.prepared ? 'Updating your design for the latest changes…' : 'Designing your look…'}</> : 'Your design is made when the interview is done, or when you approve.'}
      </div>
    );
  }
  const c = p.look.palette.light;
  return (
    <div className="overflow-hidden rounded-lg border border-border-strong">
      <div className="flex flex-wrap items-end justify-between gap-4 px-4 py-4" style={{ background: c.canvas, color: c.ink }}>
        <div className="min-w-0">
          <p className="text-[0.75rem] opacity-70" style={{ fontFamily: `"${familyOf(p.look.type.body)}"` }}>{p.library ? `From the design library: ${p.library.name}, made yours` : `A new design family: ${p.family.name}`}</p>
          <p className="mt-1 text-[1.75rem] leading-tight" style={{ fontFamily: `"${familyOf(p.look.type.heading)}"` }}>{b.site.name || 'Your site'}</p>
        </div>
        <div className="flex gap-1.5" aria-label="Its colours">
          {[c.canvas, c.surface, c.ink, c.accent].map((x, i) => <span key={i} className="size-6 rounded-md border border-black/10 shadow-sm" style={{ background: x }} title={x} />)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3">
        <p className="min-w-0 flex-1 text-meta text-muted-foreground">{p.look.summary} <span className="text-faint">· {familyOf(p.look.type.heading)} and {familyOf(p.look.type.body)}</span></p>
        {editable && (
          <button type="button" disabled={preparing || another.isPending} onClick={() => another.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : 'Another look couldn’t start') })} className="inline-flex h-8 items-center rounded-md border border-border-strong px-3 text-meta hover:bg-muted disabled:opacity-50">
            {preparing || another.isPending ? 'Designing…' : 'Try another look'}
          </button>
        )}
      </div>
    </div>
  );
}

function LookView({ b, assets }: { b: SiteBrief; assets: SiteView['assets'] }) {
  const colours = [b.design.palette.canvas, b.design.palette.ink, b.design.palette.accent].filter(Boolean);
  const logo = assets.find((a) => a.kind === 'logo');
  const fromUrl = !!b.source && b.source.design !== 'new';
  return (
    <div className="space-y-4">
      <p className="studio-display max-w-[48ch] text-[1.25rem] leading-snug">{b.design.direction || 'Studio designs an original look'}</p>
      <dl className="border-y border-border">
        {logo && <Def term="Logo"><span className="inline-block h-12 max-w-56 overflow-hidden rounded border border-border bg-card-raised px-2 py-1"><AssetImage a={logo} className="h-full w-full !p-0" /></span></Def>}
        <Def term="Whose words">{fromUrl ? 'From the site, with your changes. It wins over Studio’s own ideas' : b.design.fromPerson ? 'Yours — it wins over Studio’s own ideas' : 'Studio’s'}</Def>
        {b.design.avoid && <Def term="Not like">{b.design.avoid}</Def>}
        <Def term="Imagery"><span className="capitalize">{b.design.imagery}</span></Def>
        <Def term="Corners"><span className="capitalize">{b.design.corners}</span></Def>
        <Def term="Dark mode">{b.design.darkMode ? 'Yes, follows the visitor’s setting' : 'No'}</Def>
        {colours.length > 0 && <Def term={fromUrl ? 'The site’s colours' : 'Your colours'}><span className="flex flex-wrap gap-2">{colours.map((c) => <span key={c} className="inline-flex items-center gap-1.5"><span className="size-4 rounded-[3px] border border-border" style={{ background: c }} /><span className="studio-num text-sm">{c}</span></span>)}</span></Def>}
        {(b.design.typeface.heading || b.design.typeface.body) && <Def term={fromUrl ? 'Closest typefaces' : 'Your typefaces'}>{[b.design.typeface.heading, b.design.typeface.body].filter(Boolean).join(' · ')}</Def>}
      </dl>
      <p className="text-meta text-faint">{fromUrl ? 'The full palette, type and motion are set in the Plan, following the site and your changes.' : 'The full palette, type and motion are designed in the Plan, from these words and your logo.'}</p>
    </div>
  );
}

function MotionView({ b, slug, editable }: { b: SiteBrief; slug: string; editable: boolean }) {
  const LABEL = { calm: 'Calm — slow reveals, nothing flashy', lively: 'Gently lively — sections and pictures move in as you scroll', bold: 'Bold — things move when you touch them' } as const;
  return (
    <div className="space-y-3">
      <p className="text-[1.0625rem]">{LABEL[b.motion.level]}</p>
      <div>
        <Eyebrow>Film, depth and live 3D: what this site uses</Eyebrow>
        <KitSummary brief={b} className="mt-1.5" />
        {!b.kit.decided && !stylesOf(b).length && <p className="mt-1.5 text-[0.9375rem] text-muted-foreground">Chosen when the interview ends.</p>}
      </div>
      {b.motion.ideas.length > 0 && <ul className="space-y-1.5">{b.motion.ideas.map((i, n) => <li key={n} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{i}</li>)}</ul>}
      {editable && (
        <div className="space-y-2 rounded-lg border border-border px-3 py-2.5">
          <OwnVideos slug={slug} />
          <OwnModels slug={slug} />
        </div>
      )}
      <p className="text-meta text-faint">Every movement respects the visitor’s “reduce motion” setting.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- editors */

function OverviewEdit({ d, set }: P) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><Input className={inp} value={d.site.name} onChange={(e) => set((x) => { x.site.name = e.target.value; })} /></Field>
      <Field label="Kind of site"><Sel label="Kind of site" value={d.site.type} options={SITE_TYPES} onChange={(v) => set((x) => { x.site.type = v as SiteBrief['site']['type']; })} /></Field>
      <Field label="One-liner" className="sm:col-span-2"><Textarea rows={2} className="bg-card" value={d.site.oneLiner} onChange={(e) => set((x) => { x.site.oneLiner = e.target.value; })} /></Field>
      <Field label="Main action (a button)"><Input className={inp} placeholder="Book a visit" value={d.site.primaryAction.label} onChange={(e) => set((x) => { x.site.primaryAction.label = e.target.value; })} /></Field>
      <Field label="What it leads to"><Input className={inp} placeholder="An enquiry with a date" value={d.site.primaryAction.goal} onChange={(e) => set((x) => { x.site.primaryAction.goal = e.target.value; })} /></Field>
      <Field label="Industry"><Input className={inp} value={d.context.industry} onChange={(e) => set((x) => { x.context.industry = e.target.value; })} /></Field>
      <Field label="Today"><Input className={inp} placeholder="Their current site, or how people find them" value={d.context.today} onChange={(e) => set((x) => { x.context.today = e.target.value; })} /></Field>
      <Field label="Goals" className="sm:col-span-2"><Textarea rows={2} className="bg-card" value={d.context.goals} onChange={(e) => set((x) => { x.context.goals = e.target.value; })} /></Field>
      <Field label="Title in search results"><Input className={inp} value={d.seo.title} onChange={(e) => set((x) => { x.seo.title = e.target.value; })} /></Field>
      <Field label="Description in search results"><Input className={inp} value={d.seo.description} onChange={(e) => set((x) => { x.seo.description = e.target.value; })} /></Field>
    </div>
  );
}

function AudienceEdit({ d, set }: P) {
  return (
    <div className="grid gap-4">
      <Field label="Who visits, and what they hope to find"><Textarea rows={2} className="bg-card" value={d.site.audience} onChange={(e) => set((x) => { x.site.audience = e.target.value; })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tone"><Input className={inp} placeholder="Warm, plain, confident" value={d.voice.tone} onChange={(e) => set((x) => { x.voice.tone = e.target.value; })} /></Field>
        <Field label="Never say"><Input className={inp} placeholder="Words or clichés to avoid" value={d.voice.avoid} onChange={(e) => set((x) => { x.voice.avoid = e.target.value; })} /></Field>
      </div>
    </div>
  );
}

function PagesEdit({ d, set }: P) {
  return (
    <div className="space-y-4">
      {d.pages.map((p, i) => (
        <EditRow key={i} label={p.title || 'page'} onRemove={() => set((x) => { x.pages.splice(i, 1); })}>
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Field label="Title"><Input className={inp} value={p.title} onChange={(e) => set((x) => { x.pages[i].title = e.target.value; if (!x.pages[i].key || x.pages[i].key === camel(p.title)) x.pages[i].key = camel(e.target.value); })} /></Field>
            <Field label="Address"><Input className={`${inp} studio-num`} value={p.path} onChange={(e) => set((x) => { x.pages[i].path = e.target.value.startsWith('/') ? e.target.value : `/${e.target.value}`; })} /></Field>
            <Field label="What it’s for" className="sm:col-span-2"><Input className={inp} value={p.purpose} onChange={(e) => set((x) => { x.pages[i].purpose = e.target.value; })} /></Field>
            <Field label="Sections, one per line" className="sm:col-span-2"><Textarea rows={3} className="bg-card text-sm" value={p.sections.join('\n')} onChange={(e) => set((x) => { x.pages[i].sections = e.target.value.split('\n'); })} onBlur={() => set((x) => { x.pages[i].sections = x.pages[i].sections.map((s) => s.trim()).filter(Boolean); })} /></Field>
          </div>
        </EditRow>
      ))}
      <AddButton onClick={() => set((x) => { const n = x.pages.length + 1; x.pages.push({ key: `page${n}`, title: `Page ${n}`, path: x.pages.some((p) => p.path === '/') ? `/page-${n}` : '/', purpose: '', sections: [] }); })}>Add a page</AddButton>
    </div>
  );
}

function ListEdit<T extends Record<string, unknown>>({ label, items, cols, onChange, blank }: { label: string; items: T[]; cols: { key: keyof T & string; label: string; wide?: boolean; options?: readonly string[] }[]; onChange: (next: T[]) => void; blank: T }) {
  return (
    <div className="space-y-3">
      <Eyebrow>{label}</Eyebrow>
      {items.map((it, i) => (
        <EditRow key={i} label={label} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          {cols.map((c) => (
            <Field key={c.key} label={c.label} className={c.wide ? 'sm:col-span-2' : undefined}>
              {c.options ? <Sel label={c.label} value={String(it[c.key] ?? '')} options={c.options} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, [c.key]: v } : x)))} />
                : <Input className={inp} value={String(it[c.key] ?? '')} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))} />}
            </Field>
          ))}
        </EditRow>
      ))}
      <AddButton onClick={() => onChange([...items, blank])}>Add</AddButton>
    </div>
  );
}

function ContentEdit({ d, set }: P) {
  const c = d.content;
  return (
    <div className="space-y-7">
      <Field label="The story, in a few sentences"><Textarea rows={3} className="bg-card" value={c.story} onChange={(e) => set((x) => { x.content.story = e.target.value; })} /></Field>
      <ListEdit label="What’s offered" items={c.offerings as Record<string, string>[]} cols={[{ key: 'title', label: 'Offering' }, { key: 'text', label: 'In a line' }, { key: 'price', label: 'Price' }]} blank={{ title: '', text: '', price: '' }} onChange={(v) => set((x) => { x.content.offerings = v.filter((o) => o.title).map((o) => ({ title: o.title, text: o.text ?? '', ...(o.price ? { price: o.price } : {}) })); })} />
      <ListEdit label="People" items={c.people as Record<string, string>[]} cols={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }]} blank={{ name: '', role: '' }} onChange={(v) => set((x) => { x.content.people = v.filter((p) => p.name).map((p) => ({ name: p.name, role: p.role ?? '' })); })} />
      <ListEdit label="Places" items={c.places as Record<string, string>[]} cols={[{ key: 'name', label: 'Name' }, { key: 'address', label: 'Address' }, { key: 'hours', label: 'Hours' }]} blank={{ name: '', address: '', hours: '' }} onChange={(v) => set((x) => { x.content.places = v.filter((p) => p.name).map((p) => ({ name: p.name, address: p.address ?? '', ...(p.hours ? { hours: p.hours } : {}) })); })} />
      <ListEdit label="Proof" items={c.proof as Record<string, string>[]} cols={[{ key: 'kind', label: 'Kind', options: PROOF_KINDS }, { key: 'text', label: 'Words or figure' }, { key: 'by', label: 'From' }]} blank={{ kind: 'testimonial', text: '', by: '' }} onChange={(v) => set((x) => { x.content.proof = v.filter((p) => p.text).map((p) => ({ kind: p.kind as (typeof PROOF_KINDS)[number], text: p.text, ...(p.by ? { by: p.by } : {}) })); })} />
      <ListEdit label="Questions people ask" items={c.faqs as Record<string, string>[]} cols={[{ key: 'q', label: 'Question' }, { key: 'a', label: 'Answer' }]} blank={{ q: '', a: '' }} onChange={(v) => set((x) => { x.content.faqs = v.filter((f) => f.q).map((f) => ({ q: f.q, a: f.a ?? '' })); })} />
    </div>
  );
}

function ContactEdit({ d, set }: P) {
  return (
    <div className="space-y-7">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Email"><Input className={inp} type="email" value={d.contact.email} onChange={(e) => set((x) => { x.contact.email = e.target.value; })} /></Field>
        <Field label="Phone"><Input className={inp} value={d.contact.phone} onChange={(e) => set((x) => { x.contact.phone = e.target.value; })} /></Field>
        <Field label="Address"><Input className={inp} value={d.contact.address} onChange={(e) => set((x) => { x.contact.address = e.target.value; })} /></Field>
      </div>
      <ListEdit label="Social links" items={d.contact.socials as Record<string, string>[]} cols={[{ key: 'network', label: 'Network' }, { key: 'url', label: 'Link' }]} blank={{ network: '', url: '' }} onChange={(v) => set((x) => { x.contact.socials = v.filter((s) => s.network && s.url).map((s) => ({ network: s.network, url: s.url })); })} />
      {d.contact.forms.map((f, i) => (
        <div key={i} className="space-y-4 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between"><Eyebrow>Form {i + 1}</Eyebrow><button type="button" onClick={() => set((x) => { x.contact.forms.splice(i, 1); })} className="text-meta text-danger hover:underline">Remove form</button></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title"><Input className={inp} value={f.title} onChange={(e) => set((x) => { x.contact.forms[i].title = e.target.value; x.contact.forms[i].key = camel(e.target.value); })} /></Field>
            <Field label="Messages go to"><Input className={inp} type="email" value={f.sendTo} onChange={(e) => set((x) => { x.contact.forms[i].sendTo = e.target.value; })} /></Field>
            <Field label="After sending, the visitor reads" className="sm:col-span-2"><Input className={inp} value={f.success} onChange={(e) => set((x) => { x.contact.forms[i].success = e.target.value; })} /></Field>
          </div>
          <div className="space-y-3">
            <Eyebrow>Fields</Eyebrow>
            {f.fields.map((x, j) => (
              <EditRow key={j} label={x.label || 'field'} onRemove={() => set((y) => { y.contact.forms[i].fields.splice(j, 1); })}>
                <Field label="Label"><Input className={inp} value={x.label} onChange={(e) => set((y) => { y.contact.forms[i].fields[j].label = e.target.value; y.contact.forms[i].fields[j].key = camel(e.target.value); })} /></Field>
                <Field label="Type"><Sel label="Type" value={x.type} options={SITE_FIELD_TYPES} onChange={(v) => set((y) => { y.contact.forms[i].fields[j].type = v as (typeof SITE_FIELD_TYPES)[number]; })} /></Field>
                <Field label="Required"><span className="flex h-9 items-center"><Switch checked={x.required} onCheckedChange={(v) => set((y) => { y.contact.forms[i].fields[j].required = v; })} aria-label="Required" /></span></Field>
              </EditRow>
            ))}
            <AddButton onClick={() => set((y) => { y.contact.forms[i].fields.push({ key: `field${f.fields.length + 1}`, label: 'New field', type: 'text', required: false }); })}>Add a field</AddButton>
          </div>
        </div>
      ))}
      <AddButton onClick={() => set((x) => { x.contact.forms.push({ key: 'enquiry', title: 'Get in touch', purpose: '', fields: [{ key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'message', label: 'Message', type: 'longText', required: true }], sendTo: x.contact.email, success: 'Thank you — we’ll be in touch soon.' }); })}>Add a form</AddButton>
    </div>
  );
}

function LookEdit({ d, set }: P) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="The look, in your words" className="sm:col-span-2" hint="A mood, a site you admire, brand colours. Leave “Studio designs an original look” to let Studio decide."><Textarea rows={2} className="bg-card" value={d.design.direction} onChange={(e) => set((x) => { x.design.direction = e.target.value; x.design.fromPerson = !!e.target.value && !/^studio designs/i.test(e.target.value); })} /></Field>
      <Field label="What it must not look like (optional)" className="sm:col-span-2" hint="A competitor, or a style you are tired of. Studio keeps clear of it."><Textarea rows={2} className="bg-card" value={d.design.avoid} onChange={(e) => set((x) => { x.design.avoid = e.target.value; })} /></Field>
      <Field label="Imagery"><Sel label="Imagery" value={d.design.imagery} options={IMAGERY} onChange={(v) => set((x) => { x.design.imagery = v as SiteBrief['design']['imagery']; })} /></Field>
      <Field label="Corners"><Sel label="Corners" value={d.design.corners} options={['sharp', 'rounded', 'pill']} onChange={(v) => set((x) => { x.design.corners = v as SiteBrief['design']['corners']; })} /></Field>
      <Field label="Accent colour (optional)"><Input className={`${inp} studio-num`} placeholder="#A4462A" value={d.design.palette.accent} onChange={(e) => set((x) => { x.design.palette.accent = e.target.value; })} /></Field>
      <Field label="Dark mode"><span className="flex h-9 items-center gap-2"><Switch checked={d.design.darkMode} onCheckedChange={(v) => set((x) => { x.design.darkMode = v; })} aria-label="Dark mode" /><span className="text-meta text-muted-foreground">Follow the visitor’s setting</span></span></Field>
    </div>
  );
}

function MotionEdit({ d, set }: P) {
  return (
    <div className="space-y-4">
      <p className="text-meta text-muted-foreground">Want film, depth or live 3D, or less of them? Say it in your words in the ideas, for example “a short film of the kitchen”, “our chairs in 3D, to turn”, “no video”. Studio follows what you write.</p>
      <div role="radiogroup" aria-label="How much it moves" className="grid gap-2 sm:grid-cols-3">
        {MOTION_LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={d.motion.level === l} onClick={() => set((x) => { x.motion.level = l; })} className={cn('rounded-lg border px-3.5 py-3 text-left text-sm capitalize', d.motion.level === l ? 'border-foreground/70 bg-card-raised' : 'border-border bg-card hover:border-border-strong')}>{l}</button>
        ))}
      </div>
      <Field label="Ideas, one per line"><Textarea rows={3} className="bg-card" value={d.motion.ideas.join('\n')} onChange={(e) => set((x) => { x.motion.ideas = e.target.value.split('\n'); })} onBlur={() => set((x) => { x.motion.ideas = x.motion.ideas.map((i) => i.trim()).filter(Boolean); })} /></Field>
    </div>
  );
}

/* ---------------------------------------------------------------- chrome */

function Tick({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="size-3.5" />;
  if (pct >= 100) return <Check className="size-3.5 text-success" aria-label="Covered" />;
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-label={`${pct}% covered`}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
      {pct > 0 && <circle cx="8" cy="8" r="6" fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeDasharray={`${(pct / 100) * 37.7} 37.7`} transform="rotate(-90 8 8)" strokeLinecap="round" />}
    </svg>
  );
}

const sectionPct = (s: (typeof SITE_SECTIONS)[number], by: Record<SiteDimensionKey, number>) => (s.dims.length ? Math.round(s.dims.reduce((n, d) => n + by[d], 0) / s.dims.length) : null);

function Toc({ by, sections }: { by: Record<SiteDimensionKey, number>; sections: typeof SITE_SECTIONS }) {
  const [active, setActive] = useState(sections[0].id);
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setActive(top.target.id);
    }, { rootMargin: '-96px 0px -60% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);
  return (
    <nav aria-label="Brief sections">
      <Eyebrow className="mb-3">Contents</Eyebrow>
      <ol className="space-y-0.5">
        {sections.map((s, i) => (
          <li key={s.id}>
            <a href={`#${s.id}`} aria-current={active === s.id ? 'location' : undefined} className={cn('grid grid-cols-[1.5rem_1fr_auto] items-center gap-1 rounded-md px-1.5 py-1.5 text-sm transition-colors', active === s.id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              <span className="studio-num text-[0.6875rem] text-faint">{String(i + 1).padStart(2, '0')}</span>
              <span className="truncate">{s.title}</span>
              <Tick pct={sectionPct(s, by)} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Versions({ view, onPick }: { view: SiteBriefView; onPick: (v: number | undefined) => void }) {
  const latest = Math.max(...view.versions.map((v) => v.version));
  const label = (v: SiteBriefView['versions'][number]) => (v.approvedAt ? `approved ${ago(v.approvedAt)}` : `draft · edited ${ago(v.createdAt)}`);
  const cur = view.versions.find((v) => v.version === view.version)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-md border border-border-strong bg-card px-3 py-1.5 text-sm hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="studio-num">v{cur.version}</span><span className="text-muted-foreground">{label(cur)}</span><ChevronDown className="size-3.5 text-faint" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="studio-eyebrow">Versions</DropdownMenuLabel>
        {[...view.versions].reverse().map((v) => (
          <DropdownMenuItem key={v.version} onSelect={() => onPick(v.version === latest ? undefined : v.version)} className="flex items-center justify-between gap-3 py-2">
            <span className="flex items-baseline gap-2"><span className="studio-num">v{v.version}</span><span className="text-muted-foreground">{label(v)}</span></span>
            <span className="studio-num text-[0.6875rem] text-faint">{v.coverage}%</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type State = { kind: 'old'; latest: number } | { kind: 'approved'; at: string; job?: Job } | { kind: 'ready' } | { kind: 'short'; need: number; what: string } | { kind: 'blocked'; count: number };

function stateOf(view: SiteBriefView, isLatest: boolean, jobs?: Job[]): State {
  const latest = Math.max(...view.versions.map((v) => v.version));
  if (!isLatest) return { kind: 'old', latest };
  if (view.approvedAt) return { kind: 'approved', at: view.approvedAt, job: jobs?.find((j) => j.briefVersion === view.version && j.kind === 'SPEC') };
  const blocking = view.lint.filter((l) => l.level === 'blocking').length;
  if (blocking) return { kind: 'blocked', count: blocking };
  if (view.detail.total < SITE_APPROVE_AT) return { kind: 'short', need: SITE_APPROVE_AT - view.detail.total, what: SITE_DIMENSIONS.filter((d) => view.detail.byDimension[d.key] < 100).map((d) => d.label).join(', ') };
  return { kind: 'ready' };
}

/** `twoStep`: a site read from an address (planned, then built after its own approval); else one run. */
function Sentence({ s, slug, twoStep = false }: { s: State; slug: string; twoStep?: boolean }) {
  switch (s.kind) {
    case 'old': return <>An earlier version, read-only. The working brief is v{s.latest}.</>;
    case 'approved': return s.job ? <>Approved {ago(s.at)}; the site’s <Link className="text-foreground underline underline-offset-4" href={`/p/${slug}/spec`}>{twoStep ? 'plan' : 'build'}</Link> {twoStep ? 'is written' : 'runs'} from it. Edits start a new version.</> : <>Approved {ago(s.at)}. Edits start a new version.</>;
    case 'blocked': return <>{s.count === 1 ? 'One thing needs' : `${s.count} things need`} filling in before the site can be planned. {s.count === 1 ? 'It is' : 'They are'} listed here, and every section can be edited in place.</>;
    case 'short': return <>{s.need} more point{s.need === 1 ? '' : 's'} before the site can be planned. Fill in {s.what} here, in your own words.</>;
    case 'ready': return <>Approving freezes this version. Studio then writes every page at once and builds each one the moment it is planned: you watch it happen on the Build tab.</>;
  }
}

function Approve({ view, slug, state, onApprove, pending, compact }: { view: SiteBriefView; slug: string; state: State; onApprove: () => void; pending: boolean; compact?: boolean }) {
  const cov = view.detail.total;
  const button = state.kind === 'approved' ? (state.job ? <Link href={`/p/${slug}/spec`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">{view.data.source ? 'Open the' : 'Watch the build'}{view.data.source ? ' plan' : ''} <ArrowRight className="size-3.5" /></Link> : null)
    : state.kind === 'old' ? null
    : <button type="button" onClick={onApprove} disabled={state.kind !== 'ready' || pending} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-30">{pending ? 'Approving…' : view.data.source ? 'Approve and plan the site' : 'Approve and build the site'}</button>;
  if (compact) {
    return (
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1"><div className="mb-1.5 flex justify-between text-meta"><span className="text-muted-foreground">{state.kind === 'approved' ? 'Approved' : 'Coverage'}</span><span className="studio-num">{cov}%</span></div><Meter value={cov} tone={cov >= SITE_APPROVE_AT ? 'ok' : 'ink'} label="Brief coverage" /></div>
        {button}
      </div>
    );
  }
  return (
    <div className="space-y-4 border-t border-border pt-5">
      <div>
        <div className="mb-2 flex items-baseline justify-between"><Eyebrow>Coverage</Eyebrow><span className="studio-num text-sm">{cov}<span className="text-faint">%</span></span></div>
        <Meter value={cov} tone={cov >= SITE_APPROVE_AT ? 'ok' : 'ink'} label="Brief coverage" />
        <div className="mt-1.5 flex justify-between text-[0.6875rem] text-faint"><span>0</span><span className="studio-num">{SITE_APPROVE_AT} to plan</span></div>
      </div>
      <p className="text-meta leading-relaxed text-muted-foreground"><Sentence s={state} slug={slug} twoStep={!!view.data.source} /></p>
      {button && <div className="[&>*]:w-full">{button}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- page */

/**
 * The website's Brief. `embedded`: inside the side panel beside the interview (no table of contents, Approve on top);
 * `locked` while the interview isn't done: read only, with the reason.
 */
export function SiteBriefPage({ slug, embedded }: { slug: string; embedded?: { locked: string | null } }) {
  const router = useRouter();
  const [version, setVersion] = useState<number | undefined>();
  const { data: view, isLoading, error } = useSiteBrief(slug, version);
  const { data: jobs } = useJobs(slug);
  const { data: site } = useSite(slug);
  const patch = usePatchSiteBrief(slug);
  const approve = useApproveBrief(slug);
  const qc = useQueryClient();
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const was = useRef(preparing);
  useEffect(() => {
    if (was.current && !preparing) void qc.invalidateQueries({ queryKey: keys.brief(slug) });
    was.current = preparing;
  }, [preparing, qc, slug]);

  if (isLoading) {
    return (
      <div className="grid gap-10 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14">
        <div className="hidden space-y-2 lg:block">{Array.from({ length: 8 }, (_, i) => <Ghost key={i} className="h-6 w-full" />)}</div>
        <div className="space-y-10">{[0, 1, 2].map((i) => <div key={i} className="space-y-3"><Ghost className="h-7 w-48" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-3/4" /></div>)}</div>
      </div>
    );
  }
  if (error || !view) return <EmptyNote title="The brief couldn’t be loaded.">{error instanceof Error ? error.message : 'Reload the page to try again.'}</EmptyNote>;

  const b = view.data;
  const latest = Math.max(...view.versions.map((v) => v.version));
  const isLatest = view.version === latest;
  const state = stateOf(view, isLatest, jobs);
  const by = view.detail.byDimension;
  const save = async (next: SiteBrief) => {
    const saved = await patch.mutateAsync({ data: next });
    setVersion(undefined);
    // the person's words decide the kit: say when they moved it
    const moved = kitChange(stylesOf(b), stylesOf(saved.data));
    toast.success(`${view.approvedAt ? `Saved as v${latest + 1}` : 'Saved'}${moved ? `. ${moved}, as you wrote` : ''}`);
  };
  const onApprove = async () => {
    try { await approve.mutateAsync(); router.push(`/p/${slug}/spec`); } catch (e) { toast.error(e instanceof Error ? e.message : 'The brief couldn’t be approved'); }
  };
  const common = { brief: b, editable: isLatest && !embedded?.locked, onSave: save, fromUrl: !!b.source };
  const fromUrl = !!b.source;
  const sections = fromUrl ? SECTIONS_FROM_URL : SITE_SECTIONS;
  const n = (id: string) => sections.findIndex((s) => s.id === id) + 1;
  const c = b.content;
  const body = (
    <>
        {b.source && <SiteSection n={n('source')} id="source" title="Source" {...common} view={<SourceView slug={slug} s={b.source} reference={site?.reference ?? null} editable={isLatest && !view.versions.some((v) => v.approvedAt)} />} />}
      <SiteSection n={n('overview')} id="overview" title="Overview" {...common} view={<OverviewView b={b} />} edit={(d, set) => <OverviewEdit d={d} set={set} />} />
      <SiteSection n={n('audience')} id="audience" title="Audience & voice" {...common} empty={!b.site.audience && !b.voice.tone} view={<AudienceView b={b} />} edit={(d, set) => <AudienceEdit d={d} set={set} />} />
      <SiteSection n={n('pages')} id="pages" title="Pages" {...common} empty={!b.pages.length} aside={<span className="studio-num">{b.pages.length}</span>} view={<PagesView b={b} />} edit={(d, set) => <PagesEdit d={d} set={set} />} />
      <SiteSection n={n('content')} id="content" title="Content" {...common} empty={!c.story && !c.offerings.length && !c.people.length && !c.proof.length && !c.faqs.length} view={<ContentView b={b} />} edit={(d, set) => <ContentEdit d={d} set={set} />} />
      <SiteSection n={n('contact')} id="contact" title="Contact & forms" {...common} empty={!b.contact.email && !b.contact.forms.length} aside={b.contact.forms.length ? <span className="studio-num">{b.contact.forms.length} form{b.contact.forms.length === 1 ? '' : 's'}</span> : undefined} view={<ContactView b={b} />} edit={(d, set) => <ContactEdit d={d} set={set} />} />
      <SiteSection n={n('images')} id="images" title="Images" {...common} aside={<span className="studio-num">{site?.assets.length ?? 0}</span>} view={<AssetGrid slug={slug} assets={site?.assets ?? []} editable={isLatest} />} />
      <SiteSection n={n('look')} id="look" title="Look" {...common} view={<div className="space-y-5"><PreparedDesign b={b} slug={slug} preparing={preparing} editable={isLatest && !view.approvedAt} /><LookView b={b} assets={site?.assets ?? []} /></div>} edit={(d, set) => <LookEdit d={d} set={set} />} />
      <SiteSection n={n('motion')} id="motion" title="Motion" {...common} view={<MotionView b={b} slug={slug} editable={isLatest} />} edit={(d, set) => <MotionEdit d={d} set={set} />} />
      {!fromUrl && b.openQuestions.length > 0 && (
        <section className="space-y-3 border-t border-border pt-4"><h2 className="studio-display text-[1.375rem]">Open questions</h2><ul className="space-y-2">{b.openQuestions.map((q, i) => <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{q}</li>)}</ul></section>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-12">
        <div className="space-y-4">
          {embedded.locked ? <p className="text-meta text-muted-foreground">{embedded.locked}</p> : <Approve compact view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.isPending} />}
          {isLatest && !embedded.locked && <LintPanel items={view.lint} />}
        </div>
        {body}
      </div>
    );
  }

  return (
    <div className="grid gap-10 pb-24 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14 lg:pb-0">
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-8">
          <Toc by={by} sections={sections} />
          <Approve view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.isPending} />
        </div>
      </aside>
      <div className="min-w-0 space-y-14">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Versions view={view} onPick={setVersion} />
            <p className="text-meta text-muted-foreground lg:hidden"><Sentence s={state} slug={slug} twoStep={!!view.data.source} /></p>
            <p className="hidden text-meta text-muted-foreground lg:block">{!isLatest ? 'Read-only: an earlier version.' : view.approvedAt ? 'Approved. Editing starts a new version; images can be added any time.' : fromUrl ? 'What Studio found on the site, with your changes. Edit any section.' : 'The working draft. Edit any section; the interview keeps filling it too.'}</p>
          </div>
          {isLatest && <LintPanel items={view.lint} />}
          {fromUrl && b.openQuestions.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border bg-card px-4 py-3">
              <p className="text-sm text-foreground">What Studio couldn’t find</p>
              <ul className="space-y-1.5">{b.openQuestions.map((q, i) => <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{q}</li>)}</ul>
            </div>
          )}
        </div>
        {body}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-[6px] lg:hidden">
        <Approve compact view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.isPending} />
      </div>
    </div>
  );
}
