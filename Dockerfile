FROM node:24-bookworm-slim AS dispatcher
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl util-linux && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json start.mjs dispatch.mjs hosted.mjs retire.mjs ./
COPY src ./src
COPY bootstrap ./bootstrap
ENV SPRITES_STATE_DIR=/data SPRITES_STATUS_FILE=/data/provider-status.json
# flock survives process crashes and releases automatically across restarts.
ENTRYPOINT ["flock", "--no-fork", "-n", "/data/dispatcher.flock", "node", "hosted.mjs"]

# Only the installer's private image bundles the Amp CLI. The public dispatcher
# target downloads and verifies it on startup through start.mjs.
FROM dispatcher AS installer
RUN node --input-type=module -e "import {ensureAmp} from './src/install-amp.mjs'; await ensureAmp('/app/.tools', {version:'0.0.1793707234-gc72860'});"
