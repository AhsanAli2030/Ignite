/**
 * Failed check → finding id, from the hyp tags and classes the smoke runners
 * set. Shared by report/catalog.ts (shipped modules) and report/ideas.ts
 * (modules authored from an idea).
 */
export function findingOf(c: any): string {
  const h: string[] = c.hyp ?? [];
  if (c.cls === 'OWNERSHIP') return 'F-03';
  if (c.cls === 'MASS_ASSIGNMENT') return 'F-43';
  if (c.area === 'public') return 'F-19';
  if (c.area === 'options') return 'F-04';
  if (c.cls === 'DATA_LEAK') return 'scope leak';
  if (h.includes('A4')) return 'F-04';
  if (h.includes('A7')) return /public|anonymous|ANON/i.test(`${c.name} ${c.role}`) ? 'F-19' : 'F-02';
  if (c.cls === 'DENIED_BUT_ALLOWED') return 'access';
  if (c.cls === 'INPUT_MANGLED') return 'F-05';
  if (c.cls === 'FAILED_SAVE_LOSES_INPUT') return 'F-08';
  if (c.cls === 'DATA_CORRUPTION' || c.area === 'edit-untouched') return 'F-07';
  if (c.area === 'browser' && /unimplemented:/.test(String(c.actual))) return 'F-44';
  if (/SEAM|unimplemented/.test(`${c.cls ?? ''} ${c.actual ?? ''}`)) return 'seam';
  if (c.area === 'browser' && /^render /.test(c.name)) {
    // a render failure is named by its symptoms when they are all one kind
    const parts = String(c.actual).split(' | ');
    if (parts.every((p) => /^API 400 GET \S*sort=/.test(p))) return 'F-11';
    if (parts.every((p) => /^API 404 GET \/api\/files\//.test(p))) return 'F-02';
    if (parts.every((p) => /^API 403 GET \S*workflow\/counts/.test(p))) return 'F-38';
  }
  if (h.includes('A2')) return 'F-09';
  if (h.includes('A1')) return /=now|defaulted/.test(c.name) ? 'F-10' : 'F-06';
  if (h.includes('A3')) return 'F-11';
  if (h.includes('W1')) return 'F-22';
  if (h.includes('A9')) return 'F-27';
  if (h.includes('W4')) return 'F-36';
  if (c.cls === 'HARNESS_ERROR' || c.cls === 'INCONCLUSIVE') return 'inconclusive';
  if (c.area === 'browser' && /^render /.test(c.name)) return 'render';
  return 'other';
}
