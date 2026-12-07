# Single image, shared by the `backend`, `livekit-worker` and `celery-worker` services in
# docker-compose.yml — the latter two override CMD via `command:`. One requirements.txt, one
# Dockerfile: the custom calling engine that used to require a second image (for an older
# openai/pydantic pin) has been removed.
#
# Pinned to an exact patch (not the floating `python:3.10-slim` tag) so the image, CI's
# setup-python step, and local dev venvs can't silently drift onto different 3.10.x patches or,
# worse, different minor versions — confirmed as a real split before this pin (Docker/CI ran
# 3.10, a locally created venv ran 3.11). 3.10 is the version to standardize on: everything that
# already runs in production runs it. Bump this deliberately, not by letting the tag float.
FROM python:3.10.22-slim-bookworm
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Non-root: every process in this image (API, LiveKit worker, Celery worker/beat) used to run as
# root — confirmed as a live gap by Celery's own startup warning ("You're running the worker with
# superuser privileges... Please specify a different user"), seen for real on the VPS. `chown`,
# not a read-only /app: Celery beat persists its schedule state (`celerybeat-schedule`, gitignored)
# to WORKDIR, and the local-disk fallback in app/services/storage.py (storage.py:22,38) writes
# under `storage/` (relative to WORKDIR) too, so /app has to stay writable by this user.
# A real home directory (not --no-create-home) so anything that calls Path.home() for its own
# cache/config (pip, onnxruntime, etc.) has somewhere writable rather than failing on first use —
# confirmed the silero VAD model this worker loads ships bundled inside the installed package
# (venv/.../livekit/plugins/silero/resources/silero_vad.onnx), not downloaded at runtime, so this
# is precautionary, not a known requirement.
RUN groupadd --system app \
    && useradd --system --gid app --create-home --home-dir /home/appuser appuser \
    && chown -R appuser:app /app
USER appuser

EXPOSE 8065
# Applies any pending migrations before serving traffic — a deploy that ships new model fields
# without a separate `alembic upgrade head` step used to 500 until someone remembered to run it
# manually; this makes that step unforgettable instead of a manual checklist item.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8065"]
