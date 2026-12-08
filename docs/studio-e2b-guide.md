# Studio with E2B sandboxes — what you need and how to deploy

Builds run in **E2B sandboxes** (one per project, started in about a second, paused between jobs), the Studio
server stays small, and finished apps and websites run **in each person's browser** (WebContainer + a file database).
This replaces the ECS Fargate workers of `docs/studio-aws-guide.md` (kept there as the alternative).

```
 PEOPLE'S BROWSERS
   Studio UI, and finished apps/websites (Open app → /run/<project>: WebContainer + PGlite, saved as they're used)
        │ HTTPS                                    ▲ live preview while a job runs: https://<port>-<sandbox>.e2b.app
        ▼                                          │
 CORE — one server: Caddy → Studio web + API · MySQL (studio_db) · project files on its disk
   queue, job events, live stream, sign-in, interviews. Runs no build and no app server; it does prepare the browser
   package bundles (see below).
        │ E2B SDK (E2B_API_KEY)                    ▲ builder output line by line + the files it changed (every 3 s)
        ▼                                          │
 E2B — a sandbox per project being worked on (none while nobody builds)
   from the studio-builder template: this repo's code, packages, Chromium (4 vCPU / 8 GB)
   runs the AI builders, the generator, the app's dev servers and checks; apps keep data in PGlite (no MySQL)
```

## How a job runs (`studio/api/src/studio/machine/`)

1. The worker claims a job and asks `MachinesService` for the project's sandbox: the paused one is **resumed**
   (measured 1.0–1.5 s, disk and memory as they were), or a new one is **made** from the template (1.6–2.3 s) and
   gets the project's files and package links (~2 s).
2. Everything the job starts through `proc.ts` (`spawnGroup`, `killGroup`, `alive`, `waitHttp`) runs in the sandbox,
   inside `machineScope`. Paths and env values are rewritten to the sandbox's (`/home/user/studio`).
3. Files the builder writes come back to the server every 3 s, after each process and at the end, to the same paths, so
   the API reads them as before; a file removed in the sandbox is removed on the server. Files the server changes go to
   the sandbox every 3 s and before each process starts (a one-run Build waits for the file saying its Spec ended).
4. The live preview is the sandbox's public address for the app's port.
5. At the end: the job's processes are ended; an app's API is built, its database dumped
   (`studio-data/runtime/projects/<slug>/data`) and its website built for production, all for the browser; then the
   sandbox is **paused** (not billed while paused). "Open app" appears once that is done.
6. Afterwards the workspace shows **"Your app runs in your browser" → Open app**. Data the person saves there is put
   back into the sandbox before the next change, so a change is made to their data.

An app's website and API are on **one address** in the sandbox preview and in the browser (`/apis` proxied by the
website: `APP_API_PROXY`, with `NEXT_PUBLIC_API_URL` empty). In the browser the app is a frame of another site, so the
compiled API's session cookies are sent as `SameSite=None; Secure; Partitioned` there (runtime.service.ts).

A paused sandbox made from older code (the template was rebuilt since) is replaced by a new one on its next job
(`machine/code-version.ts`). Older apps that use MySQL keep the server preview; new apps use the file database.

## Tested (2026-12-01, on a Mac as the core)

| Check | Result |
|---|---|
| Template build (`bun run e2b:template`) | 52–72 s; cached layers reused |
| `app:check booking` inside a sandbox | passes |
| App preview in a sandbox via Studio's services | resumed 1.0 s, preview up in 10 s, web 200, API `/health` 200, sign-up 201 at the `e2b.app` addresses |
| Data handoff to the browser | the sign-up made in the sandbox is in the dump the browser runtime loads |
| Website change job through the real Studio worker | sandbox made 1.6 s, packages 1.5 s, builder ran in the sandbox (no builder process on the Mac), its logs came back, job ended cleanly, sandbox paused |
| Change on a paused project | resumed in 1.0 s |
| Older-code sandbox | replaced by a new one automatically |
| Cancel | `killGroup` stops the process tree in the sandbox (0 left) |
| App view | "Your website runs in your browser" + Open website |

