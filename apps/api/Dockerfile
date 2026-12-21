# syntax=docker/dockerfile:1
# The API image. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t choloo-api .

# ---- build: compile TypeScript ----
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/types/package.json packages/types/
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
RUN npm ci --workspace=@choloo/api --workspace=@choloo/types --workspace=@choloo/config --ignore-scripts
COPY packages/config packages/config
COPY packages/types packages/types
COPY apps/api apps/api
RUN npm run build --workspace=@choloo/types && npm run build --workspace=@choloo/api

# ---- runtime: production dependencies and compiled code only ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/types/package.json packages/types/
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
RUN npm ci --omit=dev --workspace=@choloo/api --workspace=@choloo/types --ignore-scripts \
  && npm cache clean --force
COPY --from=build /repo/packages/types/dist packages/types/dist
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY apps/api/drizzle apps/api/drizzle

# Never run as root inside the container.
USER node
WORKDIR /repo/apps/api
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1
CMD ["node", "--enable-source-maps", "--import", "./dist/telemetry.js", "dist/main.js"]
