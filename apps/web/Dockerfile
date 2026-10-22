FROM node:22.23.4-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --filter @wikicard/web... --frozen-lockfile=false
COPY packages/shared packages/shared
COPY apps/web apps/web
ARG VITE_API_URL=/api
ARG VITE_SITE_URL=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_SITE_URL=$VITE_SITE_URL
RUN pnpm --filter @wikicard/web build

FROM nginx:1.30.6-alpine
ARG VITE_SITE_URL=http://localhost
ENV PUBLIC_SITE_URL=$VITE_SITE_URL
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/default.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
