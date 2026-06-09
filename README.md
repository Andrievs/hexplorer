# Hexplorer

A hex-based TTRPG world explorer. GMs build worlds out of hex maps, reveal them to players
as the campaign unfolds, and link hexes to deeper levels (regions, cities, other planes).

## Stack

- **SvelteKit + TypeScript** — one language for client, server, and everything between.
- **Canvas2D renderer** ([src/lib/map/renderer.ts](src/lib/map/renderer.ts)) — no game engine.
  Renders only on change, culls to the viewport, and uses level-of-detail so it stays fast
  on old phones.
- **Drizzle ORM + SQLite** ([src/lib/server/db/schema.ts](src/lib/server/db/schema.ts)) —
  the database file lives in `data/hexmap.db` (created on first run). Drizzle keeps the
  schema portable to Postgres later.

## Run it

```sh
npm install
npm run dev
```

Migrations run automatically on startup. After changing `schema.ts`, regenerate them:

```sh
npm run db:generate
```

Quick sanity tests for the hex math:

```sh
node --experimental-strip-types scripts/hex-test.ts
```

## How it fits together

- **Worlds** contain **levels** (each a bounded hex grid, 100×100 by default); every world
  has a root level. **Hex links** connect a hex to another level — sub-maps and portals are
  the same mechanism.
- **Hexes are sparse**: a DB row exists only once a hex has content. Anything without a row
  renders as cloud fog. Coordinates are axial `(q, r)` (see
  [src/lib/hex.ts](src/lib/hex.ts) and https://www.redblobgames.com/grids/hexagons/).
- **Roles**: owner, gm, editor, player, viewer (capabilities in
  [src/lib/roles.ts](src/lib/roles.ts)). Visibility is enforced in the API
  (`src/routes/api/`): players never receive unrevealed hexes, private descriptions, or
  other people's private notes — the client checks are cosmetic only.
- **Auth** is hand-rolled sessions ([src/lib/server/auth.ts](src/lib/server/auth.ts)):
  scrypt password hashes via `node:crypto`, SHA-256-hashed session tokens in httpOnly
  cookies. No auth dependencies.
