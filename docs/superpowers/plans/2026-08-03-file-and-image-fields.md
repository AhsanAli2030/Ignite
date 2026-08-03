# File and Image Fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a def declare `image`/`file` fields, so a generated app can store, serve, display and replace an uploaded file without a bucket or a public URL.

**Architecture:** Two new `FieldType` members backed by a `String` key column. Bytes go to local disk through three functions in an emitted shared module; a generated `UploadsModule` handles upload and download behind the normal auth guard; a generated Next route handler proxies reads same-origin so the session cookie applies.

**Tech Stack:** NestJS + `@nestjs/platform-express` (multer, already a dependency), Prisma/MySQL, Next app-router route handlers, react-hook-form, zod.

**Spec:** `docs/superpowers/specs/2026-08-03-file-and-image-fields-design.md`

## Global Constraints

- **No tests.** Per `CLAUDE.md`. Verification is `module:gen --check`, `tsc --noEmit`, `module:doctor`, and curl/browser against seeded data.
- **Additive only.** A def declaring no `image`/`file` field must generate byte-identically. Verify with `module:gen <mod> --root=gen-projects/<p>` reporting **0 files written**.
- **No new runtime dependency.** `FileInterceptor` comes from `@nestjs/platform-express`, already present. No `sharp`, no S3 SDK.
- **`resolveUpload` is the security boundary.** Key must match `/^[A-Za-z0-9][A-Za-z0-9._-]*$/` **and** the resolved absolute path must be asserted to sit inside the upload root. Both checks, not either.
- **The upload routes are never `@Public()`.**
- **Unlink after the DB write commits, never inside a transaction.** Failures are logged and swallowed.
- **Adding a `FieldType` breaks exhaustive switches on purpose.** Each gets a deliberate answer; `image`/`file` are excluded from `SORTABLE_TYPES`, the facet set, and `summaryShapeFor`.
- Verify sequentially — gen-projects share one Prisma client.

---

### Task 1: The field types

**Files:**
- Modify: `tools/modctl/src/gen/def.ts` — `FieldType`, `validateDef`
- Modify: `tools/modctl/src/gen/fields.ts` — `FIELD_TYPES`, `coerceDefault`, `fieldRegistry`
- Modify: `tools/modctl/src/gen/list-query.ts` — keep both out of `SORTABLE_TYPES` and the facet set
- Modify: `tools/modctl/src/gen/emit/web.ts` — `defaultLiteral`, `cardValueExpr`, `erdColumnType`, `renderFormFieldBlock`

**Interfaces:**
- Produces: `FieldType` gains `'image' | 'file'`. Registry fragments — prisma `String`, zod `z.string()`, tsType `string`.

- [ ] **Step 1: Add to the union and the runtime list**

`def.ts`'s `FieldType` and `fields.ts`'s `FIELD_TYPES` array must stay in sync (the file says so). Add `'image'` and `'file'` to both.

- [ ] **Step 2: Reject a default**

In `coerceDefault`, alongside the existing `time` case:

```ts
    case 'image':
    case 'file':
      // There is no literal for "a file" — a default here could only ever be
      // a path the database has no way to honour.
      throw new Error(`field "${name}": ${type} fields do not support defaults`);
```

- [ ] **Step 3: Add the registry entries**

