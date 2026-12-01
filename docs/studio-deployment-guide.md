# Deploying Studio

> For the scalable AWS setup (small core + build workers on Fargate + apps running in people's browsers) see
> `docs/studio-aws-guide.md`. This guide is the single-server setup.

How to put Studio on the internet so other people can sign in with Google and build apps and websites,
paying for nothing except Claude. Part 1 is the setup you can do today. Part 2 is where it goes next:
running the generated apps and websites in each visitor's browser (WebContainers), as Bolt.new does.

---

## Quick start: testing without a domain

No domain and no Cloudflare: Studio is reached at `https://studio.<server-ip>.sslip.io`. **sslip.io** is a
free public DNS service that points any `<name>.<ip>.sslip.io` back to `<ip>`, and Caddy gets real HTTPS
certificates for those names from Let's Encrypt automatically (Google sign-in requires HTTPS).

1. **Server**: create the free Oracle VM (Part 1, step 1). Open ports 80 and 443 in its security list.
2. **Claude key**: console.anthropic.com > API keys > create one; set a monthly spend limit in Billing.
3. **Install** (on the server):
   ```bash
   git clone <your repo URL> studio && cd studio
   bash deploy/setup-server.sh          # no argument = no domain; it prints your addresses
   ```
4. **Google**: in your OAuth client, add the two addresses the script printed:
   - Authorised JavaScript origin: `https://studio.<server-ip>.sslip.io`
   - Authorised redirect URI: `https://api.<server-ip>.sslip.io/apis/v1/auth/google/callback`
   - While the consent screen is in **Testing**, add each tester's Gmail under **Test users** (up to 100).
5. **Settings**: `cp deploy/studio.env.example deploy/studio.env && nano deploy/studio.env`, fill in
   `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STUDIO_ADMIN_EMAILS`; leave `DOMAIN` empty.
6. **Start**: log out and back in once, then `bash deploy/deploy.sh`.
7. Open `https://studio.<server-ip>.sslip.io` → **Continue with Google**. The first visit to each address
   takes a few seconds while its certificate is made.

Moving to a real domain later: run `bash deploy/setup-server.sh yourdomain`, follow Part 1 steps 2–3,
set `DOMAIN=yourdomain` in `deploy/studio.env`, and `bash deploy/deploy.sh` again.

---

## Part 1 — Studio online, for free

### What it costs

| Piece | What we use | Cost |
|---|---|---|
| Server | Oracle Cloud **Always Free** ARM VM: 4 CPU cores, 24 GB memory, 200 GB disk | Free forever |
| Database | MySQL 8 in Docker on the same server | Free |
| Domain | Any domain, managed in Cloudflare | ~$10 a year |
| HTTPS, DNS | Cloudflare (free plan) | Free |
| Google sign-in | Google Cloud OAuth client | Free |
| **Claude** | Anthropic API key | **Pay per use**: about $2–4 per website build, more for an app (each run is capped at $12 in Studio > Settings) |

Why Oracle: Studio needs memory. AWS's and Google Cloud's free servers have 1 GB, which is not enough
for even one build. Oracle's free ARM server has 24 GB.

### How it fits together

```
People's browsers ──HTTPS──► Cloudflare  (your domain, *.yourdomain proxied)
                                  │ HTTPS (Cloudflare Origin certificate)
                                  ▼
                     Oracle server: Caddy on port 443
                       studio.yourdomain   → Studio's website   (port 3200)
                       api.yourdomain      → Studio's API       (port 3201)
                       p5100.yourdomain …  → previews           (ports 5100–5999 only)
                       MySQL (local only) · builds · previews · Chromium for screenshots
```

Every address is a subdomain of one domain, so Studio's sign-in, the preview frames and each generated
app's own sign-in work just as they do on `localhost`.

### How many people at once?

- **Using Studio** (signing in, interviews, looking at projects and previews): 15 people is fine.
- **Builds running at the same moment**: about **3** on the free server. Others wait in the queue and start
  when one finishes; a website build takes a few minutes. Set **Studio > Settings > Builds at once** to 3.
- **Claude limits**: a new Anthropic account has low request limits that rise automatically as you spend.
  If builds stall, lower `STUDIO_WRITERS` / `STUDIO_SITE_WRITERS` in `deploy/studio.env`.

### Step 1 — Create the server (Oracle Cloud)

1. Sign up at **cloud.oracle.com** (a card is asked for verification; Always Free resources are not charged).
2. Compute > Instances > **Create instance**:
   - Image: **Ubuntu 24.04**.
   - Shape: **Ampere (VM.Standard.A1.Flex)**, **4 OCPU, 24 GB memory**.
   - Boot volume: **200 GB**.
   - Add your SSH public key.
   - If it says "Out of capacity", try another availability domain or try again later.
3. Networking > the instance's subnet > Security list: add ingress rules for **TCP 80 and 443** from
   `0.0.0.0/0`. Port 22 is already open for SSH.
4. Note the server's **public IP address**.

### Step 2 — Domain and Cloudflare

1. Buy a domain (from Cloudflare Registrar or anywhere) and add it to **Cloudflare** (free plan). Point the
   registrar's nameservers at Cloudflare.
2. Cloudflare > DNS: add two **A** records to the server's IP, both **Proxied** (orange cloud):
   - `studio` → IP
   - `*` → IP (the wildcard: covers `api` and every `p5100`-style preview)
3. Cloudflare > SSL/TLS > Overview: mode **Full (strict)**.
4. Cloudflare > SSL/TLS > Origin Server > **Create certificate**: hosts `yourdomain` and `*.yourdomain`,
   15 years. Keep the page open; the certificate and key go on the server in step 4.

### Step 3 — Google sign-in and Claude

1. **Google Cloud Console** > APIs & Services > Credentials > your OAuth client (or a new "Web application"):
   - Authorised JavaScript origins: `https://studio.yourdomain`
   - Authorised redirect URIs: `https://api.yourdomain/apis/v1/auth/google/callback`
   - OAuth consent screen: while in **Testing**, only the test users you list can sign in. Click
     **Publish app** so anyone with a Google account can.
   - Make a **new client secret** for production (the development one has been shared in screenshots).
2. **console.anthropic.com** > API keys > create a key. In Billing, set a **monthly spend limit**.

### Step 4 — Install Studio on the server

SSH into the server, then:

```bash
git clone <your repo URL> studio && cd studio
bash deploy/setup-server.sh yourdomain          # installs everything (10–15 minutes)
```

Put the Cloudflare Origin certificate in place (from step 2.4):

```bash
sudo nano /etc/caddy/origin.pem      # paste the Origin Certificate
sudo nano /etc/caddy/origin.key      # paste the Private Key
sudo chown caddy:caddy /etc/caddy/origin.* && sudo chmod 600 /etc/caddy/origin.key
sudo systemctl restart caddy
```

Fill in your settings:

```bash
cp deploy/studio.env.example deploy/studio.env
nano deploy/studio.env     # DOMAIN, ANTHROPIC_API_KEY, GOOGLE_CLIENT_ID/SECRET, STUDIO_ADMIN_EMAILS
```

Log out and back in once (so Docker works without sudo), then:

```bash
bash deploy/deploy.sh
```

Open **https://studio.yourdomain**, click **Continue with Google**, and sign in with the email in
`STUDIO_ADMIN_EMAILS`. You are the admin: **Users** is in the avatar menu. In **Settings**, set
**Builds at once** to 3.

### What the scripts do

| File | What it is |
|---|---|
| `deploy/setup-server.sh` | One time: system packages, 8 GB swap, Node 24 (checksum checked), Bun, MySQL in Docker (local only, random root password in `deploy/.mysql.env`), Caddy, Chromium, firewall 80/443, the two services |
| `deploy/deploy.sh` | Every update: writes `studio/api/.env`, `studio/web/.env.local`, `apps/api/.env` from `deploy/studio.env`, keeps JWT secrets across deploys, `bun install`, updates the database schema, builds, restarts |
| `deploy/Caddyfile` | HTTPS and routing with your domain on Cloudflare; previews only on ports 5100–5999, so MySQL and other ports are never reachable |
| `deploy/Caddyfile.nodomain` | The same without a domain (`<ip>.sslip.io`, Let's Encrypt certificates made on first visit, only for preview names) |
| `deploy/mysql.compose.yml` | MySQL 8, bound to 127.0.0.1 |
| `deploy/studio-api.service`, `deploy/studio-web.service` | systemd services (restart on failure) |
| `deploy/studio.env.example` | The values only you can fill in |

Studio's own settings for a deployed server (written by `deploy.sh`):
`STUDIO_WEB_URL=https://studio.yourdomain`, `STUDIO_PREVIEW_URL=https://p{port}.yourdomain`,
`COOKIE_SECURE=true`, `STUDIO_CLAUDE_AUTH=api-key`. With `STUDIO_WEB_URL` on a real domain, the API only
accepts calls from Studio's own website, and its Swagger page is off.

### Updating Studio

```bash
cd ~/studio && git pull && bash deploy/deploy.sh
```

A restart stops builds that are running (they can be continued afterwards), so update when no one is building.

### Backups

```bash
# database (Studio + every generated app)
docker exec studio-mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --all-databases' | gzip > ~/backup-$(date +%F).sql.gz
# projects' files
tar czf ~/projects-$(date +%F).tgz specs site-specs gen-projects gen-sites studio-data --exclude=node_modules --exclude=.next
```

Copy them off the server now and then (Cloudflare R2 has 10 GB free).

### Watching it

- Logs: `journalctl -u studio-api -f`, `journalctl -u studio-web -f`
- Memory and disk: `free -h`, `df -h`. Previews stop after 30 idle minutes; each app's `.next` cache is
  deleted when its preview stops.
- Services: `systemctl status studio-api studio-web caddy`

### Known limits of this setup

- **Screenshots during app builds** are taken by opening the app at `localhost` on the server. On a deployed
  server the app's API is called at its public address, so pages behind sign-in may photograph as signed out.
  Builds still finish, and people's own previews work.
- Everything runs on one server: a restart stops running builds, and the server's 24 GB caps simultaneous builds.
- Generated code runs on the server itself. Fine for people you invite; before opening Studio to anyone on
  the internet, do Part 2's sandboxing first.

---

## Part 2 — Where it goes next: previews in the visitor's browser

Today every preview is a `next dev` server on our machine (1–1.5 GB each, plus an API and a database for
apps). The fastest AI builders avoid that.

### What others do, and what we take

| Product | How it runs generated projects | What we take |
|---|---|---|
| **Bolt.new / bolt.diy** (StackBlitz) | **In the user's browser** with WebContainers (Node.js compiled to WebAssembly). The server only runs the AI | Website previews in the browser: our server memory per preview drops to zero |
| **Lovable** | A small **microVM per project** (Fly.io, Firecracker), started when needed, stopped when idle | Throwaway sandboxes for app builds, so builds never run on the Studio server |
| **Google AI Studio** | One click deploys the app as its own **Cloud Run** service that scales to zero | A **Publish** button for apps |
| **Vercel v0, Netlify** | Published sites are static files on a CDN | Publish websites to a CDN (Cloudflare Pages: free) |
| **Firebase Studio** | A full VM per workspace with a config file describing it | A manifest per kit describing what to install and start |

### What our code allows (checked in this repo)

- **Websites are ready for it.** A website build does not need a running site (`STUDIO_SITE_CHECKS=none`, the
  default, only type-checks), and a site has no database. Its stack (Next.js 16, three.js, Tailwind 4) can run
  in a WebContainer with Next's `--webpack` mode and the WebAssembly builds of SWC, Tailwind's engine and
  lightningcss.
- **App builds need a server.** Every build round pushes and seeds MySQL and checks the running app
  (`studio/builder/src/spec-run.ts`, `pages-run.ts`, `studio/api/src/studio/jobs/worker.service.ts`). So app
  builds move to sandboxes, and only an app's preview *after* the build can move to the browser.
- **Apps in the browser need a browser database.** The generated API uses MySQL over the network, which a
  browser cannot reach. In the browser it would use **PGlite** (Postgres compiled to WebAssembly) through
  its Prisma adapter, which means the generator (`tools/modctl`) first needs a Postgres target.

### Phases

| Phase | What changes | Result |
|---|---|---|
| **2. Websites in the browser** | Studio's preview page boots a WebContainer, mounts a prebuilt snapshot of the kit's dependencies plus the site's files, runs `next dev --webpack`, and receives the AI's file changes live. The server stops starting site previews. Publish = static build to Cloudflare Pages | Website previews cost the server nothing; 15 people can watch their sites at once |
| **3. App builds in sandboxes** | Each app build runs in a throwaway microVM (Fly Machines / E2B) with its own MySQL; idle app previews sleep after 5 minutes. AI writers become plain API calls instead of one process each | The Studio server stays small; 15 builds at once is a matter of sandbox minutes, not server memory |
| **4. Apps in the browser** | Postgres target in the generator, PGlite in the browser, Nest API and Next both inside the WebContainer | No server cost for app previews either |

### Before starting Phase 2

- **Licence:** WebContainers are free for non-commercial and open-source use; a paid product needs
  StackBlitz's commercial licence. Settle this first.
- **One-day trial:** boot a WebContainer with one existing site from `gen-sites/` and a snapshot of
  `studio/sitekit`'s dependencies; measure snapshot size, time to first page, tab memory, in Chrome, Edge,
  Firefox and Safari. Go or no-go on those numbers.
- **Cross-origin isolation:** the preview page needs `Cross-Origin-Embedder-Policy: credentialless` and
  `Cross-Origin-Opener-Policy: same-origin`, set on that route only so the rest of Studio is unaffected.
- **Fallback:** older Safari, phones and low-memory machines keep the server preview from Part 1.

### Sources

- WebContainer API: https://developer.stackblitz.com/platform/api/webcontainer-api, licence: https://webcontainers.io/enterprise
- How Bolt.new works: https://posthog.com/newsletter/inside-bolt-dot-new
- Next.js on WebAssembly needs webpack, not Turbopack: https://nextjs.org/docs/app/api-reference/turbopack
- Prisma 7 driver adapters (PGlite): https://prisma.io/docs/orm/overview/databases/database-drivers
- PGlite: https://github.com/electric-sql/pglite
- Google AI Studio deploys to Cloud Run: https://ai.google.dev/gemini-api/docs/aistudio-deploying
- Sandbox pricing compared: https://fly.io/learn/ai-sandbox-pricing/
- Cross-origin isolation for WebContainers: https://blog.stackblitz.com/posts/bringing-webcontainers-to-all-browsers/
