---
name: code-craft-worktree
description: Use when the user wants an isolated, fully running copy of this repo to work in — a git worktree with its own ports, env files and database clones for the main app, template and Studio — or says "make a worktree", "replica", "work on it separately", or when another session is using the main checkout. Local to CodeCraftStarter.
---

# code-craft-worktree

One command gives a **working replica** of the whole repo (main app, template, Studio) in `.Codex/worktrees/<name>`, running on its own ports against its own cloned databases, so it can run next to the main checkout and other sessions without colliding. It replaces the manual "copy env files, change ports, create DBs" drill.

Run everything through the script, from any directory (it finds the main checkout itself):

```
bun /Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/.Codex/skills/code-craft-worktree/scripts/wt.ts <cmd> …
```

| Command | What it does |
|---|---|
| `up <name> [--base <ref>] [--carry-wip] [--projects a,b] [--no-start]` | Create and start a replica (about 20 s to 2 min). Forks from the branch you are on |
| `status [name]` | Ports, pids, listening or down, for every session |
| `start <name>` / `stop <name>` | Restart or stop the six servers |
| `merge <name> [--into <branch>] [--no-ff] [--cleanup]` | Merge the session branch back into the branch it was forked from. `--cleanup` then runs `down` |
| `down <name> [--force] [--keep-db]` | Stop servers, drop the cloned DBs, remove the worktree. The branch is deleted only if fully merged, otherwise kept |

## Before `up`

1. Name: kebab-case, e.g. `layout-fix`. The branch becomes `ahsan/<today>-<name>` (see the user's personal-branch rule).
   **Base branch:** the replica forks from the branch of the checkout the command is run in, and records it. `merge` later brings the work back into exactly that branch. In a detached HEAD there is no branch to record; then `merge` needs `--into`.
2. Run `git status --short` in the main checkout. If there is uncommitted work the replica should contain, **ask** whether to pass `--carry-wip` (applies the tracked diff and copies untracked files; the main checkout is not touched). Without it the replica starts from the last commit.
3. Gen-projects (`gen-projects/*`) are gitignored and can be several GB each. They are **not** copied unless the user names them with `--projects`. Otherwise regenerate them in the replica with `bun run app:gen <app>`.

## What `up` does

- `git worktree add` on a new `ahsan/...` branch from the current branch, and records that branch in the session file. Never switches a checkout.
- Copies the six env files (`apps|template|studio` × `api/.env`, `web/.env.local`) and rewrites them: every `PORT` and `http://localhost:<port>` moves by the session offset, and each `DATABASE_URL` points at a clone named `<db>_wt_<name>`.
- Clones `app_db`, `template_db`, `studio_db` (plus each `--projects` DB) with `mysqldump` inside the MySQL Docker container. Sign-ins and Studio users carry over.
- Copies `studio-data/` (jobs, thumbs, bench) except `previews/`.
- Runs its own `bun install` and `prisma generate`. `template/api` and project APIs get their **own** `@prisma/client` copy, so they don't overwrite `apps/api`'s client, and all APIs run at once.
- Starts the six servers detached, with logs in `.Codex/worktrees/<name>.logs/`, and waits for the ports.

## Ports

Each session takes a slot (0 to 7) and shifts the usual ports by `20000 + 3000 × slot`. Slot 0:

| App | web | api |
|---|---|---|
| main app | 23000 | 23011 |
| template | 23100 | 23101 |
| Studio | 23200 | 23201 |

Accounts are the usual ones (`admin@codecraft.dev` / `admin123`, `sam@codecraft.dev` / `user123`). Studio's are in its cloned DB.

## Finishing

- Work and commit on the session branch **only when the user asks**.
- **Merge back:** `merge <name>` merges the session branch into the branch it was forked from (`--into <branch>` overrides). It:
  - refuses if the worktree has uncommitted changes (commit first; merge moves commits only);
  - dry-runs the merge and refuses on conflicts, naming the files, with nothing changed (resolve by merging the base branch into the session branch inside the worktree, then retry);
  - runs `git merge` in whichever checkout has the base branch checked out, usually the main one, so that branch moves forward (fast-forward when possible, `--no-ff` to force a merge commit). If the base branch is checked out nowhere, it only fast-forwards it;
  - never switches branches in any checkout, which matters because other sessions share the main checkout.
- Tell the user which branch will move before running `merge`; it changes that branch's history.
- After merging, `merge <name> --cleanup`, or `down <name>`, ends the session. `down` refuses when the worktree has uncommitted changes or commits not yet in the base branch; show the user what would be lost, get a yes, then add `--force`. It drops the cloned DBs, so confirm first.

## Caveats

- **Cookies are shared across `localhost` ports.** Signing in to the replica can sign you out of the main app (same cookie names). Use a separate browser profile or sign in again.
- **Gen-project previews collide.** Studio in the replica starts previews on the ports from each spec manifest (3300 or `dev.webPort`), the same as main Studio, and uses `<slug>_db`. Don't preview a project in both at once, and use new slugs in the replica's Studio.
- **Cloned Studio jobs.** Jobs that were `running` in main show as running in the replica with no process behind them. Cancel or ignore them.
- `--projects` copies a project's source and env but does **not** start it. Start it by hand on its shifted ports (`PORT` in its `.env`, plus `next dev -p <web port + offset>`).
- Running `bun install` inside the replica re-links the shared Prisma client and undoes the `template/api` isolation: that API then fails to compile with "Property 'product' does not exist". Fix it by re-creating the session, or by repeating what `isolatePrismaClient` in `wt.ts` does for that one API.
- Editing `studio/api` or `studio/shared` in the replica restarts its dev API and kills its running builds, same as in main.
- Different from the global `worktree-start` / `worktree-merge` skills: those use a separate registry and only a single frontend+backend. Don't mix them with this one.
