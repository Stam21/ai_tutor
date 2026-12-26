# Build from the repo root: docker build -f apps/game-server/Dockerfile .
# No build step: Node runs the TypeScript sources directly.
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/game-server/package.json apps/game-server/
COPY packages/content-schema/package.json packages/content-schema/
RUN npm ci --omit=dev --workspace game-server --include-workspace-root
COPY packages/content-schema packages/content-schema
COPY apps/game-server apps/game-server
WORKDIR /app/apps/game-server
USER node
CMD ["node", "src/main.ts"]
