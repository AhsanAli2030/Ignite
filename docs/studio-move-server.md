# Moving Studio to another server

Studio as deployed (2026-12-01 → 2026-12-10, EC2 `13.203.231.195`, Mumbai): one Ubuntu server runs Caddy, Studio's web
(:3200) and API (:3201) as systemd services and MySQL 8.4 in Docker (`studio_db`); every build runs in an **E2B**
sandbox (`STUDIO_RUNNER=e2b`, template `studio-builder`), and finished apps and websites run in people's browsers
(WebContainer on PGlite, `MODCTL_DB=pglite`). The sandboxes and the template live in the E2B account, not on the
server, so a new server with the same E2B key carries on with them.

Three pieces, all run from your own computer:

| | What it does |
|---|---|
| `deploy/backup-server.sh` | copies everything git does not hold from a running server into one folder here |
| `deploy/terraform/` | makes a new server on AWS (network, firewall, key, EC2, Elastic IP, daily disk snapshots) and, given a backup, restores it |
| `deploy/restore-server.sh` | installs Studio on any fresh Ubuntu server and brings back the code, database, files and settings, then checks them |

(`deploy/aws/` is a different, planned design with ECS workers and EFS; it is not what ran.)

## 1. Back up the old server

```bash
bash deploy/backup-server.sh ubuntu@13.203.231.195 "~/Downloads/mehdi-server-16x-mumbai 1.pem" ~/studio-server-backup-20261210 --with-old-data
```

| File | Holds |
|---|---|
| `studio_db.sql.gz` | the Studio database (users, accounts, projects, briefs, messages, build jobs and their events, usage, settings) |
| `studio-data.tar.gz` | `specs/` and `gen-projects/` that git does not track, `gen-sites/`, `site-specs/`, `studio-data/` (job folders, browser kits in `runtime/`, thumbnails, caches). No `node_modules`. |
| `config.tar.gz` | `studio/api/.env`, `studio/web/.env.local`, `apps/api/.env`, `deploy/studio.env` (every secret: Claude, E2B, Google, Pixabay, Sketchfab, JWT), `deploy/.mysql.env`, Caddy and the systemd units, the GitHub deploy key, and `tmp/cfgmeta/` (git commit and branch, OS, Node, Bun) |
| `row-counts.txt`, `SHA256SUMS` | what the restore checks itself against |
| `old-data/` (`--with-old-data`) | what was on the server before Studio: `/deployments` (the old MySQL data folder), `~/deployments`, `~/charms-rpm-frontend`, `~/rpm-frontend-mehdi.tar.gz`, `~/.aws`, the stop record, the old containers' settings (`containers.inspect.json`) and their non-public images (`image-*.tar.gz`, `docker load -i`) |

The folder holds secrets: it is readable by you only, and must never go into git.

## 2. Make the new server

Needs Terraform ≥ 1.7 and AWS credentials (`aws configure`, `AWS_PROFILE`, or `AWS_ACCESS_KEY_ID` +
`AWS_SECRET_ACCESS_KEY`).

```bash
cd deploy/terraform
cp terraform.tfvars.example terraform.tfvars     # key, region, size, backup_dir
terraform init
terraform test                                   # checks the configuration against a mocked AWS: nothing is made
terraform apply
```

With `backup_dir` set, the apply ends by running the restore (about 20–30 minutes: packages, Chrome, the build, the
E2B template). Stop the old server's Studio first (`sudo systemctl stop studio-api studio-web`): only one Studio may
drive the E2B sandboxes. Without `backup_dir` only the server is made; restore it by hand with the printed
`restore_command`.

Defaults: `t3.large` (what ran), Ubuntu 26.04, a 60 GB encrypted gp3 disk (the old 28 GB was always short), SSH from
anywhere (narrow `ssh_cidrs` to your address), 80/443 open, 7 daily snapshots of the disk.

## 3. Restore (what `backup_dir` runs, or by hand on any Ubuntu server)

```bash
bash deploy/restore-server.sh ubuntu@<new-ip> <key.pem> ~/studio-server-backup-20261210            # sslip.io
bash deploy/restore-server.sh ubuntu@<new-ip> <key.pem> ~/studio-server-backup-20261210 --domain example.com
```

1. checks the backup's checksums; waits for the server and its first apt run
2. puts the GitHub deploy key in place and clones the branch (sparse, without `site-research/`) at the commit the old
   server ran (`--latest`: the branch's newest)
3. writes the env files back (the same MySQL password and JWT secrets, so sign-ins stay valid)
4. runs `deploy/setup-server.sh` (Docker, MySQL 8.4, Node 24, Bun, Chrome, Caddy, swap, services)
5. swaps the old address for the new one in the env files; loads the database and checks every table's row count
6. unpacks the Studio files and checks every file arrived
7. runs `deploy/deploy.sh` (dependencies, schema, build, E2B template, restart) and checks the health page, the sign-in
   page and the three services

`--test` makes a copy that never touches the real E2B sandboxes (the E2B key is left out; builds would run on the
server itself). It was used to prove the restore on a local VM.

## 4. After the restore

- **Google sign-in**: add the new origin and redirect URI (printed by the restore and by `terraform output google_oauth`)
  to the OAuth client in Google Cloud Console. Until then only the new address's Google sign-in fails.
- **Previews** are `https://p<port>.<new-ip>.sslip.io`, worked out from the settings: links in old build logs still show
  the old address, and that is harmless.
- **The shared app kit** (`studio-data/runtime`) comes back with the files. Rebuild it on the Mac and upload it when
  `apps/*/package.json` or the engine versions change (the server's headless Chrome times out packing it).
- **Updating later** is as before: `cd ~/studio && git checkout bun.lock && git pull && bash deploy/deploy.sh`.
- **Old data**: put a folder back with `sudo tar -xzf old-data/folders.tar.gz -C / <path>`, an image with
  `gunzip -c old-data/image-….tar.gz | sudo docker load`.
