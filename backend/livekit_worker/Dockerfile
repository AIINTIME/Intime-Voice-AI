# Separate image from backend/Dockerfile, deliberately — see livekit_worker/requirements.txt for
# why (the full livekit-agents SDK needs a newer openai/pydantic than the main backend pins for
# its own already-verified adapters; two images means neither has to compromise on that).
#
# Build context is still ./backend (see docker-compose.yml's livekit-worker service) so this
# image gets the same app/ package the backend image does — agent_session.py and
# call_finalizer.py import app.models/app.services/app.config directly, reusing that code rather
# than duplicating it.
FROM python:3.10-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY livekit_worker/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# No EXPOSE — this process doesn't serve HTTP, only connects outbound to LiveKit's job-dispatch
# system. No alembic step either — migrations run once, from the backend container's own startup.
CMD ["python", "-m", "livekit_worker.worker", "start"]
