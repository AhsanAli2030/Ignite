# Attendance Module — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port `workplace-central-cc`'s attendance-core (employees + records + calendar) into an installable/removable `modctl` module.

**Architecture:** Full-stack module mirroring eCommerce — Next.js pages/components under `(app)/attendance`, a NestJS `AttendanceModule`, a Prisma `attendance.prisma`, wired by pins (identity/apiModules/nav/seed). Foundation the module needs but the chassis lacks (`charts`, `common`, `combobox`) is delivered as **shared libraries**, which requires one tooling change first (`ensureShared` per-file sync).

**Tech Stack:** Bun, Next.js 16, NestJS, Prisma 7 (MySQL `app_db`), TanStack Query, zod, shadcn/ui, the existing `modctl`.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-07-25-attendance-module-design.md`. All decisions (D1–D5) there are binding.
- **No TDD** (CLAUDE.md). Verify every task by **running** it (`nest build`, `tsc --noEmit`, `prisma validate`, `module:doctor`, `--dry`, round-trip) — never write test files. Omit the source's `*.spec.ts`.
- **Two roots:** SOURCE `workplace-central-cc/`; work happens in `template/` (never edit `apps/` by hand — the tool installs into it). Reference module = **eCommerce** (`template/modules/ecommerce.config.ts`, `template/{web,api}/**/ecommerce*`).
- **Transform rules for every ported file:** `(dashboard)` → `(app)`; component filenames PascalCase → kebab-case (`AttendanceContent.tsx` → `attendance-content.tsx`), but `*.columns.ts(x)`, `*.service.ts`, `derive.ts`, `use-*.ts`, `*.nav.ts` keep their names; backend drops the `modules/` path layer; fix relative import paths to the chassis layout; `EMPLOYEE` → `USER` everywhere (Prisma enum handled by mapping, `z.enum`, seeds, `@Roles`).
- **Branch:** continue on `codegen`. **Commit** at the end of every task with the message shown.

---

## Phase 1 — Tooling prerequisite

### Task 1: `ensureShared` per-file sync

**Files:**
- Modify: `tools/modctl/src/copy.ts` (add `missingOnly` to `copyFiles`), `tools/modctl/src/shared.ts` (`ensureShared`)
- Create: `tools/modctl/test/ensure-sync.ts` (verify script)

**Interfaces — Produces:** `copyFiles(globs, from, to, { missingOnly })` skips dest files that already exist; `ensureShared` reports a lib as "copied" iff ≥1 file was actually synced.

- [ ] **Step 1:** In `copy.ts`, extend `copyFiles` to accept `opts.missingOnly` and to return only files it actually wrote:
```ts
export function copyFiles(globs: string[], from: string, to: string, opts: { dry?: boolean; missingOnly?: boolean } = {}): { files: string[] } {
  const matched = expand(globs, from);
  if (opts.dry) return { files: matched };
  const written: string[] = [];
  for (const rel of matched) {
    const dst = join(to, rel);
    if (opts.missingOnly && existsSync(dst)) continue; // per-file sync: never clobber an existing shared file (additions only)
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(join(from, rel), dst);
    written.push(rel);
  }
  return { files: written };
}
```

- [ ] **Step 2:** In `shared.ts`, replace the skip-if-present logic in `ensureShared` with a per-file sync (delete the now-unused `sharedPresent`):
```ts
export async function ensureShared(uses: string[], opts: { dry?: boolean } = {}): Promise<{ copied: string[] }> {
  const copied: string[] = [];
  for (const name of await resolve(uses)) {
    const lib = await loadShared(name);
    const { files } = copyFiles(lib.files, TEMPLATE, APPS, { ...opts, missingOnly: true });
    if (files.length) copied.push(name); // a lib whose files were all already present is silently up-to-date
  }
  return { copied };
}
```

- [ ] **Step 3: Verify (round-trip).** `tools/modctl/test/ensure-sync.ts`: build a temp APPS mirror containing a lib dir with ONE of its two files; run an `ensureShared`-style `copyFiles(..., {missingOnly:true})`; assert the missing file gets copied and the pre-existing one is untouched (mtime unchanged). Run from `tools/modctl`:
```bash
bun test/ensure-sync.ts
```
Expected: `ALL PASS` — missing file synced, existing file not overwritten.

- [ ] **Step 4:** Re-run the existing tool tests to confirm no regression:
```bash
cd tools/modctl && for t in dispatch shared; do bun test/$t.ts; done
```
Expected: both `ALL PASS`.

- [ ] **Step 5: Commit**
```bash
git add tools/modctl/src/copy.ts tools/modctl/src/shared.ts tools/modctl/test/ensure-sync.ts
git commit -m "feat(modctl): ensureShared syncs missing files within a present lib"
```

---

## Phase 2 — Shared libraries (grow the catalog, in `template/`)

### Task 2: `charts` shared library

**Files:**
- Create: `template/web/src/components/charts/{column-chart,donut-chart,mini-area,progress-bar,gauge,bar-list,split-bar}.tsx` (ported)
- Modify: `template/shared/charts/shared.config.ts`
- Verify: `recharts` present in `apps/web` + `template/web` package.json; `--chart-1..4` CSS vars in the chassis theme

**Interfaces — Produces:** `@/components/charts/*` exports (`ColumnChart`, `DonutChart`, `MiniArea`, `ProgressBar`, `Gauge`, `BarList`, `SplitBar`).

- [ ] **Step 1:** Copy the 7 wrappers from `workplace-central-cc/apps/web/src/components/charts/*` to `template/web/src/components/charts/`, kebab-casing filenames. Keep exported symbol names. Fix any internal imports to `@/lib/utils` (present) / `@/lib/time` (ships in Task 6).
- [ ] **Step 2:** Update `template/shared/charts/shared.config.ts` files to include the wrappers:
```ts
export const manifest: SharedManifest = {
  name: 'charts', deps: ['ui'],
  files: ['web/src/components/ui/chart.tsx', 'web/src/components/charts/**'],
};
```
- [ ] **Step 3:** Confirm `recharts` is a dependency of `apps/web` and `template/web` (`node -e "require('./apps/web/package.json').dependencies.recharts"`); if missing, add it. Confirm `--chart-1`..`--chart-4` exist in `template/web/src/app/globals.css` (grep).
- [ ] **Step 4: Verify** — every glob matches and the wrappers typecheck in the template:
```bash
cd template/web && bunx tsc --noEmit 2>&1 | grep -E "components/charts" || echo "charts OK"
```
Expected: no errors referencing `components/charts`.
- [ ] **Step 5: Commit** `git commit -m "feat(charts): populate the charts shared lib (7 wrappers)"`

### Task 3: `common` lib (PageHeader/StatTile) + `combobox` in `ui`

**Files:**
- Create: `template/web/src/components/common/{page-header,stat-tile}.tsx` (ported), `template/shared/common/shared.config.ts`, `template/web/src/components/ui/combobox.tsx` (ported)
- Modify: `template/modules/chassis.config.ts` (add `'common'` to `uses` **iff** the chassis references `@/components/common`)

- [ ] **Step 1:** Copy `PageHeader`, `StatTile` from `workplace-central-cc/apps/web/src/components/common/*` into `template/web/src/components/common/` (kebab-case). Copy `combobox.tsx` from source `components/ui/` into `template/web/src/components/ui/`.
- [ ] **Step 2:** Create `template/shared/common/shared.config.ts`:
```ts
import type { SharedManifest } from '../../../tools/modctl/src/types';
export const manifest: SharedManifest = {
  name: 'common', deps: ['ui'],
  files: ['web/src/components/common/**'],
};
```
- [ ] **Step 3:** Determine if the chassis itself imports `@/components/common` (`grep -rl "@/components/common" template/web/src --include=*.tsx | grep -v components/attendance`). If yes, add `'common'` to `chassis.config.ts` `uses` so GC never collects it while the chassis needs it. (`combobox` needs no catalog change — it's part of the `ui` lib glob.)
- [ ] **Step 4: Verify** `module:doctor` sees the new libs and `bun run module:list` shows `common` under shared libraries:
```bash
bun run module:list 2>&1 | grep -A6 "Shared libraries"
```
Expected: lists `charts`, `common`, `data-table`, `forms`, `ui`.
- [ ] **Step 5: Commit** `git commit -m "feat(common,ui): PageHeader/StatTile common lib + combobox in ui"`

---

## Phase 3 — Prisma + backend (`template/`)

### Task 4: Attendance Prisma models

**Files:**
- Create: `template/api/prisma/schema/attendance.prisma`
- Modify: `template/api/prisma/schema/auth.prisma` (add the `employee` back-relation so the template validates)

- [ ] **Step 1:** Write `template/api/prisma/schema/attendance.prisma` with the four declarations from spec §3 (`Employee`, `enum AttendanceType`, `AttendanceRecord`, `CalendarDay`) — exact model/field names, no `@@map`, `AttendanceRecord.employee` relation with `onDelete: Cascade`, indexes as specified.
- [ ] **Step 2:** Add `employee Employee?` to `model User` in `template/api/prisma/schema/auth.prisma` (the superset must satisfy the Employee→User relation; the identity pin re-adds this to `apps/` on install). Match the existing `customer Customer?` style if present.
- [ ] **Step 3: Verify**
```bash
bun --cwd template/api prisma validate
```
Expected: `The schemas at prisma/schema are valid`.
- [ ] **Step 4: Commit** `git commit -m "feat(attendance): prisma models (Employee, AttendanceRecord, CalendarDay)"`

### Task 5: Backend — port + adapt the NestJS module

**Files:**
- Create: `template/api/src/attendance/**` (from `workplace-central-cc/apps/api/src/modules/attendance/**`, dropping `modules/`)

**Interfaces — Produces:** `AttendanceModule` (from `./attendance/attendance.module`) mounting `EmployeesController` (`attendance/employees`), `RecordsController` (`attendance/records`), `CalendarController` (`attendance/calendar`).

- [ ] **Step 1:** Copy the tree to `template/api/src/attendance/` (`attendance.module.ts`, `attendance.compute.ts`, `attendance.sql.ts`, `records/`, `employees/`, `calendar/` — each with controller + service + `dto/`). Omit `*.spec.ts`.
- [ ] **Step 2:** Fix imports to the chassis: `attendance.module.ts` — drop `imports:[PrismaModule]` (global here); services import `PrismaService` from `../../prisma/prisma.service`; decorators/guards from `../../common/...` (verify exact chassis paths against `template/api/src/ecommerce/**`).
- [ ] **Step 3: Guards** — remove per-controller `@UseGuards(JwtAuthGuard…)` (global guards authenticate every route). **Keep** `@Roles('ADMIN')` on: `EmployeesController` (class), `CalendarController` `PATCH`, `RecordsController` `POST /bulk`. Import `@Roles`, `@CurrentUser` from the chassis common.
- [ ] **Step 4: Scoping (D3)** — rewrite `RecordsService.scopeOf(user)` (and callers) so non-admins resolve their employee in-module:
```ts
// was: user.employeeId (from principal, which the chassis doesn't carry)
private async employeeIdFor(user: AuthUser): Promise<string | null> {
  const emp = await this.prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
  return emp?.id ?? null;
}
// GET: admin → no employee filter; else → where employeeId = (await employeeIdFor(user)) ?? '__none__'
// POST/PATCH: admin may pass employeeId; non-admin → force employeeId = employeeIdFor(user), ignore client value
```
- [ ] **Step 5: Employees link-to-existing (D4)** — in `EmployeesService`: `create(dto)` takes an existing `userId` + profile fields and creates the `Employee` only (delete the User-creation transaction + `DEFAULT_PASSWORD`); `remove(id)` deletes the `Employee` only. Add `findAvailableUsers()` → `GET attendance/employees/available-users` returning chassis Users without an employee (`prisma.user.findMany({ where: { employee: null } })`) for the form picker.
- [ ] **Step 6: Drop time-log (D1)** — in `records.service.ts` remove the `import … from '../../time-log/time-log.compute'`, the `prisma.timeEntry.aggregate` call, `dayLogged()`, and the "attended ≥ logged" 409. Fold the pure helpers it needs (`findOverlap`, `attendedMinutes`, `Segment`) into `attendance.compute.ts`.
- [ ] **Step 7: Roles** — `EMPLOYEE` → `USER` in any `@Roles(...)`, DTO `role` enums, and `AuthUser` role references.
- [ ] **Step 8: Verify** — the module compiles in the chassis:
```bash
cd template/api && bunx tsc --noEmit
```
Expected: exit 0. (No `AttendanceModule` mount yet — that's the apiModules pin.)
- [ ] **Step 9: Commit** `git commit -m "feat(attendance): NestJS module (records/employees/calendar) adapted to the chassis"`

---

## Phase 4 — Frontend (`template/`)

### Task 6: Port the attendance web files

**Files:**
- Create: `template/web/src/app/(app)/attendance/page.tsx`, `template/web/src/components/attendance/*` (12 files), `template/web/src/lib/attendance/schemas.ts`, `template/web/src/lib/time.ts`

- [ ] **Step 1:** Copy `page.tsx` → `(app)/attendance/page.tsx`. Copy `components/attendance/*` (kebab-case per the transform rule); `lib/attendance/schemas.ts` and `lib/time.ts` keep paths.
- [ ] **Step 2:** Update intra-module imports for kebab renames (e.g. `./AttendanceRecordDialog` → `./attendance-record-dialog`). All `@/components/{ui,data-table,charts,common}`, `@/hooks`, `@/lib/{utils,stores,services,time}`, `@tanstack/react-query`, `sonner` resolve against the chassis + Tasks 2–3.
- [ ] **Step 3: Verify**
```bash
cd template/web && bunx tsc --noEmit 2>&1 | grep -E "attendance|components/charts|components/common" || echo "attendance FE resolves"
```
Expected: only the deliberate adaptation gaps from Task 7 remain (employee form / role enum) — note them; no missing-module errors.
- [ ] **Step 4: Commit** `git commit -m "feat(attendance): port the attendance web UI into the module namespace"`

### Task 7: Frontend adaptations + nav pin

**Files:**
- Modify: `template/web/src/components/attendance/{employee-form-dialog,attendance-content}.tsx`, `template/web/src/lib/attendance/schemas.ts`
- Create: `template/web/src/components/attendance/attendance.nav.ts`

- [ ] **Step 1: Employee form (D4)** — in `employee-form-dialog.tsx` replace the email/password identity fields with a `Combobox` populated from `GET attendance/employees/available-users` (add a `useAvailableUsers` query in `use-attendance.ts`) that sets `userId`; keep the employment fields. `EmployeesService.create` now consumes `userId`.
- [ ] **Step 2: Scoping (D3)** — in `attendance-content.tsx` remove `currentEmployeeId = user.id`; for non-admins hide the employee picker in the record/quick dialogs (server infers the employee). Admin path unchanged.
- [ ] **Step 3: Roles** — `template/web/src/lib/attendance/schemas.ts` (and any role checks): `z.enum(['ADMIN','EMPLOYEE'])` → `['ADMIN','USER']`; `roles?.includes('ADMIN')` stays.
- [ ] **Step 4: Nav pin** — write `template/web/src/components/attendance/attendance.nav.ts` mirroring `ecommerce.nav.ts`:
```ts
import { CalendarClock, ClipboardList, Users, CalendarDays } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';
export const attendanceNav: NavSection = {
  id: 'attendance', label: 'Attendance', icon: CalendarClock,
  items: [
    { id: 'att-records', label: 'Records', icon: ClipboardList, path: '/attendance', roles: ['ADMIN', 'USER'] },
    { id: 'att-employees', label: 'Employees', icon: Users, path: '/attendance/employees', roles: ['ADMIN'] },
    { id: 'att-calendar', label: 'Calendar', icon: CalendarDays, path: '/attendance/calendar', roles: ['ADMIN'] },
  ],
};
```
(If Employees/Calendar are tabs within `/attendance` rather than separate routes, point both items at `/attendance` or add the routes — confirm against `attendance-content.tsx`'s view model.)
- [ ] **Step 5: Verify** — full template typecheck clean:
```bash
cd template/web && bunx tsc --noEmit
```
Expected: exit 0 (or only the known pre-existing `calendar.tsx` day-picker warning).
- [ ] **Step 6: Commit** `git commit -m "feat(attendance): link-to-existing employee form, server-scoped records, nav pin"`

---

## Phase 5 — Seed, manifest, install

### Task 8: Seed

**Files:** Create `template/api/prisma/seed-attendance.ts`

- [ ] **Step 1:** Write `seedAttendance(prisma)` (idempotent, mirrors `seedEcommerce`): upsert `admin@codecraft.dev` + `sam@codecraft.dev` as employees, plus ~3 demo employee-users with emails `@attendance.demo` (role `USER`, bcrypt password); Employee profiles for all; ~150 `AttendanceRecord` rows across a fixed month; one `CalendarDay` per day. **No `Date.now()`** — use fixed dates. Extract only attendance data from `workplace-central-cc/apps/api/prisma/seed.ts` (exclude payout/adjustment/time-log).
- [ ] **Step 2: Verify** — imports + typechecks (run after the manifest/pin exist; here just compile):
```bash
cd template/api && bunx tsc --noEmit 2>&1 | grep seed-attendance || echo "seed OK"
```
- [ ] **Step 3: Commit** `git commit -m "feat(attendance): seed-attendance (roster + records + calendar)"`

### Task 9: Manifest + INTEGRATION doc + doctor

**Files:** Create `template/modules/attendance.config.ts`, `template/modules/attendance.md`

- [ ] **Step 1:** Write `attendance.config.ts` exactly per spec §4.1 (`uses: ['ui','data-table','charts','common']`, the 7 `files` globs, pins: identity `User.employee Employee?`, apiModules `AttendanceModule`, nav `attendanceNav`, seed `seedAttendance`, prune `DELETE FROM User WHERE email LIKE '%@attendance.demo'`, empty roles/env).
- [ ] **Step 2:** Write `attendance.md` (INTEGRATION doc) mirroring `ecommerce.md`: install/remove commands, the file table, the pins, `uses`, and the promotion note.
- [ ] **Step 3: Verify**
```bash
bun run module:doctor attendance      # every files glob matches, uses libs exist, pin targets present → exit 0
bun run module:install attendance --dry   # plan: shared libs (ui,data-table,charts,common), N files, 4 pins, db generate→push→seed
```
Expected: doctor exits 0; dry plan is correct and touches nothing.
- [ ] **Step 4: Commit** `git commit -m "feat(attendance): module manifest + INTEGRATION doc"`

### Task 10: Install + verify + round-trip

- [ ] **Step 1: Install** — stop apps dev servers, then:
```bash
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=1 bun run module:install attendance
```
Restart web + api.
- [ ] **Step 2: Verify installed (acceptance, spec §10)** — `:3001/apis/v1/attendance/records|employees|calendar` → 200; browser `/attendance` renders (filters, stat tiles, charts, records table, By-day, dialogs); nav shows **Attendance**; `app_db` has `Employee`/`AttendanceRecord`/`CalendarDay` + `User.employee`; console clean. A non-admin session sees only its own records.
- [ ] **Step 3: Prove remove + reinstall** — commit the install, then `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=1 bun run module:remove attendance` → verify chassis-only (routes 404, tables dropped, `@attendance.demo` users pruned, `charts`/`common` GC'd iff unreferenced, `git diff` on pins byte-clean, `tsc` clean); then `module:install attendance --force` → `git status apps/` clean (byte-clean round-trip).
- [ ] **Step 4: Commit** `git commit -m "test(attendance): install/remove round-trip via the tool"`

---

## Self-Review

- **Spec coverage:** tooling (§5) → T1; shared libs charts/common/combobox (§5) → T2–T3; Prisma + identity (§3) → T4; backend port + D1/D3/D4/roles (§6) → T5; FE port (§7) → T6; FE adaptations + nav (§7) → T7; seed (§8) → T8; manifest/pins (§4) → T9; acceptance (§10) → T10. ✔
- **No TDD:** every task verifies by compile/validate/doctor/dry/round-trip. ✔
- **Type consistency:** `attendanceNav`, `AttendanceModule`, `seedAttendance`, `Employee.userId`, `employeeIdFor`, `available-users`, `uses:['ui','data-table','charts','common']`, prune `@attendance.demo` used consistently across tasks + spec. ✔
- **Ordering:** tooling (T1) precedes shared libs reaching apps/ (T10 install); prisma (T4) precedes backend compile (T5); shared libs (T2–3) precede FE compile (T6). ✔
- **Known port judgment (not placeholders):** exact per-file import fixes are mechanical and compiler-caught (T5/T6 verify by `tsc`/`nest build`); the Employees/Calendar nav routes-vs-tabs shape settles against `attendance-content.tsx` in T7 Step 4.