```ts
const fileLikeField: FieldFragments = {
  prisma: (nf) => `${nf.name}  String${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.string()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: string${topt(nf)}`,
  formControl: (nf) => `<Input name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) => `{ accessorKey: '${nf.name}', header: '${label(nf.name)}' }`,
};
```

Register both `image: fileLikeField` and `file: fileLikeField`. The real column and form rendering are hand-built in `emit/web.ts` (this registry's `formControl`/`column` fragments are not spliced — see that file's header).

- [ ] **Step 4: Answer every exhaustive switch**

`tsc` will name them. The deliberate answers:
- `list-query.ts` `SORTABLE_TYPES` — **not added.** Sorting by an opaque storage key is meaningless.
- `list-query.ts` facet derivation — unchanged; it only picks `enum`/`boolean`.
- `list-query.ts` search derivation — **excluded**; add an explicit skip so a key never joins the `?q` OR.
- `summaryShapeFor` — unchanged; only `money`/`int` are numeric.
- `web.ts` `defaultLiteral` — `''`.
- `web.ts` `cardValueExpr` — the filename, `row.<f> ? row.<f>.slice(row.<f>.indexOf('-') + 1) : '—'`.
- `web.ts` `erdColumnType` — `'String'`.

- [ ] **Step 5: Verify additive**

```bash
for p in shop:amazonstore clinic:clinic delivery:delivery; do
  bun run module:gen ${p##*:} --root=gen-projects/${p%%:*} | tail -1
done
```
Expected: `0 file(s) written` for each.

- [ ] **Step 6: Commit**

```bash
git add tools/modctl/src/gen
git commit -m "feat(gen): image and file field types"
```

---

### Task 2: Storage + the uploads module

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts` — new `emitStorage()` and `emitUploadsModule()`, both `shared: true`
- Modify: `tools/modctl/src/gen/manifest.ts` — `apiModulePins` adds `UploadsModule` when the def has a file field

**Interfaces:**
- Produces: `api/src/common/storage.ts` exporting `saveUpload(file: Express.Multer.File): Promise<string>`, `resolveUpload(key: string): string`, `deleteUpload(key: string): Promise<void>`; and `api/src/uploads/{uploads.module,uploads.controller}.ts`.

- [ ] **Step 1: Emit `common/storage.ts`**

```ts
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function uploadRoot(): string {
  return resolve(process.env.UPLOAD_DIR ?? './uploads');
}

/** The security boundary: the key arrives from the client on every read. */
export function resolveUpload(key: string): string {
  if (!KEY_RE.test(key)) throw new BadRequestException('invalid upload key');
  const root = uploadRoot();
  const full = resolve(root, key);
  // Belt and braces: the pattern already forbids separators, but a resolved
  // path escaping the root must never be served whatever the pattern misses.
  if (full !== join(root, key) || !full.startsWith(root + sep)) {
    throw new BadRequestException('invalid upload key');
  }
  return full;
}
```

Plus `saveUpload` (cuid + sanitised original name, `mkdir -p`, write) and `deleteUpload` (best-effort `rm`, swallow ENOENT).

- [ ] **Step 2: Emit the uploads module**

`POST /uploads` with `@UseInterceptors(FileInterceptor('file'))`, size cap from `UPLOAD_MAX_MB` (default 5), `image/*` enforced when `kind=image`. `GET /uploads/:key` streams via `createReadStream(resolveUpload(key))` with a content-type from the extension. **Neither route carries `@Public()`.**

- [ ] **Step 3: Pin it**

```ts
function apiModulePins(def: ModuleDef): ApiModulePin[] {
  const pins = [{ name: `${pascalCase(def.name)}Module`, from: `./${def.name}/${def.name}.module` }];
  if (hasFileField(def)) pins.push({ name: 'UploadsModule', from: './uploads/uploads.module' });
  return pins;
}
```

⚠️ Two modules with file fields both pin `UploadsModule`. **Confirm `codemod/apiModule.ts` is idempotent** (skips an already-present import) before relying on this; if it isn't, make it so.

- [ ] **Step 4: Env**

Add `UPLOAD_DIR=./uploads` and `UPLOAD_MAX_MB=5` to `apps/api/.env.example`, and `uploads/` to `.gitignore`.

- [ ] **Step 5: Verify + commit**

```bash
bun run module:gen amazonstore --check    # unchanged; amazonstore has no file field yet
git add tools/modctl/src apps/api/.env.example .gitignore
git commit -m "feat(gen): local-disk storage and a guarded uploads module"
```

---

### Task 3: The same-origin proxy and the form controls

**Files:**
- Modify: `tools/modctl/src/gen/emit/web.ts` — `emitFileProxyRoute()`, `shared: true`
- Create: `template/web/src/components/form/{image-field,file-field}.tsx`
- Modify: `template/web/src/components/form/index.ts`

**Interfaces:**
- Produces: `web/src/app/api/files/[key]/route.ts`; `ImageField`/`FileField` with props `{ value, onChange, label, accept? }`.

- [ ] **Step 1: Emit the proxy**

```ts
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/apis/v1/uploads/${encodeURIComponent(key)}`, {
    headers: { cookie: req.headers.get('cookie') ?? '' },
  });
  if (!res.ok) return new Response(null, { status: res.status });
  return new Response(res.body, {
    headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' },
  });
}
```

The cookie forward is the whole point — without it the API returns 401 and every image is broken.

- [ ] **Step 2: Write the controls**

`ImageField` renders a thumbnail from `/api/files/<key>` plus Upload/Remove; `FileField` renders the filename as a download link plus Upload/Remove. Both POST to `${NEXT_PUBLIC_API_URL}/apis/v1/uploads` with `credentials: 'include'`, then call `onChange(key)`. Both show a pending state and surface an upload error inline — an upload is the one form interaction that visibly takes time.

- [ ] **Step 3: Emit the form field block**

In `renderFormFieldBlock`, `case 'image'` / `case 'file'` render the control inside a `FormField`, passing `field.value ?? ''` and `field.onChange`.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --check
git add tools/modctl/src template/web/src/components/form
git commit -m "feat(gen,forms): same-origin file proxy and image/file form controls"
```

