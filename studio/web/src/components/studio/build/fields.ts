/**
 * The fields a page's form draws (page-sketch.tsx), from the record it saves: [label, value]. The record's two example details
 * first, with their values, then its other columns, empty. A record with no examples (its rows are its details, `withDetails`)
 * gives labels only: a value is never a column's name or type.
 */
import type { MapRecord } from '@/components/studio/map/types';
import { cap } from '@/lib/studio/map/from-brief';

const label = (col: string) => cap(col.replace(/_id$/, '').replace(/_/g, ' '));

export function formFields(rec: MapRecord | undefined, max = 5): [string, string][] {
  const ex = rec && !rec.details ? rec.rows[0] : undefined;
  const lead: [string, string][] = ex && rec?.heads ? ([[rec.heads[0], ex[1]], [rec.heads[1], ex[2]]] as [string, string][]).filter(([l]) => l) : [];
  const rest = (rec?.cols ?? []).map(([c]) => label(c)).filter((l) => l !== 'Id' && !/ at$/.test(l) && !lead.some(([k]) => k === l));
  const all: [string, string][] = [...lead, ...rest.map((l): [string, string] => [l, ''])];
  return (all.length ? all : ([['Name', ''], ['Details', '']] as [string, string][])).slice(0, max);
}
