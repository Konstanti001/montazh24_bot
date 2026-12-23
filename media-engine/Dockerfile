# Media engine for Cloudflare Containers: FFmpeg (libass, libx264, loudnorm) + Node.js
# + Remotion (headless Chromium) for motion graphics templates.
FROM node:22-bookworm-slim

# libfribidi0: Pillow (seg/qr.py) joins the Arabic letters of the surah name in the QR code «Стекло» through raqm, which needs it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates python3 python3-venv curl fonts-noto-color-emoji fonts-hosny-amiri libfribidi0 \
    libnss3 libdbus-1-3 libatk1.0-0 libgbm1 libasound2 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 \
    libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# Person segmentation for background effects: MediaPipe selfie segmenter (Apache 2.0) on LiteRT, CPU only.
RUN python3 -m venv /opt/seg \
 && /opt/seg/bin/pip install --no-cache-dir "ai-edge-litert==2.4.1" "numpy<3" "pillow<13" \
 && mkdir -p /opt/seg/model \
 && curl -fsSL -o /opt/seg/model/selfie_segmenter.tflite \
    https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite \
 && echo "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b  /opt/seg/model/selfie_segmenter.tflite" | sha256sum -c -

# «Свои чтецы»: разметка файла суры по тексту (align/align.py): wav2vec2 CTC на арабских буквах
# (jonatasgrosman/wav2vec2-large-xlsr-53-arabic, Apache-2.0, можно в платном сервисе), torch только для CPU.
COPY media-engine/align/requirements.txt media-engine/align/fetch_model.py /opt/align-src/
RUN python3 -m venv /opt/align \
 && /opt/align/bin/pip install --no-cache-dir -r /opt/align-src/requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu \
 && /opt/align/bin/python /opt/align-src/fetch_model.py /opt/align/model \
 && rm -rf /opt/align/model/.cache && chmod -R a+rX /opt/align

WORKDIR /app
# Workspace layout: shared schema + engine
COPY package.json ./
COPY packages/shared ./packages/shared
COPY media-engine ./media-engine
RUN npm install --omit=dev --workspace media-engine --include-workspace-root=false --no-audit --no-fund

# Motion graphics: bundle the Remotion templates once and download Chrome Headless Shell for Remotion.
ENV REMOTION_DISABLE_TELEMETRY=1
RUN node media-engine/motion-templates/bundle.ts /app/motion-bundle \
 && node -e 'require("@remotion/renderer").ensureBrowser().then(() => console.log("chrome ready"))' \
 && chmod -R a+rX /app/node_modules /app/motion-bundle

ENV PORT=8080 FONTS_DIR=/app/media-engine/fonts NODE_ENV=production SEG_PYTHON=/opt/seg/bin/python SEG_MODEL=/opt/seg/model/selfie_segmenter.tflite \
    EMOJI_FONT=/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf MOTION_BUNDLE=/app/motion-bundle \
    ALIGN_PYTHON=/opt/align/bin/python ALIGN_MODEL=/opt/align/model ALIGN_SCRIPT=/app/media-engine/align/align.py HF_HUB_OFFLINE=1
EXPOSE 8080
USER node
CMD ["node", "media-engine/src/server.ts"]
