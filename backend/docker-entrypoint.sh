#!/bin/sh
# Apply migrations, then serve the API. Used as the backend container's command.
set -eu
alembic upgrade head
exec uvicorn sketchly.app:app --host 0.0.0.0 --port "${PORT:-8000}"
