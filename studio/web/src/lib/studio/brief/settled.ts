import { kebab, type Brief, type MapData } from 'studio-shared';

/**
 * The pieces of an app's map (drawn at the plan stage, from the Brief as it is) that the Brief says enough about to be drawn
 * planned; every other piece is raw (dashed, its parts not drawn yet) until it does. Nothing is planned that the Brief does not hold:
 * - a page: its screen says what happens there (a purpose) and who uses it (a role the Brief has);
 * - the Sign in gate: the Brief says how each staff role gets an account, or has a Sign in screen of its own that says what happens there;
 * - a record: it has a detail (a field of its own, or of the data model its skeleton compiles to);
 * and the Brief holds no question open about it (the dashed note that hangs from it, or one about the record).
 */
export function settledOf(b: Brief, d: MapData): Set<string> {
  const open = new Set<string>();
  // a note about a record leaves the record open, not the screen it hangs by; the question being asked now is not one the Brief holds
  for (const n of d.notes ?? []) if (n.kind === 'ask' && !n.asking) for (const k of n.uses.length ? n.uses.map((u) => `rec:${u}`) : [n.anchor]) open.add(k);
  for (const q of b.openQuestions) if (q.about.startsWith('rec:')) open.add(q.about);
  const roles = new Set(b.roles.map((r) => r.key)), staff = b.roles.filter((r) => r.staff);
  const out = new Set<string>();
  for (const n of d.nodes) {
    const s = b.screens.find((x) => kebab(x.key) === n.id);
    if (open.has(n.id)) continue;
    if (n.gate ? staff.every((r) => b.access.signUp.some((x) => x.role === r.key)) || !!s?.purpose.trim() : !!s?.purpose.trim() && s.roles.some((r) => roles.has(r))) out.add(n.id);
  }
  for (const r of d.records) if (r.cols.length && !open.has(`rec:${r.id}`)) out.add(`rec:${r.id}`);
  return out;
}
