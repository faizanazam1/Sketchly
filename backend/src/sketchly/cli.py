"""Console entry point: serve the Sketchly API with uvicorn."""

import os

import uvicorn


def main() -> None:
    uvicorn.run(
        "sketchly.app:app",
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8000")),
    )
