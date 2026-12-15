FROM docker.io/library/node:26-alpine AS build
RUN npm install --global pnpm@10.34.10
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/ui/package.json packages/ui/
COPY packages/react/package.json packages/react/
COPY apps/standalone/package.json apps/standalone/
COPY apps/workbench/package.json apps/workbench/
RUN pnpm install --frozen-lockfile
COPY tsconfig.json LICENSE NOTICE ./
COPY packages packages
COPY apps apps
COPY scripts/build-apps.mjs scripts/clean-packages.mjs scripts/package-notices.mjs scripts/
RUN pnpm build && pnpm --filter @gonja/standalone deploy --legacy --prod /out

FROM docker.io/library/node:26-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4311 SQLITE_PATH=/data/gonja.sqlite
RUN mkdir -p /data && chown node:node /data
COPY --from=build /out ./apps/standalone
USER node
VOLUME /data
EXPOSE 4311
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1))"
CMD ["node","apps/standalone/dist/server.js"]
