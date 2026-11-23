#!/usr/bin/env bash
# Force-stops everything start-dev.sh starts. Use this if Ctrl+C in start-dev.sh's own terminal
# didn't take everything down — confirmed directly that signal delivery to a backgrounded Git Bash
# job on Windows isn't always reliable across process boundaries (a SIGINT sent to a running
# start-dev.sh from a separate shell did not trigger its cleanup trap), so this doesn't rely on
# signals at all: it finds processes by port (backend, frontend) and by name (celery), and
# taskkills each process tree directly.
#
# Caveat: the celery.exe kill below is by process name, not by port (Celery binds none) — it stops
# ALL celery.exe processes on this machine, not just this project's. Fine for a single-project dev
# box; be aware if you ever run another Celery project on the same machine.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

kill_by_port() {
  local port="$1" found=0
  for pid in $(netstat -ano | grep "LISTENING" | grep ":$port " | awk '{print $NF}' | sort -u); do
    echo "Killing PID $pid (port $port)"
    taskkill //PID "$pid" //T //F >/dev/null 2>&1
    found=1
  done
  [ "$found" = 0 ] && echo "Nothing listening on port $port"
}

kill_by_name() {
  local name="$1" found=0
  for pid in $(tasklist 2>/dev/null | grep -i "^$name" | awk '{print $2}'); do
    echo "Killing PID $pid ($name)"
    taskkill //PID "$pid" //T //F >/dev/null 2>&1
    found=1
  done
  [ "$found" = 0 ] && echo "No $name process found"
}

kill_by_port 8000   # backend
kill_by_port 3000   # frontend
kill_by_name celery.exe   # celery worker + beat (no port to key off)

echo "Done."
