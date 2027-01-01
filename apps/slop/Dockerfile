# The maker's image (apps/slop). The shape of apps/api: multi-stage, pnpm workspace-aware, prod-only final
# stage, non-root. Build context is the repo ROOT: `docker build -f apps/slop/Dockerfile .` from root.
#
# The word list (packages/fill/words) and the definitions (packages/definitions/definitions.br) are files
# of the packages this service depends on, so `pnpm deploy` brings both. Nothing is fetched at run time.

# --- deps + prune -----------------------------------------------------------------------
FROM node:24-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @crossy/slop-service deploy --prod --legacy /prod/slop

# --- runtime ----------------------------------------------------------------------------
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
# /health alone. Railway sets PORT, and the service has no public domain.
ENV PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /prod/slop ./
USER node
# Reads both files whole, as the maker does at its start, and draws a picture, as it does for an ending, so an
# image that cannot is never made.
RUN node --import tsx --input-type=module -e \
  'const { pngOf, readWordStore } = await import("@crossy/slop/node"); await readWordStore(); await pngOf("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"9\" height=\"9\"/>");'
EXPOSE 8080
# tsx as a loader and not as a command: that would be a second process, holding memory to pass on a signal.
CMD ["node", "--import", "tsx", "src/main.ts"]
