# Media engine for Cloudflare Containers: FFmpeg (libass, libx264, loudnorm) + Node.js
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates python3 python3-venv curl fonts-noto-color-emoji fonts-hosny-amiri \
 && rm -rf /var/lib/apt/lists/*

# Person segmentation for background effects: MediaPipe selfie segmenter (Apache 2.0) on LiteRT, CPU only.
RUN python3 -m venv /opt/seg \
 && /opt/seg/bin/pip install --no-cache-dir "ai-edge-litert==2.4.1" "numpy<3" "pillow<13" \
 && mkdir -p /opt/seg/model \
 && curl -fsSL -o /opt/seg/model/selfie_segmenter.tflite \
    https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite \
 && echo "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b  /opt/seg/model/selfie_segmenter.tflite" | sha256sum -c -

WORKDIR /app
# Workspace layout: shared schema + engine
COPY package.json ./
COPY packages/shared ./packages/shared
COPY media-engine ./media-engine
RUN npm install --omit=dev --workspace media-engine --include-workspace-root=false --no-audit --no-fund

ENV PORT=8080 FONTS_DIR=/app/media-engine/fonts NODE_ENV=production SEG_PYTHON=/opt/seg/bin/python SEG_MODEL=/opt/seg/model/selfie_segmenter.tflite \
    EMOJI_FONT=/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf
EXPOSE 8080
USER node
CMD ["node", "media-engine/src/server.ts"]
