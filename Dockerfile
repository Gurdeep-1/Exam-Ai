FROM public.ecr.aws/docker/library/node:22-bookworm-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN npm ci
COPY index.html *.config.* tsconfig*.json ./
COPY src ./src
COPY scripts/check-bundle.mjs ./scripts/
RUN npm run client:build

FROM public.ecr.aws/docker/library/python:3.12-slim
ENV PYTHONUNBUFFERED=1 NODE_ENV=production PORT=5001
WORKDIR /srv/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home examai
COPY backend/app ./app
COPY backend/main.py .
COPY backend/migrations ./migrations
COPY --from=frontend /build/dist/client /srv/dist/client
RUN mkdir -p logs && chown examai logs
USER examai
CMD ["sh", "-c", "exec uvicorn main:socket_app --host 0.0.0.0 --port \"$PORT\""]
