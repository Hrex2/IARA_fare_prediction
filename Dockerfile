FROM node:22-alpine AS frontend-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY src ./src
COPY research/price_direction/readiness.json ./research/price_direction/readiness.json
COPY public ./public
RUN npm run build

FROM python:3.12-slim AS app
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 IARA_ENV=production IARA_LOG_LEVEL=INFO
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir --upgrade pip==26.3 \
    && python -m pip install --no-cache-dir -r requirements.txt
COPY backend ./backend
COPY artifacts/iara-stage3-l7.zip ./artifacts/iara-stage3-l7.zip
COPY artifacts/public ./artifacts/public
COPY --from=frontend-build /app/dist ./dist
RUN mkdir -p /var/data
ENV IARA_OBSERVATIONS_DB=/var/data/observations.sqlite3
EXPOSE 10000
CMD ["sh", "-c", "python -m backend.observations migrate && exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1"]


