/**
 * The list/summary QUERY CONTRACT — what a generated `list` route accepts and
 * what a generated `/summary` reports, derived once from the def.
 *
 * This lives outside both emitters on purpose. `emit/api.ts` turns it into
 * `@Query()` params and Prisma clauses; `emit/web.ts` turns the same values
 * into the api-client params type and the hook signature. Were each to derive
 * its own set, the client could send a filter the server never reads (silently
 * unfiltered results) or omit one the server expects — a drift no type check
 * spans, because the two halves only meet over HTTP.
 *
 * Everything here is derived from `ui.list`: the columns the list already
 * SHOWS. A filter over a column the user cannot see is a filter no generated
 * UI can offer, and a sort over one is a sort no header can trigger.
 */
import type { EntityDef, NormalizedField } from './def';
import { labelFieldsOf } from './fields';
import type { Workflow } from './workflow';

/** What a `list` route accepts beyond `?page`/`?limit`. */
export interface ListFilters {
  /** Workflow subject: `?state=A,B` narrows to those states. */
  states?: string[];
  /** Audited + non-public list: `?own=1` narrows to the caller's own rows. */
  own?: boolean;
  /** `?q=` — Prisma paths matched with `contains`, e.g. `title` or
   *  `patient.lastName`. Absent when the entity has nothing textual to match. */
  search?: string[];
  /** `?sort=field:dir` whitelist — scalars of `ui.list` plus `createdAt`. */
  sortable?: string[];
  /** The column `?from`/`?to` range over. Always set when a list exists. */
  dateField?: string;
  /** `?<name>Id=` exact-match filters, one per relation in `ui.list`. */
  relations?: { param: string; fk: string }[];
  /**
   * `?<field>=A,B` — the faceted column filters the toolbar already renders
   * for every enum/boolean column of `ui.list`.
   *
   * These used to be purely client-side, which was defensible while the page
   * held every row. It stops being defensible the moment the query has a real
   * LIMIT: a facet would then filter the ten rows on screen and call it the
   * answer. `state` is absent here — a workflow subject already has `?state=`.
   */
  facets?: { field: string; type: 'enum' | 'boolean'; values: string[] }[];
}

/**
 * What an entity's `/summary` can report — the FIXED vocabulary, derived from
 * the model rather than authored: one `by.<field>` tally per enum (plus the
 * workflow's `state`), and `sum`/`avg` over every money/int field.
 *
 * Deliberately not a query language. No filter expressions, no arbitrary
 * group-by — a view block names one of these, or it names nothing.
 */
export interface SummaryShape {
  /** Fields to `groupBy` — enums, and `state` for a workflow subject. */
  grouped: string[];
  /** Fields to `_sum`/`_avg` — money and int. */
  numeric: string[];
}

/** Scalar types a `?sort=` may name. Relations are excluded on purpose:
 *  `orderBy: { patient: { lastName } }` needs relation-aware whitelisting
 *  (see the spec's Limitations). */
const SORTABLE_TYPES = new Set(['string', 'text', 'int', 'money', 'boolean', 'date', 'datetime', 'time', 'enum']);

export function listFiltersFor(entity: EntityDef, fields: NormalizedField[], workflow?: Workflow): ListFilters {
  const out: ListFilters = {};
  if (workflow) out.states = workflow.states;
  if (entity.audit && entity.api?.list !== undefined && entity.api.list !== 'public') out.own = true;

  const byName = new Map(fields.map((f) => [f.name, f]));
  const inList = (entity.ui?.list ?? []).map((n) => byName.get(n)).filter((f): f is NormalizedField => !!f);

  // ?q — text columns of the list, plus each relation's display columns as
  // nested paths (`patient.lastName`). `ui.search` replaces the whole set.
  const search = entity.ui?.search
    ? entity.ui.search.flatMap((n) => {
        const nf = byName.get(n);
        if (!nf) return [];
        return nf.type === 'relation' ? labelFieldsOf(nf).map((lf) => `${nf.name}.${lf}`) : [nf.name];
      })
    : inList.flatMap((nf) => {
        if (nf.type === 'string' || nf.type === 'text') return [nf.name];
        if (nf.type === 'relation') return labelFieldsOf(nf).map((lf) => `${nf.name}.${lf}`);
        return [];
      });
  // An `id`-only relation label would search a cuid — never useful, always a
  // wasted OR branch.
  const usefulSearch = search.filter((p) => !p.endsWith('.id'));
  if (usefulSearch.length > 0) out.search = usefulSearch;

  out.sortable = [...inList.filter((nf) => SORTABLE_TYPES.has(nf.type)).map((nf) => nf.name), 'createdAt'];

  out.dateField =
    entity.ui?.dateField ?? inList.find((nf) => nf.type === 'date' || nf.type === 'datetime')?.name ?? 'createdAt';

  const relations = inList
    .filter((nf) => nf.type === 'relation')
    .map((nf) => ({ param: `${nf.name}Id`, fk: `${nf.name}Id` }));
  if (relations.length > 0) out.relations = relations;

  // Mirrors emit/web.ts's `filterableFields` — enums and booleans are exactly
  // the columns the toolbar gives a faceted filter to.
  const facets = inList
    .filter((nf) => nf.type === 'enum' || nf.type === 'boolean')
    .map((nf) => ({
      field: nf.name,
      type: nf.type as 'enum' | 'boolean',
      values: nf.type === 'boolean' ? ['true', 'false'] : (nf.values ?? []),
    }));
  if (facets.length > 0) out.facets = facets;

  return out;
}

export function summaryShapeFor(fields: NormalizedField[], workflow?: Workflow): SummaryShape {
  return {
    grouped: [...(workflow ? ['state'] : []), ...fields.filter((f) => f.type === 'enum').map((f) => f.name)],
    numeric: fields.filter((f) => f.type === 'money' || f.type === 'int').map((f) => f.name),
  };
}

/** The `list` params both halves agree on, in one place: the api-client's
 *  params type, the hook's signature and the controller's `@Query()` set are
 *  all this list. `page`/`limit` are always present and not repeated here. */
export function listParamProps(filters: ListFilters): string[] {
  return [
    ...(filters.states ? ['state?: string'] : []),
    ...(filters.own ? ['own?: 1'] : []),
    ...(filters.search?.length ? ['q?: string'] : []),
    ...(filters.sortable?.length ? ['sort?: string'] : []),
    ...(filters.dateField ? ['from?: string', 'to?: string'] : []),
    ...(filters.relations ?? []).map((rel) => `${rel.param}?: string`),
    ...(filters.facets ?? []).map((f) => `${f.field}?: string`),
  ];
}

/** `appointmentType` -> `APPOINTMENT_TYPE_VALUES`, the emitted whitelist const
 *  a facet's values are checked against (same role as `LIST_STATES`). */
export function facetConstName(field: string): string {
  return `${field.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_VALUES`;
}
