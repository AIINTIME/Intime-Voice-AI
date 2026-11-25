/* Helpers for the public website when the product lives on another host (app.hiandhello.ai).
   The server injects window.__HH = { app: "<app origin>" } before this runs; with no app origin (local single-host dev)
   every helper is a no-op and links stay relative.
     hhApp(path)  -> absolute app URL for product paths (/login, /signup, /dashboard, /logout, /install), unchanged for everything else
     hhAuth()     -> { authed, role, app }: from this origin's saved login, or from the "hh_auth_hint" cookie the app sets on the shared
                     parent domain (the app host's localStorage can't be read from here). The cookie holds the role only, never a token. */
(function () {
  if (window.hhApp) return;
  var C = window.__HH || {};
  var APP = String(C.app || '').replace(/\/+$/, '');
  var APP_PATH = /^\/(login|logout|signup|dashboard|coming-soon|install)(?=$|[\/?#])/;
  window.hhApp = function (p) { return APP && APP_PATH.test(p) ? APP + p : p; };
  window.hhAuth = function () {
    try {
      var raw = localStorage.getItem('intime-auth-session');
      if (raw) { var s = JSON.parse(raw); return { authed: true, role: s && s.role || null, app: s && typeof s.app === 'boolean' ? s.app : null }; }
    } catch (e) {}
    try {
      var m = document.cookie.match(/(?:^|; )hh_auth_hint=([^;]*)/);
      if (m) { var h = JSON.parse(decodeURIComponent(m[1])); return { authed: true, role: h && h.role || null, app: h && typeof h.app === 'boolean' ? h.app : null }; }
    } catch (e) {}
    return { authed: false, role: null, app: null };
  };
})();
