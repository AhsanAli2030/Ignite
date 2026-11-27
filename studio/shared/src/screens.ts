/**
 * The screens plan: every page of an app and how people get around it, decided in the Spec stage by the
 * screens agent and approved with the spec (specs/<slug>/screens.json), so a build only writes the pages.
 * Its shell is in the manifest's own shape (FORMAT.md §4.1–4.6): the build copies it as it is.
 */
import type { Brief } from './brief';
import { roleName } from './contract';

/** What a page is for: the screens agent's word for it, and what the quality bar counts. */
export const PAGE_KINDS = ['home', 'list', 'record', 'dashboard', 'form', 'auth', 'content', 'inbox', 'messages', 'settings'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** A planned page: where it lives and what it is for, in one line. */
export type ScreenPage = {
  id: string;
  surface: string;
  path: string;
  title: string;
  roles?: string;
  kind: PageKind;
  /** The record a list or record page is about. */
  entity?: string;
  about: string;
  /** One short line a person reads under the page's title, in the business's own words. */
  lead?: string;
  /** What a list says when it has nothing, and what to do next. */
  empty?: string;
  /** Not a plain list, record or form (a desk with several jobs, a board, a step-by-step flow): a writer designs it. */
  custom?: boolean;
  /** The Brief's UI components this page holds (catalogue ids: "signaturePad", "seatPicker" …): its writer places them. */
  components?: string[];
  /** The page's site map, by its mapper: each section in order — what it is for, the record and fields it shows, the moves and actions it offers, the pages it leads to. */
  map?: { sections: PageMapSection[] };
};

export type PageMapSection = {
  id: string;
  title: string;
  intent: string;
  shows?: { entity: string; fields: string[]; filter?: string };
  actions?: string[];
  links?: string[];
  /**
   * The kit elements the section is built with (2026-11-27), chosen by its mapper from the app's usable elements (at most 4, never a
   * chrome block): `["slotPicker"]` for picking an appointment, `["board"]` for a queue of jobs by state, `["thread"]` for the
   * messages on a ticket. The page's writer builds the section with them.
   */
  uses?: string[];
};

export type ScreensPlan = {
  pages: ScreenPage[];
  /** Areas of the app (FORMAT §4.1), without `chrome`: the build designs each area's header and footer. */
  surfaces: Record<string, { layout: string; access: string; basePath: string; home: string; menu?: string; canvas?: string }>;
  // the rest is copied into the manifest as it is: the generator's own schema checks it
  navbar: Record<string, unknown>;
  footer?: Record<string, unknown>;
  menus: Record<string, { label: string; roles?: string; items: { label: string; page?: string; href?: string; icon?: string; roles?: string; badge?: unknown }[] }[]>;
  labels?: Record<string, unknown>;
  /** The sign-in page lists no demo accounts: Studio shows the seeded logins itself. */
  auth: { signInPage: string; registerPage?: string; landing: Record<string, string> };
  /** The entities' presentation and access keys (`ui`, `api`, `publicWhere`, `detail`), by model. */
  entities?: Record<string, Record<string, unknown>>;
  /** The page the build writes first, and why, in the screens agent's words for the app's owner ("because the front desk opens it all day"). */
  lead?: { page: string; because: string };
};

/** The longest a lead's `because` runs. */
export const LEAD_BECAUSE_MAX = 140;

/**
 * A plan's `lead` as it can be used: its page is one of the plan's pages and its `because` starts with "because " (any case: a
 * leading "Because" is kept, written "because") and is at most LEAD_BECAUSE_MAX characters. Anything else is `undefined`: the
 * lead is dropped and the plan still stands.
 */
export function readLead(plan: { pages: { id: string }[] }, raw: unknown): { page: string; because: string } | undefined {
  const v = raw as { page?: unknown; because?: unknown } | null | undefined;
  if (!v || typeof v.page !== 'string' || typeof v.because !== 'string') return undefined;
  const folded = v.because.replace(/\s+/g, ' ').trim();
  if (!plan.pages.some((p) => p.id === v.page) || !/^because\s/i.test(folded) || folded.length > LEAD_BECAUSE_MAX) return undefined;
  // a clause that follows "starting with Today, ": a model that capitalised it as a sentence of its own gets it lower-cased here, once
  return { page: v.page, because: `because${folded.slice('because'.length)}` };
}

/**
 * The page a build writes first and, when the screens agent said why, its reason. The agent's lead when the plan has a valid
 * one; else the page the first staff role lands on (else the first role that lands anywhere, else the plan's first page), with no
 * reason: Studio does not make one up. `null`: a plan with no pages.
 */
export function buildLead(b: Pick<Brief, 'roles'>, plan: Pick<ScreensPlan, 'pages' | 'auth' | 'lead'>): { page: string; because: string | null } | null {
  const lead = readLead(plan, plan.lead);
  if (lead) return lead;
  const landing = (key: string) => {
    const page = plan.auth?.landing?.[roleName(key)];
    return page && plan.pages.some((p) => p.id === page) ? page : undefined;
  };
  const page = b.roles.filter((r) => r.staff).map((r) => landing(r.key)).find(Boolean) ?? b.roles.map((r) => landing(r.key)).find(Boolean) ?? plan.pages[0]?.id;
  return page ? { page, because: null } : null;
}

/** A route or address as its decoded segments, without query, hash or trailing slashes (a malformed escape is kept as written). */
const segments = (s: string) => s.split(/[?#]/)[0].split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });

/**
 * The page a real address (`/orders/A%2F1?tab=x`) is, among the plan's routes. An exact path wins; else a `[name]` segment matches one
 * segment, and its decoded value is `params.name`. `null`: no page has that address. A page with no string `path` (a plan file is an agent's, read as written) is not a candidate.
 */
export function pageAt<P extends { path: string }>(pages: P[], address: string): { page: P; params: Record<string, string> } | null {
  const at = segments(address);
  const read = (route: string[], loose: boolean) => {
    if (route.length !== at.length) return null;
    const params: Record<string, string> = {};
    for (const [i, seg] of route.entries()) {
      const name = loose ? /^\[(.+)\]$/.exec(seg)?.[1] : undefined;
      if (name) params[name] = at[i]; else if (seg !== at[i]) return null;
    }
    return params;
  };
  for (const loose of [false, true]) for (const page of pages) { const params = typeof page?.path === 'string' ? read(segments(page.path), loose) : null; if (params) return { page, params }; }
  return null;
}

/** A build page's progress, as its card on the Build page shows it. */
export type PageState = 'planned' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed';
