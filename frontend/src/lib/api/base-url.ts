/** Backend address, baked in at build time. Trailing slashes are removed: "https://host/" + "/api/x" would
 *  become "https://host//api/x", which the server answers with 404.
 *
 *  Default is the literal 127.0.0.1, not "localhost": uvicorn's local dev run (start-dev.ps1/.sh) binds no
 *  --host, which defaults to IPv4-only 127.0.0.1 — confirmed on this stack that "localhost" can resolve to
 *  ::1 first in the browser, whose connection then fails outright before any CORS headers are ever sent,
 *  and Chrome reports that failed connection as "blocked by CORS policy" rather than a clearer network error. */
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
