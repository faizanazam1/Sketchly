"""FastAPI application for Sketchly."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sketchly.config import load_settings


def create_app() -> FastAPI:
    settings = load_settings()
    app = FastAPI(title="Sketchly")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