### The App tab hands over without a visible change

When a job is done the sandbox keeps serving the app while its browser copy is prepared (API built, database dumped by the
running API, website built for production; about a minute). The App tab starts the copy behind the frame, opens the same
page as the same demo person, and switches when the copy has drawn it; only then is the sandbox paused (`handover`), or
after 3 minutes, or at once when nobody has the project open. A change goes back to the sandbox: the copy's data is saved
first, the copy stays on screen until the sandbox answers, and the new version's copy takes over when the change is done.
"Open in a new tab" waits until the copy runs. This needs Studio's pages cross-origin isolated (`STUDIO_ISOLATED=1`, set by
deploy.sh with E2B); previews say they may be framed (`STUDIO_FRAMED`), and API pictures are asked for with the session.
Every app shares one browser package bundle (the base project's packages plus every optional one), made when Studio starts.
It is too large to pack on the 8 GB server: build it on a bigger machine (`kit-build.ts`) and copy it to
`studio-data/runtime/kits/<key>` (the gzip files, `kit.json`, and empty files in place of the raw chunks).

**2026-12-09.** A sandbox is a git checkout (`git init` in the template): without `.git`, Tailwind's scanner obeyed
`gen-projects/.gitignore` and every preview and every picture of a sandbox build had no layout classes. The copy for the
browser is prepared from the moment a job passes (beside its last pictures); a tab mounts the shared packages while the build
still runs; the sandbox preview's session cookies are `SameSite=None; Secure; Partitioned` (preview-preload.ts), so signing in
works inside Studio's frame; a change brings the sandbox's frame to the same page and person before it is shown; "Open in a
new tab" opens `/run`, which shows the sandbox's app until its own copy runs and holds the sandbox meanwhile
(`POST …/hold`). Measured locally: the app styled in the App tab the second its build passes; the copy takes over 55–85 s
later; a change is on screen in the sandbox's frame about 25 s after it is asked.

### Tested end to end (2026-12-08, Mac as the core, template `studio-builder-dev`)

- Website: interview → Look, Plan and Build in a sandbox (about 2 min) → running in the browser.
- App: interview → Look, Spec and Build in a sandbox (about 2 min) → sign-in, add a record, Save, and the record still
  there in a new browser session.

## What you need

| # | What | Why | Cost |
|---|---|---|---|
| 1 | **E2B account** (e2b.dev) and an API key — **make a new key** and delete the one shared in chat | runs the builds | Free plan: $100 one-time credit, 20 sandboxes at once, 1-hour sessions. Then ~$0.33/h per running sandbox (4 vCPU/8 GB) ≈ $0.10 per 20-min build; Pro $150/month for longer sessions/more at once |
| 2 | **Claude credentials** for builds: either an Anthropic **API key** (console.anthropic.com, pay per use, set a spend limit) or your subscription's token from **`claude setup-token`** (run on your computer) | the AI builders | per use / your plan |
| 3 | **One Linux server** for the core, **8 GB memory recommended** (t3.large / t4g.large) with **12 GB or more of free disk**. One heavy step still runs on it: the browser package bundle (headless Chrome, about 3 GB memory, one at a time, once per set of packages). Smaller servers (4 GB, 2 GB) have not been tried | Studio web + API + MySQL, bundles | see the AWS pricing calculator |
| 4 | **Google OAuth client** (Google Cloud Console → APIs & Services → Credentials). **Rotate the client secret** (it was in a screenshot) | sign-in | free |
| 5 | Your code on the server: **commit and push** this work to a branch the server can `git clone` | the server runs this checkout | free |
| 6 | Optional: a domain. Without one, `https://studio.<server-ip>.sslip.io` works | address | free / ~$10 a year |
| 7 | WebContainers licence (StackBlitz): free for testing and non-commercial use; a commercial launch needs their licence | apps run in browsers | — |

## Deploy, step by step (AWS EC2, no domain)

1. **Server.** An Ubuntu 22.04/24.04 (ARM or x86) or 26.04 (x86, Google Chrome is used) server with 8 GB memory, a key pair, security group
   allowing SSH (22) from your IP and HTTP/HTTPS (80, 443) from anywhere. Give it an **Elastic IP** so the address
   (and the sslip.io name) never changes.
2. **Code.** `ssh ubuntu@<ip>`, then `git clone <your repo> studio && cd studio && git checkout <your branch>`.
3. **Setup (once).** On a server with older work on it, first `bash deploy/old-data-check.sh record`. Then
   `bash deploy/setup-server.sh` — adds what is missing (Docker only if absent) + MySQL, Node 24, Bun, a browser,
   Caddy, 2 GB swap, and the two services; prints `Studio will be at https://studio.<ip>.sslip.io`. It deletes
   nothing. Studio needs ports 80 and 443 to itself.
4. **Google.** In your OAuth client add Authorised JavaScript origin `https://studio.<ip>.sslip.io` and redirect URI
   `https://api.<ip>.sslip.io/apis/v1/auth/google/callback`.
5. **Secrets.** From your own computer, in your own terminal: `bash deploy/send-secrets.sh ubuntu@<ip> <key.pem>`
   (takes them from your `studio/api/.env`, asks for the Claude key with hidden input and tests it). Or on the server,
   `cp deploy/studio.env.example deploy/studio.env && nano deploy/studio.env`, and fill:
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STUDIO_ADMIN_EMAILS` (your Gmail), **one of** `ANTHROPIC_API_KEY` /
   `CLAUDE_CODE_OAUTH_TOKEN`, and `E2B_API_KEY`. Leave `DOMAIN` empty.
6. **Deploy.** `bash deploy/deploy.sh` (afterwards `bash deploy/old-data-check.sh compare`) — writes the env files (with E2B: `STUDIO_RUNNER=e2b`, `MODCTL_DB=pglite`),
   installs, pushes the schema, builds Studio, **builds the E2B template from this checkout**, restarts the services.
7. **Try it.** Open `https://studio.<ip>.sslip.io`, sign in with Google (your email becomes admin), make a website
   and an app. While building, the preview comes from `…e2b.app`; when done, **Open app** runs it in your browser.
8. **Updates.** `git pull && bash deploy/deploy.sh` (when nobody is building: a restart stops running jobs).

Watch usage in the E2B dashboard (sandboxes, hours) and the Anthropic console (spend).

## Settings (studio/api/.env)

```
STUDIO_RUNNER=e2b                 # builds in sandboxes (unset: on this computer, as on a laptop)
E2B_API_KEY=e2b_…
STUDIO_E2B_TEMPLATE=studio-builder  # the default
CLAUDE_CODE_OAUTH_TOKEN=…         # or STUDIO_CLAUDE_AUTH=api-key + ANTHROPIC_API_KEY
MODCTL_DB=pglite                  # implied by STUDIO_RUNNER=e2b
```

Template size: `STUDIO_E2B_CPU` / `STUDIO_E2B_MEMORY_MB` when running `bun run e2b:template` (defaults 4 / 8192; the
free plan allows up to 8 vCPU / 8 GB).

## Limits and open points

- Free plan sessions are 1 hour; Studio renews a running job's session every 10 minutes up to that cap (builds are
  capped at 45 minutes).
- Paused sandboxes are not cleaned up by Studio yet; delete old ones in the E2B dashboard if needed. The server's copy
  of each project is the source of truth, so deleting one only costs a fresh start (~4 s).
- The live preview inside Studio's frame is on `e2b.app`, another site than Studio: an app shows there, signing in
  inside the frame may not work (opened in its own tab it does). Next: serve previews under Studio's own address.
- Files removed on the server (an undo) are not removed in a resumed sandbox.
- The design "don't repeat" history inside a sandbox sees only its own project and the committed examples.
- The browser runtime opens as its own page (`/run/<project>`), not inside the workspace frame.
- Your code and packages are uploaded to E2B inside the template (not your users' data: that stays on the server and,
  during a job, in that project's sandbox).
