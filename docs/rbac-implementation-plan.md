# PRD — Real RBAC for CodeCraftStarter (roles-only, httpOnly cookies + refresh)

> Status: **implemented.** All six phases shipped and verified end-to-end
> (see the "Auth & RBAC" section of `CLAUDE.md` for the day-to-day reference).

## Context

CodeCraftStarter's RBAC is currently **cosmetic and unwired**: the NestJS API (`apps/api`) is a
skeleton with no auth (only `GET /apis/v1/health`, a placeholder `Example` Prisma model), and the
Next.js app "logs in" with a fake `demo-token-<role>` and renders the sidebar from a hardcoded
`getMenuSectionsForRoles(['ADMIN','USER'])` constant that ignores the real user. The frontend
service/store layer is already backend-shaped (`auth.store.ts` has `User.roles: string[]`,
`auth.service.ts` calls `/auth/login|register|me|logout`, `AuthGuard` supports `requiredRoles`), so
the work is to **build the real backend boundary and wire the existing frontend to it**.

Target usage: the owner builds **medical apps** on this starter. Access rules are **fixed in code**
(changing a permission means rebuilding), and there is **no per-user data ownership** ("only see your
own record") requirement. This points to a **roles-only, code-defined** model — not a runtime
permission system and not row-level ownership scoping.

Outcome: a clean, secure-by-default auth foundation — JWT in **httpOnly cookies with refresh
rotation**, a global auth guard, `@Roles('ADMIN')` for admin-gated endpoints, and the frontend
menu/routes gated by the signed-in user's real roles — that every future medical app inherits.

## Decisions (locked)

| Decision | Choice | Why |
|---|---|---|
| RBAC model | **Roles-only, scalar Prisma `enum Role`, `@Roles()` guards in code** | Access changes via rebuild; medical apps = a few fixed roles. No runtime permission tables. |
| Ownership / row-level | **Not included** (documented seam only) | No per-user data ownership needed. |
| Session | **httpOnly cookies (access + refresh) with rotation + server-side revocation** | Chosen for a real, production-leaning foundation; also enables edge middleware guards. |
| Route enforcement | **Backend guards (authority) + wired client + `middleware.ts` edge gate** | Cookies are readable at the edge (localStorage wasn't), so middleware can fast-gate admin routes. |
| Demo login | **Keep the two buttons, backed by real seeded accounts** | Preserves the polished UX while exercising the real auth path. |

## Architecture / contracts

- **Roles:** `enum Role { ADMIN USER }` (scalar, one role per user). Extend by adding enum members
  (e.g. `DOCTOR`, `NURSE`) + rebuild — matches the "rebuild to change access" workflow. Guards use
  `@Roles('ADMIN', 'DOCTOR', …)`.
- **JWT claims:** access `{ sub, role }` (~15m TTL); refresh `{ sub, jti }` (~7d TTL), `jti` matched
  to a DB row for rotation/revocation.
- **Cookies (httpOnly, `SameSite=Lax`, `Secure` in prod):** `access_token` (path `/`), `refresh_token`
  (path `/apis/v1/auth`). Web `:3000` → API `:3001` are same-site on `localhost` (cookies ignore
  port), so Lax works in dev; document `SameSite=None; Secure` for cross-site prod.
- **`/auth/login` response body:** `{ user: { id, email, firstName, lastName, fullName, roles: string[] }, expiresAt }`
  — **no token in the body** (it's in the cookie). `roles` is a **one-element array** `[role]` (the
  single most important contract detail; the frontend `User.roles` is already `string[]`).
- **`/auth/me`:** returns `{ user }` — the frontend's source of truth on load (JS can't read the
  httpOnly cookie), replacing "trust the persisted token".
- **Boundary of truth:** the **backend global guard** is authoritative. `middleware.ts` and
  `AuthGuard` are fast/UX layers, not the security boundary.

---

## Phase 0 — Dependencies & environment

**Modify** `apps/api/package.json`: add `@nestjs/jwt`, `@nestjs/passport`, `passport`, `passport-jwt`,
`bcryptjs`, `cookie-parser`; dev: `@types/passport-jwt`, `@types/bcryptjs`, `@types/cookie-parser`.
(Use `bcryptjs` — no native build, matches the reference.)

**Modify** `apps/web/package.json`: add `jose` (verify JWT in middleware).

**Modify** `apps/api/.env` + `.env.example`: add `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
`JWT_ACCESS_TTL="15m"`, `JWT_REFRESH_TTL="7d"`, `COOKIE_SECURE="false"` (dev). Keep `DATABASE_URL`,
`PORT=3001`. (Also fix the `.env` vs `.env.example` DB-password mismatch noted in setup — `root`.)

**Modify** `apps/web/.env.local`: add server-only `AUTH_JWT_SECRET` (= `JWT_ACCESS_SECRET`, **not**
`NEXT_PUBLIC_*`) for middleware verification; remove the stale `NEXT_PUBLIC_MOCK_AUTH` + its
missing-file comment. Keep `NEXT_PUBLIC_API_URL=http://localhost:3001`.

**Verify:** `bun install` resolves; both apps still boot.

## Phase 1 — Prisma schema + seed

**Modify** `apps/api/prisma/schema.prisma` — replace `Example` with:
- `enum Role { ADMIN USER }`
- `model User { id String @id @default(cuid()); email @unique; passwordHash; firstName; lastName;
  role Role @default(USER); isActive Boolean @default(true); createdAt; updatedAt; refreshTokens RefreshToken[] }`
  (`fullName` derived in the service, not stored.)
- `model RefreshToken { id (jti); userId; user; tokenHash; expiresAt; revoked Boolean @default(false); createdAt }`
  for rotation + revocation.

**Modify** `apps/api/prisma/seed.ts` — idempotent `upsert` by email creating the two demo accounts the
login page uses, with `bcrypt.hashSync(pw, 10)`:
- `admin@codecraft.dev` / `admin123` → `ADMIN` (Alex Morgan)
- `sam@codecraft.dev` / `user123` → `USER` (Sam Rivera)

**Verify:** `bun --cwd apps/api prisma:generate && prisma:push && prisma:seed`; `prisma studio` shows
two users with hashed passwords.

## Phase 2 — Backend auth module

Reuse the reference at `workplace-central-cc/apps/api/src/modules/auth/*` and `.../common/{guards,decorators}/*`
(strip `employee`/`employeeId`/`permissions`; point PrismaService import at this repo's global
`src/prisma/prisma.service.ts`; add cookies + refresh).

**Create** under `apps/api/src/`:
- `auth/auth.module.ts` — `PassportModule` + `JwtModule` (async, secrets/TTLs from `ConfigService`);
  providers `AuthService`, `JwtStrategy`; exports `AuthService`.
- `auth/auth.controller.ts`:
  - `POST auth/login` `@Public()` — `LoginDto` → sets both cookies via `@Res({passthrough:true})`,
    returns `{ user, expiresAt }`.
  - `POST auth/refresh` `@Public()` — reads `refresh_token` cookie → rotates (verify+revoke old jti,
    issue new pair, set cookies), returns `{ user, expiresAt }`.
  - `GET auth/me` — protected; `@CurrentUser()` → `{ user }`.
  - `POST auth/logout` `@Public()` `@HttpCode(204)` — revoke refresh row + clear both cookies.
  - `@ApiTags('auth') @ApiBearerAuth()`.
- `auth/auth.service.ts` — `login` (bcrypt `compareSync` + `isActive`, else `UnauthorizedException`);
  `issueTokens(user)` (sign access+refresh, persist `RefreshToken` hash); `rotate(refreshToken)`;
  `revoke(jti)`; `session(userId)`; `toSessionUser(u) → { …, fullName, roles: [u.role] }`;
  `durationMs()` helper for absolute `expiresAt`.
- `auth/dto/login.dto.ts` — `@IsEmail() email`, `@IsString() @MinLength(1) password` (global
  `ValidationPipe` already enforces).
- `auth/strategies/jwt.strategy.ts` — `PassportStrategy(Strategy)`; **custom `jwtFromRequest` reads
  `req.cookies['access_token']`** (falls back to Bearer for API tooling); `validate({sub,role}) → {id:sub, role}`.
- `common/guards/jwt-auth.guard.ts` — `AuthGuard('jwt')` overridden to honor `@Public()` via `Reflector`.
- `common/guards/roles.guard.ts` — no-op when no `@Roles`, else require `user.role ∈ roles` → `403`.
- `common/decorators/{roles,public,current-user}.decorator.ts` — `@Roles(...Role[])`, `@Public()`,
  `@CurrentUser()` returning `{ id, role }`.

**Verify:** `POST /apis/v1/auth/login` (admin) sets `Set-Cookie` for access+refresh and returns
`{user:{…,roles:['ADMIN']}, expiresAt}`; wrong password → 401; `/auth/refresh` with the cookie
returns a new pair; `/auth/logout` clears cookies.

## Phase 3 — Secure-by-default guards + cookie parsing + example endpoints

**Modify** `apps/api/src/main.ts` — `app.use(cookieParser())` (before routes). CORS
`credentials:true` + reflected origin already set.

**Modify** `apps/api/src/app.module.ts` — import `AuthModule`; register **two global guards** (order
matters — JWT first):
```ts
providers: [
  { provide: APP_GUARD, useClass: JwtAuthGuard },
  { provide: APP_GUARD, useClass: RolesGuard },
]
```
Every route is now authenticated unless `@Public()`; `@Roles()` enforced wherever present. (This is the
key improvement over the reference's opt-in guards.)

**Modify** `apps/api/src/health.controller.ts` — add `@Public()`.

**Create** `apps/api/src/users/users.controller.ts` (small, demonstrates the pattern + backs the admin
UI): `GET users` `@Roles('ADMIN')` → user list; one plain authenticated `GET` with no `@Roles` to show
the auth-only default.

**Verify:** `/health` open; any other route without a cookie → 401; `USER` token on an
`@Roles('ADMIN')` route → 403; `ADMIN` → 200; Swagger `/apis/v1/docs` shows the padlock.

## Phase 4 — Frontend: cookie session rework

**Modify** `apps/web/src/lib/services/api-client.ts` — add `credentials: 'include'` to every request;
**remove** `getAuthToken()`/Bearer header/localStorage token. On `401` (non-`skipAuth`): call
`POST /auth/refresh` (`skipAuth`, `credentials:'include'`); on success **retry the original request
once**; on failure clear the store + `window.location.href='/login'`. Keep the `/apis/v1` prefix.

**Modify** `apps/web/src/lib/stores/auth.store.ts` — the token is no longer JS-readable. Drop `token`
and localStorage `authToken` writes; keep `user` (persisted for instant menu/role UX) + `isAuthenticated`
+ `hasHydrated` + `isLoading`. `login(user)` sets user; `logout()` calls `authService.logout()` then
clears user. `hasRole`/`hasAnyRole` unchanged. `isTokenExpired` becomes optional (server owns expiry).

**Modify** `apps/web/src/lib/services/auth.types.ts` — collapse the rich `BackendUser`/role/permission
join types + `transformUser` to the flat contract: `BackendUser = { id,email,firstName,lastName,
fullName?, roles: string[] }`; `transformUser` ≈ identity. `LoginResponse = { user, expiresAt }` (no
`accessToken`). Leave a one-line comment marking `roles: string[]` as the future-permissions seam.

**Create** `apps/web/src/components/auth/AuthProvider.tsx` — on mount calls `authService.getProfile()`
(`GET /auth/me`) to establish/refresh the session from the cookie and set/clear `user`; set
`isLoading` accordingly. **Mount** it in `apps/web/src/app/template/layout.tsx` (inside `AuthGuard`), so
the app trusts the server, not just persisted state.

**Verify:** login sets cookies (DevTools → Application → Cookies), reload keeps the session via
`/auth/me`, an expired access token silently refreshes on the next API call, logout clears cookies.

## Phase 5 — Frontend: RBAC wiring

**Modify** `apps/web/src/components/shell/app-shell.tsx` — remove the module-level
`const sections = getMenuSectionsForRoles(['ADMIN','USER'])`; inside the component derive from live
roles: `const roles = useAuthStore(s => s.user?.roles ?? []); const sections = useMemo(() =>
getMenuSectionsForRoles(roles), [roles])`; pass `sections` into `NavLinks` as a prop.

**Modify** `apps/web/src/config/menu.config.ts` — change the `users` and `roles` items from `roles: ALL`
to `roles: ['ADMIN']` (leave the rest `ALL`). The existing filter then hides the admin items for
non-admins automatically.

**Create** `apps/web/src/app/template/admin/layout.tsx` — wrap admin pages with
`<AuthGuard requiredRoles={['ADMIN']}>` (nests under the parent auth-only guard).

**Modify** `apps/web/src/components/auth/AuthGuard.tsx` — change the role-fail redirect from
`/template/dashboard` to **`/template/system/403`** (existing but unused page).

**Create** `apps/web/src/middleware.ts` — edge fast-gate for `/template/admin/*`: read the
`access_token` cookie, `jose.jwtVerify` with `AUTH_JWT_SECRET`; if `role !== 'ADMIN'` →
redirect `/template/system/403`; if absent/expired → allow through (client `AuthProvider` +
api-client refresh handle it — the backend guard remains the true boundary). `matcher:
['/template/admin/:path*']`.

**Modify** `apps/web/src/app/(auth)/login/page.tsx` — rewire `quickLogin` to call the **real**
`authService.login` with the seeded creds (`admin@codecraft.dev/admin123`, `sam@codecraft.dev/user123`)
instead of the fake token; delete the inline `demoUsers` map (keep the two buttons). The existing
`onSubmit` real path stays. Remove the dead `/register` + `/forgot-password` links (no backend).

**Verify (end-to-end, both servers):** as `USER` — admin section absent from sidebar; direct nav to
`/template/admin/users` → `/template/system/403` (middleware) and `GET /users` → 403. As `ADMIN` —
admin section visible, pages load, API returns data. Reload persists via `/auth/me`; logout clears
cookies and bounces to `/login`.

## Phase 6 — Verification & docs

- Manual E2E per the checks above (browser + Swagger).
- **Modify** `CLAUDE.md` — document: the roles model, how to **add a role** (extend `enum Role` + guard
  + rebuild), the cookie/refresh flow, and the two extension seams (below).
- Optional: 2–3 backend guard tests (project skips per-step tests by default — add only if wanted).

---

## Reuse (don't reinvent)
- Backend module shape, guards, decorators: `workplace-central-cc/apps/api/src/modules/auth/*` and
  `.../common/{guards,decorators}/*` (strip employee/permissions; add `@Public`, cookies, refresh, `APP_GUARD`).
- Frontend already-correct pieces: `auth.store.ts` (`hasRole`/`hasAnyRole`), `AuthGuard` (`requiredRoles`),
  `menu.config.ts` (`getMenuSectionsForRoles`), `api-client` (`/apis/v1` builder, 401 hook).

## Out of scope (documented extension seams)
- **Permissions (capability-level, runtime-configurable):** intentionally omitted — access is code-defined.
  Seam: the guard already keys off role; a `@Permissions()` policy guard can layer on later without
  touching auth. Delete the abandoned permission types rather than carry them.
- **Ownership / row-level ("see only your own"):** omitted (no per-user data). Seam: add `ownerId` to a
  model + a small `ownerScope(user)` helper spread into Prisma `where` (admins → `{}`). Document, don't build.

## Open items / risks
- **Shared access secret** between API and web-middleware (`AUTH_JWT_SECRET === JWT_ACCESS_SECRET`),
  server-side only. Acceptable in a monorepo; alternative is a `/auth/verify` hop (rejected: per-nav latency).
- **Refresh rotation adds a `RefreshToken` table + revocation** — the one genuinely heavier piece; it's the
  cost of the chosen "cookie + refresh" robustness. A stateless refresh JWT (no table, no revocation) is a
  lighter fallback if desired.
- **Prod cookie attributes** (`SameSite=None; Secure`, correct domain) must be set when web/api are
  cross-site; dev (`localhost`) uses `Lax`.
