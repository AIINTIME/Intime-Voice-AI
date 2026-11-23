# PowerShell equivalent of stop-dev.sh. Force-stops everything start-dev.ps1 starts, in case
# closing its window didn't take everything down with it (e.g. the window was closed via the X
# button rather than Ctrl+C, so start-dev.ps1's own `finally` cleanup never ran). Doesn't rely on
# that script's jobs still existing — finds processes by port (backend, frontend) and by name
# (celery) and stops them directly, same approach as stop-dev.sh.
#
# Uses taskkill /T (tree) rather than Stop-Process: confirmed directly that Stop-Process on just
# the PID netstat reports for a port is NOT enough here — uvicorn --reload's listening socket is
# attributed to its reloader process, but the reloader's own spawned worker child (a separate PID)
# is the one actually serving requests on it, and survives Stop-Process on the reloader alone, kept
# the port fully functional and the backend fully reachable after a "successful" stop. taskkill /T
# kills that whole tree in one shot.
#
# Caveat: the celery kill below is by process name, not by port (Celery binds none) — it stops ALL
# celery.exe processes on this machine, not just this project's. Fine for a single-project dev box;
# be aware if you ever run another Celery project on the same machine.
#
# Run:  .\stop-dev.ps1
# If Windows blocks script execution: powershell -ExecutionPolicy Bypass -File .\stop-dev.ps1

function Stop-ByPort {
    param([int]$Port)
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) {
        Write-Host "Nothing listening on port $Port"
        return
    }
    foreach ($procId in ($conns.OwningProcess | Sort-Object -Unique)) {
        Write-Host "Killing PID $procId and its process tree (port $Port)"
        taskkill /PID $procId /T /F *> $null
    }
}

function Stop-ByName {
    param([string]$Name)
    $procs = Get-Process -Name $Name -ErrorAction SilentlyContinue
    if (-not $procs) {
        Write-Host "No $Name process found"
        return
    }
    foreach ($p in $procs) {
        Write-Host "Killing PID $($p.Id) and its process tree ($Name)"
        taskkill /PID $p.Id /T /F *> $null
    }
}

Stop-ByPort -Port 8000   # backend
Stop-ByPort -Port 3000   # frontend
Stop-ByName -Name celery # celery worker + beat (no port to key off); Get-Process strips .exe

Write-Host "Done."
