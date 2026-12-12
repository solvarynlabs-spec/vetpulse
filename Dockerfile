# Hosted VetPulse (Render): web app + API at one address. Local development uses backend/docker-compose.yml.
FROM node:24-slim AS web
WORKDIR /src
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci --no-audit --no-fund
COPY app.json tsconfig.json metro.config.js ./
COPY plugins ./plugins
COPY app ./app
COPY src ./src
COPY assets ./assets
COPY public ./public
# few workers: the build machine has many cores but little memory
ENV CI=1 NODE_OPTIONS=--max-old-space-size=1536
RUN npx expo export -p web --output-dir /web --max-workers 1

FROM python:3.12-slim
WORKDIR /srv
COPY backend/requirements-light.txt .
RUN pip install --no-cache-dir -r requirements-light.txt
COPY backend/app ./app
COPY backend/schema.sql .
COPY --from=web /web ./web
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
