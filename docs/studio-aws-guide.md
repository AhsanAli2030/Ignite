# Studio on AWS — step by step

> **Builds now run on E2B sandboxes instead of ECS Fargate** (`docs/studio-e2b-guide.md`): one small server and an
> E2B key, no VPC/EFS/ECR/Terraform. This guide's ECS workers stay as the alternative if you ever want builds inside
> your own AWS account.

The architecture: a small always-on **core** server (Studio's website, API and MySQL), **build workers** on ECS Fargate
that exist only while something is being built, and the generated **apps and websites running in each person's
browser** (WebContainers, with apps keeping their data in a file database). Design and test results:
`docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md`.

```
 People's browsers ── run the generated apps/sites themselves (WebContainer + PGlite)
        │ HTTPS
 CORE  (EC2 t4g.medium, always on)  Caddy → Studio web + API (STUDIO_ROLE=web) · MySQL (studio_db) · worker scaler
        │ starts/stops                         │ shared project files (EFS)
 WORKERS (ECS Fargate Spot, 0…N, STUDIO_ROLE=worker) — take jobs from the database queue, run the AI builders
```

## What it costs (estimates; check the AWS pricing calculator for your region)

| Item | When | ~Cost |
|---|---|---|
| Core `t4g.medium` + 40 GB disk + public IP | always | ~$30/month |
| EFS (project files) | always | ~$0.30 per GB-month (a few GB) |
| Workers: 4 vCPU / 8 GB Fargate Spot | only while building | ~$0.02–0.05 per build |
| Generated apps and websites | in the visitor's browser | $0 |
| Claude (Anthropic API) | per build | ~$2–4 per website, more per app |

A quiet month is about **$30–35** of AWS. Fifteen people building is still mostly the Claude bill.

## What is already built and tested (locally)

| Piece | Where | Tested |
|---|---|---|
| Generated apps on a file database (`--db=pglite`) | `tools/modctl`, `apps/api/src/prisma/*` | booking 12/12, capprobe 53/53, shopcart 37/37, chat+calls 40/40 |
| Browser runtime page `/run/<project>` | `studio/web/src/components/studio/runtime/*` | app runs in the browser; data saved; a **fresh** browser restores it (10.5 s start) |
| Package kits built once per set of packages | `studio/builder/src/runtime/kit-build.ts`, `studio/api/src/studio/runtime/*` | 10 min first time (98.5 MB gzipped), then cached |
| Web / worker roles, heartbeats, cross-process cancel, event stream from the database | `studio/api/src/studio/jobs/*` | worker runs a job, web streams it; dead worker's job failed; cancel via web stops the worker |
| Worker scaler (0…N from the queue) | `studio/api/src/studio/cloud/worker-scaler.ts` | decision rules checked |
| AWS infrastructure | `deploy/aws/*.tf` | `terraform validate` passes |
| Image | `deploy/aws/Dockerfile`, `entrypoint.sh`, `push-image.sh` | not yet built on AWS |

## Before you start (once)

1. **AWS account** — sign up at aws.amazon.com (Paid plan; the new-account credits cover the first months).
2. **Protect it** — turn on MFA for the root user; create an IAM user (or IAM Identity Center user) with admin rights
   for daily use, and sign in with that from now on.
3. **Region** — Asia Pacific (Mumbai) `ap-south-1`.
4. **Fargate quota** — Service Quotas → AWS Fargate → *Fargate On-Demand vCPU* and *Fargate Spot vCPU* → request **64**.
   New accounts start very low; approval can take a day.
5. **On your Mac** — install the AWS CLI and Terraform (`brew install awscli terraform`), then `aws configure` with your
   IAM user's access key and region `ap-south-1`. Docker (Colima or Docker Desktop) for building the image.
6. **Claude** — an Anthropic API key (console.anthropic.com) with a monthly spend limit.
7. **Google sign-in** — your OAuth client; production URLs are added in step 5 below.

## Step 1 — Create the infrastructure

```bash
cd deploy/aws
cat > studio.tfvars <<'EOF'
domain             = "<your domain, or <ip>.sslip.io after step 2>"
ssh_public_key     = "<contents of ~/.ssh/studio_oracle.pub>"
ssh_cidr           = "<your public IP>/32"
alert_email        = "<your email>"
monthly_budget_usd = "60"
worker_secrets = {
  ANTHROPIC_API_KEY  = "<your key>"
  DATABASE_URL       = "mysql://studio:<password>@<core private IP>:3306/studio_db"   # filled after step 2
  JWT_ACCESS_SECRET  = "<same as the core's>"
  JWT_REFRESH_SECRET = "<same as the core's>"
}
EOF
terraform init
terraform apply -var-file=studio.tfvars
```

It prints the core's public and private IP, the ECR address and the scaling settings. (`studio.tfvars` is git-ignored.)

## Step 2 — Set up the core server

```bash
ssh -i ~/.ssh/studio_oracle ubuntu@<core_public_ip>
git clone <your repo> studio && cd studio
# the project folders live on EFS (mounted at /mnt/studio by Terraform's start script)
for d in specs site-specs gen-projects gen-sites studio-data; do sudo mkdir -p /mnt/studio/$d; sudo chown ubuntu /mnt/studio/$d; rm -rf $d; ln -s /mnt/studio/$d $d; done
bash deploy/setup-server.sh            # no domain: https://studio.<ip>.sslip.io
```

MySQL must accept the workers (it only listens on the server itself by default): in `deploy/mysql.compose.yml` change
`127.0.0.1:3306:3306` to `3306:3306` (the security group only lets workers in), create a `studio` user for them, and put
its URL in `worker_secrets.DATABASE_URL`, then `terraform apply` again.

Fill `deploy/studio.env` as in `docs/studio-deployment-guide.md`, and add to `studio/api/.env`:

```
STUDIO_ROLE=web                 # the core serves; workers build
MODCTL_DB=pglite                # new apps use the file database, so they run in browsers
STUDIO_SCALER=ecs               # the four lines Terraform printed as worker_scaling_env
STUDIO_ECS_REGION=ap-south-1
STUDIO_ECS_CLUSTER=studio
STUDIO_ECS_SERVICE=studio-worker
STUDIO_MAX_WORKERS=10
```

Then `bash deploy/deploy.sh`.

## Step 3 — Build and push the worker image

From your Mac (repo root):

```bash
bash deploy/aws/push-image.sh
cd deploy/aws && terraform apply -var-file=studio.tfvars -var image_tag=<tag it printed>
```

## Step 4 — Check it works

1. Open `https://studio.<domain>`, sign in with Google.
2. Start a small website; in AWS → ECS → `studio` → `studio-worker` a task appears within ~30 s and disappears ~5 min
   after the build ends.
3. Open the finished project → **Run in your browser**: the first time a kind of app is opened its packages are prepared
   (~10 min, once); after that it starts in seconds on each visitor's own computer.
4. AWS → Billing → Budgets shows the spend; emails come at 50/80/100 %.

## Step 5 — Google sign-in for the real address

In your OAuth client: JavaScript origin `https://studio.<domain>`, redirect URI
`https://api.<domain>/apis/v1/auth/google/callback`. Publish the consent screen when you want anyone to sign in.

## Known limits (honest list)

- **Live preview during a build** from a worker on AWS is not wired yet: the person sees the build's progress and
  pictures; the finished project runs in their browser. Wiring the worker's live preview through the core is the next step.
- **WebContainer licence**: free for non-commercial use; a paid product needs StackBlitz's commercial licence.
- **Old projects** made with MySQL keep the server preview; only apps made with `MODCTL_DB=pglite` run in browsers.
- **Phones and small laptops**: the browser runtime needs a desktop browser (Chrome/Edge best) and ~3 GB of memory.
- The image and the AWS deployment have not been run on AWS yet (no account during development): expect small fixes
  on the first deploy.
