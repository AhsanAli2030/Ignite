# File and image fields

**Date:** 2026-08-03
**Status:** approved (design)
**Touches:** `tools/modctl/src/gen/def.ts`, `fields.ts`, `emit/{api,web,prisma,scaffold}.ts`, `template/web/src/components/form/`, `template/modules/amazonstore.def.ts`

## Problem

A generated app cannot hold a file. `FIELD_TYPES` is ten scalars — no image, no document. A product has no photograph, a patient has no scan, an invoice has no PDF. For a storefront that is not a missing nicety; it is the thing the page is mostly made of.

Nothing exists to build on: no `multer`, no `FileInterceptor`, no static serving, nothing in `main.ts`. Every piece here is new.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Storage | Local disk, no adapter | Generated apps must run with no bucket and no credentials. One implementation, so no interface until a second exists. |
| Serving | Same-origin proxy through the web app | `<img>` carries the session cookie normally; the file stays behind the same auth as everything else. No CORS, no `SameSite=None`, no public URLs. |
| Orphans | Unlink on replace and on delete | Disk stays honest with the database. Best-effort, never fatal. |
| Column | A key string | The simplest thing that survives a swap to S3 later. |

## Non-goals

- Multiple files per field — compose a child entity carrying a `file`, which nested writes now support.
- Resizing, thumbnails, EXIF stripping. No `sharp`.
- S3/R2. The three storage functions are the seam to swap.
- Virus scanning.
- Per-field size or mime overrides — global env defaults only.

---

## 1. The field types

`image` and `file` join `FieldType`. Both are a `String` column holding a storage key; they differ only in accepted mime and rendering.

```ts
fields: { photo: 'image?', contract: 'file?' }
```

They fit the existing shorthand grammar. `=default` is rejected for both, exactly as `time` already rejects it — there is no literal for "a file".

> ⚠️ Adding a `FieldType` member lights up every exhaustive `switch` in the generator: `fieldRegistry`, `erdColumnType`, `cardValueExpr`, `defaultLiteral`, `renderFormFieldBlock`, `SORTABLE_TYPES`, `summaryShapeFor`. That is the type system doing its job. **Each one needs a deliberate answer, not a fall-through** — e.g. a file column is not sortable and not summable, so it belongs in neither set.

## 2. Storage — `api/src/common/storage.ts`

Emitted once, module-independent, like `pagination.ts`.

```ts
saveUpload(file): Promise<string>   // -> "<cuid>-<sanitised-original>"
resolveUpload(key): string          // -> absolute path, or throws
deleteUpload(key): Promise<void>    // best-effort
```

Root from `UPLOAD_DIR`, defaulting to `./uploads`.

> ⚠️ **`resolveUpload` is the security boundary of this entire feature.** The key arrives from the client on every read. It is matched against `/^[A-Za-z0-9][A-Za-z0-9._-]*$/` and rejected otherwise — no separators, no `..`, no absolute paths. The resolved path is additionally asserted to sit inside the upload root. A traversal here reads any file the API process can.

The original filename is carried in the key after the first `-`, sanitised. That keeps a download named `invoice.pdf` rather than `cm3x9f2a0`, without a metadata table.

## 3. Endpoints

**`POST /apis/v1/uploads`** — multipart, `FileInterceptor('file')` from `@nestjs/platform-express` (already a dependency; multer ships with it). **Authenticated, never `@Public()`.** Enforces a size cap (`UPLOAD_MAX_MB`, default 5) and, when `kind=image`, an `image/*` mime. Returns `{ key, filename, size, mime }`.

**`GET /apis/v1/uploads/:key`** — streams the bytes with the right content-type, behind the normal auth guard.

Both live in one generated `UploadsModule`, emitted once and pinned into `app.module.ts` like any other module.

> **Stated ceiling, not an oversight:** any signed-in user can read any key they know. Per-record authorisation would require the storage layer to know which entity and row own a key, which it deliberately does not. Keys are cuid-prefixed and not enumerable, and a session is required. For a starter that is a fair trade; an app holding clinical or financial documents should add an ownership check before shipping.

## 4. Serving — the same-origin proxy

Generated once at `web/src/app/api/files/[key]/route.ts`: forwards the caller's cookie to `${NEXT_PUBLIC_API_URL}/apis/v1/uploads/${key}` and streams the response back with its content-type.

```
<img src="/api/files/cm3x9-scan.png">
   same-origin -> cookie sent normally
   -> web route handler (server side, forwards cookie)
   -> API GET /uploads/:key   (still guarded)
```

## 5. Form controls — `ImageField` / `FileField`

Reviewed `.tsx` in the `forms` shared lib, beside `LineItemsField`. Each shows the current value (thumbnail, or filename for a document), an Upload button that POSTs and stores the returned **key** in the form, and Remove which clears it. Pending and error states included — an upload is the one form interaction that visibly takes time.

The form value is always the key string, so the entity's create/update payload stays ordinary JSON. Nothing about the existing write path changes.

## 6. Orphan cleanup

The generated service unlinks the previous key when a file field changes, and every file field's key when a row is deleted.

> ⚠️ **The unlink runs after the database write commits, never inside the transaction.** A filesystem delete cannot be rolled back, so an unlink inside a transaction that later aborts destroys a file the database still references. Failures are logged and swallowed: a missing or unwritable file must never fail a legitimate write.

## 7. Columns and validation

`image` renders a small rounded thumbnail through the proxy; `file` renders a download link labelled with the name parsed off the key. Neither is sortable, filterable, or summable — they are excluded from `SORTABLE_TYPES`, the facet set, and `summaryShapeFor`.

`validateDef` rejects a default on an `image`/`file` field.

## 8. Pilot

`amazonstore` gains `Product.image: 'image?'` — the most visible gap in a storefront, and the shortest path to seeing the whole chain work.

## Verification

Sequentially, per the shared Prisma client:

```
bun run module:gen amazonstore --root=gen-projects/shop
bun run project:sync shop --force
bun --cwd gen-projects/shop/api prisma:generate && prisma:push
bunx tsc --noEmit    # api and web
bun run module:doctor amazonstore
```

Then, against the running app:

1. Uploading a PNG on the product form stores a key and shows a preview.
2. The saved record's list column renders the thumbnail through `/api/files/…`.
3. `GET /apis/v1/uploads/<key>` **without a session cookie** is 401 — the file is not public.
4. `GET /apis/v1/uploads/../../etc/passwd` (and encoded variants) is rejected, not served.
5. Replacing the image unlinks the previous file from `uploads/`.
6. Deleting the product unlinks its file.
7. A file over `UPLOAD_MAX_MB` is refused with a 4xx, not a truncated write.
8. A non-image posted with `kind=image` is refused.
