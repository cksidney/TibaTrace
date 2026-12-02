FROM node:22-alpine AS builder

WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/hq-web/package.json apps/hq-web/package.json
COPY apps/pos-android/package.json apps/pos-android/package.json
COPY apps/pos-windows/package.json apps/pos-windows/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --ignore-scripts

# @dawatrace/shared is consumed through its exports map, so hq-web resolves
# "@dawatrace/shared/money.js" to packages/shared/dist/money.js. dist/ is
# gitignored and therefore absent from a clean checkout, so the shared package
# must be built here -- copying its package.json alone is not enough.
COPY packages/shared packages/shared
RUN npm run build --workspace @dawatrace/shared

COPY apps/hq-web apps/hq-web
RUN npm run build --workspace @dawatrace/hq-web

FROM nginx:1.30.7-alpine3.24-slim@sha256:8c950211a641ec5b23f265450517001f6bcca533666120ebe36cb4cff3d00a55

# Alpine's stable repository rolls forward patched package revisions and removes
# superseded pins. Upgrade runtime libraries before scanning the built image.
RUN apk add --no-cache --upgrade busybox busybox-binsh krb5-libs musl-utils pcre2 ssl_client zlib

ARG DAWATRACE_VERSION=0.1.0-alpha.1
ARG SOURCE_REVISION=unknown
ARG BUILD_TIME=unknown

LABEL org.opencontainers.image.title="TibaTrace HQ Web" \
      org.opencontainers.image.vendor="Esenai Group Ltd" \
      org.opencontainers.image.version="${DAWATRACE_VERSION}" \
      org.opencontainers.image.revision="${SOURCE_REVISION}" \
      org.opencontainers.image.created="${BUILD_TIME}"

COPY apps/hq-web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/apps/hq-web/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O - http://127.0.0.1:8080/healthz || exit 1
