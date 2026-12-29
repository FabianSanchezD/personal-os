# Personal OS for the cloud. Needs OS_HOST, OS_PASSWORD and a volume mounted at /data.
FROM node:24-trixie-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json .oxlintrc.json ./
COPY scripts scripts
COPY web web
RUN sh scripts/build.sh web

FROM rust:1-slim-trixie AS server
RUN apt-get update && apt-get install -y --no-install-recommends libsqlite3-dev pkg-config && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server .
COPY --from=web /app/web/dist /app/web/dist
RUN cargo build --release --locked

# Same Debian as above, so glibc and SQLite match.
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libsqlite3-0 && rm -rf /var/lib/apt/lists/*
COPY --from=server /app/server/target/release/fabian-os /usr/local/bin/fabian-os
# One heap per thread would keep far more memory than this server uses.
ENV PORTFOLIO_DATA_DIR=/data MALLOC_ARENA_MAX=2
# No VOLUME line: Railway rejects it. It mounts volumes as root, so the server runs as root too.
CMD ["fabian-os"]
