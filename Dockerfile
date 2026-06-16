# --- build stage ---------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

# install all deps (incl. dev) for the build
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build
# drop dev dependencies so we copy a lean node_modules into the runtime image
RUN npm prune --omit=dev

# --- runtime stage -------------------------------------------------------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# bind to all interfaces so cloudflared (same compose network) can reach it
ENV HOST=0.0.0.0
ENV PORT=3001

# the adapter-node server, its prod deps, and the migration files (applied
# on startup by src/lib/server/db/index.ts via migrationsFolder: 'drizzle')
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/drizzle ./drizzle

EXPOSE 3001
CMD ["node", "build"]
