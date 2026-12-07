# PowerShell equivalent of start-dev.sh — for running without Git Bash installed/selected.
# Starts everything needed for local dev in one window: Celery (worker + beat), the FastAPI
# backend, and the Next.js frontend. Ctrl+C stops all of them.
#
# Celery matters now because the scheduler/campaign/webhook-delivery ticks that used to run
# in-process inside the backend (asyncio loops in app/main.py) now run only via Celery Beat (see
# backend/app/celery_app.py) — without the worker+beat jobs below, scheduled calls don't dial,
# campaigns don't tick, and webhook deliveries don't send.
#
# Run from PowerShell (Windows PowerShell 5.1 or PowerShell 7+), from anywhere — this cd's to the
# directory this script itself lives in:
#     .\start-dev.ps1
# If Windows blocks script execution, either run once: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
# or run this script with:  powershell -ExecutionPolicy Bypass -File .\start-dev.ps1

Set-Location $PSScriptRoot
$root = $PSScriptRoot

# Use the Python environment that is already active in this shell; if none is active, fall back to <repo>\venv.
# The backend targets Python 3.10 (see backend/README.md).
#   - a standard venv sets VIRTUAL_ENV            -> python.exe is in <env>\Scripts
#   - a conda environment sets CONDA_PREFIX       -> python.exe is in <env> itself (celery.exe is still in <env>\Scripts)
$venvDir = if ($env:VIRTUAL_ENV) { $env:VIRTUAL_ENV } elseif ($env:CONDA_PREFIX) { $env:CONDA_PREFIX } else { Join-Path $root "venv" }
$venvPython = Join-Path $venvDir "Scripts\python.exe"
if (-not (Test-Path $venvPython) -and (Test-Path (Join-Path $venvDir "python.exe"))) { $venvPython = Join-Path $venvDir "python.exe" }
$venvCelery = Join-Path $venvDir "Scripts\celery.exe"

# Keep the text of these messages plain ASCII: Windows PowerShell 5.1 reads a UTF-8 file without a BOM as ANSI,
# and a long dash there turns into a curly quote that breaks the string (that hid the real error before).
if (-not (Test-Path $venvPython)) {
    Write-Error "Missing $venvPython - activate your Python 3.10 environment (venv or conda) first, or create one: py -3.10 -m venv venv; venv\Scripts\python.exe -m pip install -r backend\requirements.txt"
    exit 1
}
if (-not (Test-Path $venvCelery)) {
    Write-Error "Missing $venvCelery - install the backend requirements into that environment: $venvPython -m pip install -r backend\requirements.txt"
    exit 1
}
if (-not (Test-Path (Join-Path $root "frontend\node_modules"))) {
    Write-Error "Missing frontend\node_modules - run: cd frontend; npm install"
    exit 1
}

# Each job gets its own PowerShell child process managed by a Windows Job Object, so Stop-Job
# reliably tears down the whole tree it starts (confirmed directly: uvicorn's reloader+worker pair,
# and next.cmd's wrapped node.exe, both fully terminate — no PID-tree workaround needed here, unlike
# start-dev.sh's Git Bash/MSYS equivalent).
$jobs = @()

$jobs += Start-Job -Name "celery-worker" -ScriptBlock {
    param($root, $venvCelery)
    Set-Location (Join-Path $root "backend")
    & $venvCelery -A app.celery_app worker --pool=solo --loglevel=info
} -ArgumentList $root, $venvCelery

$jobs += Start-Job -Name "celery-beat" -ScriptBlock {
    param($root, $venvCelery)
    Set-Location (Join-Path $root "backend")
    & $venvCelery -A app.celery_app beat --loglevel=info
} -ArgumentList $root, $venvCelery

$jobs += Start-Job -Name "backend" -ScriptBlock {
    param($root, $venvPython)
    Set-Location (Join-Path $root "backend")
    # --host explicit, not relying on uvicorn's default: confirmed on this machine that "localhost" can
    # resolve to ::1 in the browser first, whose connection then fails before any response (CORS headers
    # included) is ever sent — Chrome reports that as "blocked by CORS policy", not a network error. The
    # frontend's own API_BASE_URL (frontend/.env) points at this same literal for the same reason.
    & $venvPython -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
} -ArgumentList $root, $venvPython

$jobs += Start-Job -Name "frontend" -ScriptBlock {
    param($root)
    Set-Location (Join-Path $root "frontend")
    & ".\node_modules\.bin\next.cmd" dev
} -ArgumentList $root

Write-Host "Celery worker, Celery beat, backend (:8000) and frontend (:3000) starting. Ctrl+C to stop all."

try {
    while ($true) {
        foreach ($j in $jobs) {
            # 2>&1 merges the job's error stream (uvicorn/celery log their INFO lines to stderr,
            # which Receive-Job would otherwise surface as multi-line formatted error records
            # instead of plain text — confirmed directly) into plain output text.
            Receive-Job -Job $j 2>&1 | ForEach-Object { Write-Host "[$($j.Name)] $_" }
        }
        Start-Sleep -Milliseconds 500
    }
}
finally {
    Write-Host ""
    Write-Host "Stopping..."
    foreach ($j in $jobs) {
        Stop-Job -Job $j -ErrorAction SilentlyContinue | Out-Null
        Receive-Job -Job $j -ErrorAction SilentlyContinue 2>&1 | ForEach-Object { Write-Host "[$($j.Name)] $_" }
        Remove-Job -Job $j -Force -ErrorAction SilentlyContinue
    }
}
