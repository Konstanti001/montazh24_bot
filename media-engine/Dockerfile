# Media engine for Cloudflare Containers: FFmpeg (libass, libx264, loudnorm) + Node.js
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# Workspace layout: shared schema + engine
COPY package.json ./
COPY packages/shared ./packages/shared
COPY media-engine ./media-engine
RUN npm install --omit=dev --workspace media-engine --include-workspace-root=false --no-audit --no-fund

ENV PORT=8080 FONTS_DIR=/app/media-engine/fonts NODE_ENV=production
EXPOSE 8080
USER node
CMD ["node", "media-engine/src/server.ts"]
