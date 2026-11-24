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

VENV_PY="venv/Scripts/python.exe"
VENV_CELERY="venv/Scripts/celery.exe"

if [ ! -x "$VENV_PY" ]; then
  echo "Missing $VENV_PY — create the venv first: py -3.11 -m venv venv && venv/Scripts/python.exe -m pip install -r backend/requirements.txt" >&2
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
( cd backend && "../$VENV_CELERY" -A app.celery_app worker --pool=solo --loglevel=info 2>&1 | sed -u 's/^/[celery-worker] /' ) &
PIDS+=($!)

# Celery beat, as its own process. Windows also refuses `-B` embedded beat outright ("-B option
# does not work on Windows") — confirmed directly — so worker and beat run separately here even
# though docker-compose.yml's Linux containers use the simpler embedded `-B` in production.
( cd backend && "../$VENV_CELERY" -A app.celery_app beat --loglevel=info 2>&1 | sed -u 's/^/[celery-beat]   /' ) &
PIDS+=($!)

# Backend (FastAPI/uvicorn), reload on.
( cd backend && "../$VENV_PY" -m uvicorn app.main:app --reload --port 8000 2>&1 | sed -u 's/^/[backend]       /' ) &
PIDS+=($!)

# Frontend (Next.js). Not `npm run dev` directly: that script's TMPDIR="$PWD/.tmp" assignment is
# bash syntax, and `npm run` on Windows invokes it through cmd.exe, which fails on it — confirmed
# directly ('TMPDIR' is not recognized as an internal or external command). Running the same
# command here, in this actual bash shell, avoids that.
( cd frontend && mkdir -p .tmp && TMPDIR="$PWD/.tmp" ./node_modules/.bin/next dev 2>&1 | sed -u 's/^/[frontend]      /' ) &
PIDS+=($!)

echo "Celery worker, Celery beat, backend (:8000) and frontend (:3000) starting. Ctrl+C to stop all."
wait
