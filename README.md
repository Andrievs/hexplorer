# Hexplorer

A hex-based TTRPG world explorer. GMs build worlds out of hex maps, reveal them to players
as the campaign unfolds in real time, and link hexes to deeper maps (regions, cities, other
planes).

**Live demo:** https://hexplorer.auseklis.dev

## Stack

- **SvelteKit + TypeScript** — one language for client, server, and everything between;
  Svelte 5 runes throughout.
- **Canvas2D renderer** ([src/lib/map/renderer.ts](src/lib/map/renderer.ts)) — no game engine.
  Renders only on change, culls to the viewport, and uses level-of-detail (pattern-filled fog,
  skipped icons/titles when zoomed out) so it stays smooth on a 10-year-old phone.
- **Postgres + Drizzle ORM** ([src/lib/server/db/schema.ts](src/lib/server/db/schema.ts)) via
  `postgres.js`. Migrations apply automatically on startup.
- **Server-Sent Events** ([src/lib/server/realtime.ts](src/lib/server/realtime.ts)) — live
  presence, peer hex selections, and pings, pushed from an in-process pub/sub hub.

## Features

- Real-time multiplayer: see who else is on a map, their selected hex in their colour, and
  ping a hex to flash a ring for everyone.
- GM tools: a reveal/hide brush (drag to fog/unfog), per-hex colour/icon/title, public &
  private descriptions, and public/private notes.
- Hex links: sub-maps and cross-world portals are the same mechanism.
- Distance measuring with per-map scale.
- Invite-only registration (one-time, time-limited links; first account bootstraps as admin)
  and self-service password reset.

## Run it locally

Needs a Postgres database. Easiest is Docker:

```sh
docker run --name hexmap-pg -e POSTGRES_USER=hexmap -e POSTGRES_PASSWORD=hexmap \
  -e POSTGRES_DB=hexmap -p 5432:5432 -v hexmap-pgdata:/var/lib/postgresql/data -d postgres:16

cp .env.example .env          # DATABASE_URL points at the container above
npm install
npm run dev
```

Migrations run on startup. The first account you register (empty DB) becomes the admin.
After changing `schema.ts`, regenerate migrations with `npm run db:generate`.

## How it fits together

- **Worlds** contain **maps** (each a bounded hex grid, 30×30 by default, up to 100×100);
  every world has a starting map. **Hex links** connect a hex to another map.
- **Hexes are sparse**: a DB row exists only once a hex has content. Anything without a row
  renders as cloud fog. Coordinates are axial `(q, r)` (see
  [src/lib/hex.ts](src/lib/hex.ts) and https://www.redblobgames.com/grids/hexagons/).
- **Roles**: owner, gm, player, viewer (capabilities in
  [src/lib/roles.ts](src/lib/roles.ts)). Visibility is enforced in the API
  (`src/routes/api/`): players never receive unrevealed hexes, private descriptions, or
  other people's private notes — the client checks are cosmetic only.
- **Auth** is hand-rolled sessions ([src/lib/server/auth.ts](src/lib/server/auth.ts)):
  scrypt password hashes via `node:crypto`, SHA-256-hashed session tokens in httpOnly
  cookies. No auth dependencies.

## Deploy

Single small VM behind Caddy (automatic HTTPS), Postgres on the same box. See
[DEPLOY.md](DEPLOY.md) and [deploy/](deploy/).
