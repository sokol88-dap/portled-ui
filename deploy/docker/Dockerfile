# The version is that of .node-version. Both change together.
FROM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS install

WORKDIR /app
# .npmrc keeps the install scripts of packages off.
COPY .npmrc package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci


FROM install AS build

COPY react-router.config.ts tsconfig.json vite.config.ts ./
COPY server ./server
COPY app ./app
RUN npm run build


FROM install AS production

# `optional` too: npm counts the compiler as optional for the server, because React Router names it as a peer, and
# would keep it. Nothing that the server needs is optional.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=optional


FROM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS runtime

WORKDIR /app
COPY --from=production /app/node_modules ./node_modules
COPY --from=build /app/build ./build
# Readable by the runtime user, whatever the umask of the checkout. Into a directory that exists: Docker gives one that
# it makes here the same mode, and nobody could open it.
COPY --chmod=0444 package.json server.ts deploy/docker/healthcheck.ts ./
# Only the port that Compose publishes leads here.
ENV PORTLED_UI_LISTEN__HOST=0.0.0.0

USER 10001:10001
EXPOSE 3000
CMD ["node", "server.ts"]
