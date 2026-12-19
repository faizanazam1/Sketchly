# Backend image: FastAPI app served by uvicorn after `alembic upgrade head`.
FROM python:3.15-slim

COPY --from=ghcr.io/astral-sh/uv:0.11.32 /uv /usr/local/bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0 \
    UV_PROJECT_ENVIRONMENT=/app/.venv \
    PATH="/app/.venv/bin:$PATH" \
    PORT=8000

WORKDIR /app

# Install dependencies first so this layer is cached until the lockfile changes.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project

COPY . .
# Windows checkouts with core.autocrlf=true store the entrypoint with CRLF endings, which sh rejects.
RUN sed -i 's/\r$//' docker-entrypoint.sh
RUN uv sync --locked --no-dev

EXPOSE 8000
CMD ["sh", "docker-entrypoint.sh"]
