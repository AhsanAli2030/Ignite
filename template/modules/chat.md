# Chat module

A **UI-only** module — the messenger UI plus its own in-memory mock API. The
contrast case to eCommerce: no Prisma models, no NestJS module, no identity/seed.
Its single pin is the nav section.

## Install / remove

```bash
bun run module:install chat
bun run module:remove chat
```

`install` copies the files and appends `chatNav` to the chassis nav registry;
`remove` deletes the files and un-wires the nav. No database is touched.

## What ships

| Path (under `apps/`) | Role |
|---|---|
| `web/src/app/(app)/chat/**` | the page + UI (`chat-view`, `conversation-list`, `message-thread`) |
| `web/src/components/chat/chat.nav.ts` | the nav pin (`chatNav`) |
| `web/src/lib/mock/chat/**` | zod schema + seed fixtures |
| `web/src/app/api/mock/chat/**` | in-memory `GET/POST /api/mock/chat` |

## Pins

- **nav** — `chatNav → moduleNav`: a "Chat" sidebar section with one item
  (Messages → `/chat`), roles `ADMIN` + `USER`.

That's the whole surface. Chat depends on the `ui` shared library (avatar, badge,
button, input, scroll-area) via `uses`.

## Backing & promotion

Conversations and messages live in memory in the mock route handler and reset on
server restart. To make chat persistent, promote the mock seam to real endpoints:
add `web/src/app/(app)/chat` → a NestJS `ChatModule` + Prisma `Conversation` /
`Message` models (sender → `User` via an identity pin), swap the UI's
`fetch('/api/mock/chat')` for the real service, and add `apiModules` + `identity`
+ `seed` pins to this manifest. The UI does not move.
