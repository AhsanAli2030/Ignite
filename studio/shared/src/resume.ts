/**
 * Continuing a stopped build ("Continue from here"): what it keeps is only valid while the spec it was built from is
 * unchanged. `specBasis` fingerprints what the person approves in the Spec stage — the plan of pages and menus, the
 * workflows, the data model and the look — and not what the build itself adds to the manifest (pages, named styles,
 * a record's list columns), so a build's own progress never makes it look like the spec changed. Pure, so the
 * builder (which saves it with its progress) and the API (which decides whether a stopped build can continue)
 * compute the same value from the same files.
 */

/** A stable fingerprint of a value (FNV-1a over its canonical JSON, two lanes for 64 bits). */
export function fingerprint(value: unknown): string {
  const text = canonical(value);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * The spec a build stands on. `screens`: specs/<slug>/screens.json (parsed, or null); `workflows`: the workflow files
 * by name; `manifest`: specs/<slug>/<slug>.manifest.json. Records keep their fields and workflow, not the access, list columns,
 * form fields or includes a build's writers add; the look keeps its palette, type and shape, not the named styles
 * writers add.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
export function specBasis(input: { screens: unknown; workflows: Record<string, unknown>; manifest: any }): string {
  const m = input.manifest ?? {};
  const d = m.frontend?.design ?? {};
  return fingerprint({
    screens: input.screens ?? null,
    workflows: input.workflows,
    roles: m.backend?.roles ?? null,
    // access comes from the plan (screens), which a build copies into the manifest: fields and workflows are the model's own
    entities: ((m.backend?.entities ?? []) as Record<string, unknown>[]).map((e) => ({ model: e.model, fields: e.fields, workflow: e.workflow ?? null })),
    look: { theme: m.frontend?.theme ?? null, colors: d.colors ?? null, typography: d.typography ?? null, shape: d.shape ?? null, spacing: d.spacing ?? null },
  });
}

/** The text of a page the build hasn't written yet (pages-run's STUB): a manifest holding one is not a finished app. */
export const UNWRITTEN_PAGE = 'This page is being written.';
