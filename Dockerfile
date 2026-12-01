# ORORA in one small image: build with pnpm, then ship only the bundled server
# (.output), which needs no node_modules at runtime.
#
#   docker compose up --build                      (reads ORORA_VAULT_SECRET from .env)
#   docker build -t orora . && docker run --rm -p 3000:3000 -e ORORA_VAULT_SECRET=... orora

# The same major as .nvmrc and package.json "engines" (CI checks they agree).
ARG NODE_VERSION=26

# Build on Debian (glibc), where every native build tool has a prebuilt binary.
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
# Node 25+ no longer ships corepack, so install the pinned pnpm directly.
RUN npm install --global pnpm@10.33.2
# .npmrc makes the install refuse a Node version outside package.json "engines".
COPY package.json pnpm-lock.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
# The in-browser mock bank is baked in at build time (see .env.example).
ARG VITE_ENABLE_MSW=true
ENV VITE_ENABLE_MSW=${VITE_ENABLE_MSW}
RUN pnpm build

# The server bundle is plain JavaScript, so it runs on the smaller Alpine image.
FROM node:${NODE_VERSION}-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000
COPY --from=build --chown=node:node /app/.output ./.output
# Where the SQLite accounts file goes when DATABASE_URL isn't set (mount a volume here to keep it).
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
EXPOSE 3000
# /api/health answers 503 until ORORA_VAULT_SECRET is set to a real secret and the accounts database answers.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", ".output/server/index.mjs"]
