# syntax=docker/dockerfile:1
# The edge: Nginx load balancer in front of the API copies, and the admin panel's
# static files. (The admin is built on Debian, not Alpine: Vite ships its native
# binary for glibc in our lockfile.) Build from the repository root:
#   docker build -f infra/nginx/Dockerfile -t choloo-edge .

FROM node:22-slim AS admin
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/types/package.json packages/types/
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
RUN npm ci --workspace=@choloo/admin --workspace=@choloo/types --workspace=@choloo/config --ignore-scripts
COPY packages/config packages/config
COPY packages/types packages/types
COPY apps/admin apps/admin
RUN npm run build --workspace=@choloo/types && npm run build --workspace=@choloo/admin

FROM nginx:1.29-alpine
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/proxy-headers.conf /etc/nginx/proxy-headers.conf
COPY --from=admin /repo/apps/admin/dist /usr/share/nginx/admin
EXPOSE 80
