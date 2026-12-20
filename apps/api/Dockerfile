# Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/content-schema/package.json packages/content-schema/
COPY packages/i18n/package.json packages/i18n/
RUN npm ci --workspace api --include-workspace-root
COPY packages/content-schema packages/content-schema
COPY apps/api apps/api
RUN npm run build -w api && npm prune --omit=dev --workspace api --include-workspace-root

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages/content-schema packages/content-schema
COPY --from=build /app/apps/api apps/api
WORKDIR /app/apps/api
# /app is root-owned; the node user needs a writable media dir when S3_BUCKET is unset.
ENV MEDIA_DIR=/tmp/media
USER node
# Migrations run at boot in createDb(); the server binds $PORT (default 4000).
CMD ["node", "dist/main.js"]
