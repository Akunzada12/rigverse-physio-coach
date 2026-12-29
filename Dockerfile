# syntax=docker/dockerfile:1
# ANIMATED: single image. Stage 1 builds the React app, stage 2 runs FastAPI and serves the built app.

# ---- stage 1: frontend build -------------------------------------------------------------
FROM node:20-bookworm-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# 1) copy the MediaPipe WebAssembly runtime out of node_modules into public/mediapipe
# 2) try to bundle the pose model into public/models. This step never fails the build: if the
#    download is blocked the app loads the model from Google's storage in the browser instead.
#    To bundle it yourself, put pose_landmarker_lite.task into frontend/public/models/ before building.
RUN node scripts/copy-mediapipe-assets.mjs && node scripts/download-models.mjs && npx vite build

# ---- stage 2: runtime --------------------------------------------------------------------
FROM python:3.12-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    DATA_DIR=/data \
    DATABASE_URL=sqlite:////data/animated.db \
    FRONTEND_DIST=/app/frontend/dist
RUN useradd --system --uid 10001 --home-dir /nonexistent --no-create-home animated \
 && mkdir /data && chown animated /data
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY ai_engine /app/ai_engine
COPY --from=web /web/dist /app/frontend/dist
USER animated
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"
# One worker on purpose: login rate limiting is kept in memory. Scale with more containers only after
# moving the limiter to a shared store (see documentation/LIMITATIONS.md).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
