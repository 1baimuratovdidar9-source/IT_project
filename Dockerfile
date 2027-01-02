# syntax=docker/dockerfile:1

FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ASTRA_DATABASE_URL=sqlite:////data/astra.db \
    ASTRA_AUTO_CREATE=0 \
    ASTRA_SEED_ON_START=1 \
    ASTRA_SEED_DEMO=0
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app backend/app
COPY backend/alembic backend/alembic
COPY backend/alembic.ini backend/alembic.ini
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN useradd -r -m -u 1000 astra && mkdir -p /data && chown -R astra:astra /app /data
VOLUME /data
EXPOSE 8000
USER astra
WORKDIR /app/backend
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