---

### Task 4: Columns and orphan cleanup

**Files:**
- Modify: `tools/modctl/src/gen/emit/web.ts` — `emitColumns`
- Modify: `tools/modctl/src/gen/emit/api.ts` — service `update` and `delete`

- [ ] **Step 1: Column rendering**

`image` renders `<img className="h-8 w-8 rounded object-cover" src={`/api/files/${value}`} />`; `file` renders a link to the same URL labelled with the name after the first `-`. Both render `—` when null.

- [ ] **Step 2: Unlink on replace**

In `update`, after the write commits:

```ts
    // After the commit, never inside it: a filesystem delete cannot be rolled
    // back, so an unlink inside an aborting transaction destroys a file the
    // database still points at.
    if (dto.image !== undefined && existing.image && existing.image !== dto.image) {
      await deleteUpload(existing.image);
    }
```

- [ ] **Step 3: Unlink on delete**

In `delete`, after the row is gone, `await deleteUpload(existing.<field>)` per file field.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --check
git add tools/modctl/src/gen/emit
git commit -m "feat(gen): file columns and orphan cleanup on replace and delete"
```

---

### Task 5: Pilot amazonstore, end to end

**Files:**
- Modify: `template/modules/amazonstore.def.ts` — `Product.image: 'image?'`, added to `ui.list` and `ui.form`

- [ ] **Step 1: Declare the field, regenerate, sync, push**

```bash
bun run module:gen amazonstore --root=gen-projects/shop
bun run project:sync shop --force
bun --cwd gen-projects/shop/api prisma:generate && bun --cwd gen-projects/shop/api prisma:push
```

⚠️ `app.module.ts` is a pin target and never synced, so the existing `shop` project needs `UploadsModule` added to its imports once by hand. A project created fresh picks it up from `apps/`.

- [ ] **Step 2: Type-check both sides**

```bash
cd gen-projects/shop/api && bunx tsc --noEmit
cd ../web && bunx tsc --noEmit
```

- [ ] **Step 3: Run the spec's eight checks**

Against the running app, confirm each of: upload stores a key and previews; the list column renders through `/api/files/…`; `GET /apis/v1/uploads/<key>` **without a cookie** is 401; `../../etc/passwd` and its encoded variants are rejected; replacing unlinks the old file; deleting the row unlinks its file; an oversize file is refused with a 4xx; a non-image with `kind=image` is refused.

- [ ] **Step 4: Confirm every other def is untouched**

```bash
for m in todo clinic delivery gym school realty restaurant uber cloud airbnb events ecommerce storeb2b storemarket; do
  printf "%-14s " $m; bun run module:gen $m --check 2>&1 | tail -1
done
```

- [ ] **Step 5: Commit**

```bash
git add template/modules/amazonstore.def.ts
git commit -m "feat(modules): amazonstore products carry a photograph"
```

---

## Self-Review

**Spec coverage:** §1 field types → Task 1. §2 storage → Task 2 Step 1. §3 endpoints → Task 2 Steps 2–4. §4 proxy → Task 3 Step 1. §5 controls → Task 3 Steps 2–3. §6 orphans → Task 4 Steps 2–3. §7 columns/validation → Task 1 Step 2 + Task 4 Step 1. §8 pilot → Task 5. Verification list → Task 5 Step 3.

**Known risks:**
- The `UploadsModule` pin fires once per file-bearing module; idempotency of `codemod/apiModule.ts` is checked in Task 2 Step 3 rather than assumed.
- `app.module.ts` is never synced, so existing projects need the import once by hand (Task 5 Step 1). Called out rather than discovered.
- Multer's memory storage buffers the whole upload; the size cap must be enforced by multer's own `limits`, not after the fact, or a large POST is buffered before rejection.

**Type consistency:** `saveUpload`/`resolveUpload`/`deleteUpload` (Task 2) are the exact names Task 4 imports. The proxy path `/api/files/<key>` (Task 3) is the same string Task 4's columns build.
