#!/usr/bin/env bash
# Starts everything needed for local dev in one terminal: Celery (worker + beat), the FastAPI
# backend, and the Next.js frontend. Ctrl+C stops all of them.
#
# Celery matters now because the scheduler/campaign/webhook-delivery ticks that used to run
# in-process inside the backend (asyncio loops in app/main.py) now run only via Celery Beat (see
# backend/app/celery_app.py) — without the worker+beat processes below, scheduled calls don't
# dial, campaigns don't tick, and webhook deliveries don't send.
#
# Run from anywhere; this cd's to the directory this script itself lives in.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

# Use the Python environment that is already active in this shell; if none is active, fall back to ./venv.
# The backend targets Python 3.10 (see backend/README.md).
#   standard venv -> VIRTUAL_ENV is set; python.exe is in <env>/Scripts
#   conda         -> CONDA_PREFIX is set; python.exe is in <env> itself (celery.exe is still in <env>/Scripts)
if [ -n "${VIRTUAL_ENV:-}" ]; then
  VENV_DIR="$VIRTUAL_ENV"
elif [ -n "${CONDA_PREFIX:-}" ]; then
  VENV_DIR="$CONDA_PREFIX"
else
  VENV_DIR="$PWD/venv"
fi
# Git Bash wants /c/... paths; the variables above may hold C:\... paths.
command -v cygpath >/dev/null 2>&1 && VENV_DIR="$(cygpath -u "$VENV_DIR")"
VENV_PY="$VENV_DIR/Scripts/python.exe"
if [ ! -x "$VENV_PY" ] && [ -x "$VENV_DIR/python.exe" ]; then VENV_PY="$VENV_DIR/python.exe"; fi
VENV_CELERY="$VENV_DIR/Scripts/celery.exe"

if [ ! -x "$VENV_PY" ]; then
  echo "Missing $VENV_PY - activate your Python 3.10 environment (venv or conda) first, or create one: py -3.10 -m venv venv && venv/Scripts/python.exe -m pip install -r backend/requirements.txt" >&2
  exit 1
fi
if [ ! -x "$VENV_CELERY" ]; then
  echo "Missing $VENV_CELERY - install the backend requirements into that environment: $VENV_PY -m pip install -r backend/requirements.txt" >&2
  exit 1
fi
if [ ! -d "frontend/node_modules" ]; then
  echo "Missing frontend/node_modules — run: (cd frontend && npm install)" >&2
  exit 1
fi

PIDS=()

# Windows note: killing the PID bash reports for a `(cd dir && cmd) &` subshell with plain `kill`
# often leaves the real process (python.exe/node.exe/celery.exe) it spawned running, since that
# PID belongs to the subshell, not its child. taskkill's //T (tree) //F (force) reaches the whole
# tree; `kill` is only the fallback if taskkill itself isn't available.
cleanup() {
  echo
  echo "Stopping..."
  for pid in "${PIDS[@]:-}"; do
    [ -z "$pid" ] && continue
    taskkill //PID "$pid" //T //F >/dev/null 2>&1 || kill "$pid" 2>/dev/null
  done
  wait 2>/dev/null
}
trap cleanup INT TERM EXIT

# Celery worker. --pool=solo: Celery's default (prefork) pool needs os.fork(), which Windows has
# no equivalent of — confirmed directly (prefork fails immediately on this machine).
( cd backend && "$VENV_CELERY" -A app.celery_app worker --pool=solo --loglevel=info 2>&1 | sed -u 's/^/[celery-worker] /' ) &
PIDS+=($!)

# Celery beat, as its own process. Windows also refuses `-B` embedded beat outright ("-B option
# does not work on Windows") — confirmed directly — so worker and beat run separately here even
# though docker-compose.yml's Linux containers use the simpler embedded `-B` in production.
( cd backend && "$VENV_CELERY" -A app.celery_app beat --loglevel=info 2>&1 | sed -u 's/^/[celery-beat]   /' ) &
PIDS+=($!)

# Backend (FastAPI/uvicorn), reload on.
# --host explicit, not relying on uvicorn's default: confirmed "localhost" can resolve to ::1 in the
# browser first, whose connection then fails before any response (CORS headers included) is ever
# sent — Chrome reports that as "blocked by CORS policy", not a network error. frontend/.env's
# API_BASE_URL points at this same literal for the same reason.
( cd backend && "$VENV_PY" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000 2>&1 | sed -u 's/^/[backend]       /' ) &
PIDS+=($!)

# Frontend (Next.js). Not `npm run dev` directly: that script's TMPDIR="$PWD/.tmp" assignment is
# bash syntax, and `npm run` on Windows invokes it through cmd.exe, which fails on it — confirmed
# directly ('TMPDIR' is not recognized as an internal or external command). Running the same
# command here, in this actual bash shell, avoids that.
( cd frontend && mkdir -p .tmp && TMPDIR="$PWD/.tmp" ./node_modules/.bin/next dev 2>&1 | sed -u 's/^/[frontend]      /' ) &
PIDS+=($!)

echo "Celery worker, Celery beat, backend (:8000) and frontend (:3000) starting. Ctrl+C to stop all."
wait
