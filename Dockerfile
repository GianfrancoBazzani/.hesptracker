# The image of .hespTracker: one container runs the application. See README.md, "Getting started".
# The database is a SQLite file in the volume /data. The secrets come in at `docker run`; none is in the image.
FROM node:22-slim

# Corepack installs the pnpm version of the field "packageManager" of package.json.
# The user `node` (not root) owns the application and the folder of the database.
RUN corepack enable && mkdir /app /data && chown node:node /app /data
USER node
WORKDIR /app

# The dependencies first: Docker installs them again only if one of these files changes.
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .

# next build loads the server code, which validates the environment. These are test values, as in
# CI (.github/workflows/ci.yml). None is real, and they are set for this command only: the
# container reads the real values at its start.
RUN GITHUB_CLIENT_ID=build-github-client-id \
    GITHUB_CLIENT_SECRET=build-github-client-secret \
    BETTER_AUTH_SECRET=build-better-auth-secret-0123456789abcdef \
    BETTER_AUTH_URL=http://localhost:3000 \
    DATABASE_URL=file:/tmp/hesptracker-build.db \
    ENCRYPTION_KEYS=1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
    CRON_SECRET=build-cron-secret-0123456789 \
    pnpm build

ENV NODE_ENV=production
VOLUME /data
EXPOSE 3000

# At each start: apply the migrations and the seed (the command of `pnpm db:migrate`), then run the
# build (the command of `pnpm start`). `exec` gives the signals of `docker stop` to the application.
CMD ["sh", "-c", "node_modules/.bin/tsx src/db/migrate-cli.ts && exec node_modules/.bin/next start"]
