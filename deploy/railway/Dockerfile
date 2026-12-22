# Studio's API (the core) for Railway: queue, sign-in, interviews, job events. Builds run in E2B sandboxes
# (STUDIO_RUNNER=e2b) and finished apps in people's browsers, so this container runs no builder. Built from the repo root:
#   docker build -f deploy/railway/Dockerfile -t studio-api .
# The recipe of deploy/aws/Dockerfile without Chromium, with Railway's volume in place of EFS: one volume at /data holds the project folders (deploy/railway/entrypoint.sh links them into the repo).
FROM ubuntu:24.04

ARG NODE_VERSION=24.19.0
ARG BUN_VERSION=1.3.14
ENV DEBIAN_FRONTEND=noninteractive TZ=UTC

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils unzip git python3 tini util-linux \
  && ARCH="$(dpkg --print-architecture)" && case "$ARCH" in arm64) N=arm64 ;; amd64) N=x64 ;; esac \
  && curl -fsSLo /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${N}.tar.xz" \
  && curl -fsSLo /tmp/SHASUMS256.txt "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" \
  && EXP="$(grep " node-v${NODE_VERSION}-linux-${N}.tar.xz\$" /tmp/SHASUMS256.txt | cut -d' ' -f1)" \
  && echo "${EXP}  /tmp/node.tar.xz" | sha256sum -c - \
  && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 && rm -f /tmp/node.tar.xz /tmp/SHASUMS256.txt \
  && curl -fsSL https://bun.sh/install | BUN_INSTALL=/usr/local bash -s "bun-v${BUN_VERSION}" \
  && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1001 studio
WORKDIR /app
COPY --chown=studio:studio . /app
RUN chown studio:studio /app
USER studio
# Studio's own packages and its tools' only (deploy/deploy.sh does the same). No Chromium and no ffmpeg: a small plan's image
# and memory have no room for them, so the browser package bundles are not made here (STUDIO_RUNTIME_PREBUILD=off).
# (a git checkout, as the server's is: the fingerprint of the sandbox code is taken with `git ls-files`, machine/code-version.ts)
RUN git init -q . \
  && bun install --filter './studio/*' --filter './tools/*' \
  && DATABASE_URL=mysql://build:build@localhost:3306/build bun --cwd studio/api prisma:generate \
  && bun --cwd studio/api build \
  && (bun pm cache rm >/dev/null 2>&1 || true)
USER root

ENV NODE_ENV=production PORT=3201 STUDIO_SHARED=/data
# (root only to give the volume to `studio`: the entrypoint drops to it before anything of Studio's runs)
ENTRYPOINT ["/usr/bin/tini", "--", "/app/deploy/railway/entrypoint.sh"]
