FROM node:22-alpine AS frontend
WORKDIR /app/web/chat
COPY web/chat/package.json web/chat/package-lock.json ./
RUN npm ci
COPY web/chat/index.html web/chat/tsconfig.json web/chat/vite.config.ts ./
COPY web/chat/src ./src
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY server ./server
COPY storage ./storage
COPY web ./web
COPY --from=frontend /app/web/chat/dist ./web/chat/dist
COPY packages/cat-health-signals ./packages/cat-health-signals
RUN pip install --no-cache-dir ./packages/cat-health-signals . && useradd --uid 10001 --create-home catnanny && mkdir /data && chown catnanny /data
ENV CAT_NANNY_DB=/data/cat_nanny.sqlite3
USER catnanny
VOLUME ["/data"]
EXPOSE 8000
CMD ["uvicorn", "server.interfaces.mcp.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
