# The Studio image: the same code runs as the core (STUDIO_ROLE=web) or as a build worker (STUDIO_ROLE=worker) on ECS
# Fargate. Built from the repo root:
#   docker build -f deploy/aws/Dockerfile -t studio .        (deploy/aws/push-image.sh builds and pushes for ARM64)
FROM ubuntu:24.04

ARG NODE_VERSION=24.19.0
ARG BUN_VERSION=1.3.14
ENV DEBIAN_FRONTEND=noninteractive TZ=UTC

# Node (checksum checked), Bun, ffmpeg (website footage), git, and Chromium's libraries for the build checks
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils unzip git ffmpeg python3 tini \
  && ARCH="$(dpkg --print-architecture)" && case "$ARCH" in arm64) N=arm64 ;; amd64) N=x64 ;; esac \
  && curl -fsSLo /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${N}.tar.xz" \
  && curl -fsSLo /tmp/SHASUMS256.txt "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" \
  && EXP="$(grep " node-v${NODE_VERSION}-linux-${N}.tar.xz\$" /tmp/SHASUMS256.txt | cut -d' ' -f1)" \
  && echo "${EXP}  /tmp/node.tar.xz" | sha256sum -c - \
  && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 && rm -f /tmp/node.tar.xz /tmp/SHASUMS256.txt \
  && curl -fsSL https://bun.sh/install | BUN_INSTALL=/usr/local bash -s "bun-v${BUN_VERSION}" \
  && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 studio
WORKDIR /app

# dependencies first (cached while only sources change)
COPY --chown=studio:studio . /app
RUN chown studio:studio /app
USER studio
RUN bun install --frozen-lockfile || bun install \
  && bun --cwd studio/api prisma:generate \
  && bun --cwd studio/api build \
  && (cd studio/builder && ./node_modules/.bin/playwright-core install chromium)
USER root
RUN cd /app/studio/builder && ./node_modules/.bin/playwright-core install-deps chromium && rm -rf /var/lib/apt/lists/*
USER studio

ENV NODE_ENV=production STUDIO_ROLE=worker PORT=3201
COPY --chown=studio:studio deploy/aws/entrypoint.sh /app/deploy/aws/entrypoint.sh
ENTRYPOINT ["/usr/bin/tini", "--", "/app/deploy/aws/entrypoint.sh"]
