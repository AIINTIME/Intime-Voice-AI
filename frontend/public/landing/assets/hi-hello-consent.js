/* Cookie consent for the public pages. Writes the same "cookie-consent" cookie the page head reads before Google Tag Manager loads
   (Consent Mode defaults: everything denied until the visitor accepts), and sends the update to Google when the choice changes.
   Analytics only; advertising storage is never granted. Reopen with window.hhConsent.open() or any [data-hh-cookie-prefs] element. */
(function () {
  'use strict';
  if (window.hhConsent) return;
  var KEY = 'cookie-consent', root;
  function read() {
    try { var m = document.cookie.match(/(?:^|; )cookie-consent=([^;]*)/), s = m && JSON.parse(decodeURIComponent(m[1])); return s && s.version === '2.0' && s.preferences ? s.preferences : null; }
    catch (e) { return null; }
  }
  function write(analytics) {
    var v = { version: '2.0', timestamp: new Date().toISOString(), preferences: { necessary: true, analytics: !!analytics, marketing: false } };
    document.cookie = KEY + '=' + encodeURIComponent(JSON.stringify(v)) + '; path=/; max-age=15552000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    if (window.gtag) window.gtag('consent', 'update', { analytics_storage: analytics ? 'granted' : 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  }
  var css = '.hh-consent{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000;width:min(620px,calc(100% - 32px));display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:14px 16px;background:#fff;color:#101010;border:1px solid #e5e7eb;border-radius:18px;box-shadow:0 18px 50px -12px rgba(16,64,143,.35),0 2px 8px rgba(16,24,40,.08);font:14px/1.45 automatGrotesk,"automatGrotesk Fallback",Arial,sans-serif}' +
    '.hh-consent p{margin:0;flex:1 1 260px;color:#374151}.hh-consent a{color:#1d55e6;text-decoration:underline;text-underline-offset:3px}' +
    '.hh-consent-btns{display:flex;gap:8px;margin-left:auto}.hh-consent button{font:inherit;font-weight:600;cursor:pointer;padding:9px 18px;border-radius:999px;border:1px solid #d6e3f8;background:#fff;color:#101010}' +
    '.hh-consent button[data-accept]{border-color:transparent;color:#fff;background:linear-gradient(105deg,#0074ff,#005ecb 30%,#0db900)}.hh-consent button:focus-visible{outline:2px solid #7aa7ff;outline-offset:2px}' +
    '.hh-linkbtn{font:inherit;color:#1d55e6;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px}';
  function close() { if (root) { root.remove(); root = null; } }
  function open() {
    if (root) return;
    if (!document.getElementById('hh-consent-css')) { var st = document.createElement('style'); st.id = 'hh-consent-css'; st.textContent = css; document.head.appendChild(st); }
    root = document.createElement('div'); root.className = 'hh-consent'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Cookie preferences');
    root.innerHTML = '<p>We’d like to use optional analytics cookies on our public pages to understand how visitors use Hi &amp; Hello — never inside the app. See our <a href="/cookies">Cookie Policy</a>.</p>' +
      '<div class="hh-consent-btns"><button type="button" data-decline>Decline</button><button type="button" data-accept>Accept</button></div>';
    root.querySelector('[data-decline]').addEventListener('click', function () { write(false); close(); });
    root.querySelector('[data-accept]').addEventListener('click', function () { write(true); close(); });
    document.body.appendChild(root);
    keep();
  }
  // The home page is a React tree that can redraw <body> after hydration and drop nodes it doesn't own: put the banner back until a choice is made.
  var kept = false, readds = 0;
  function keep() {
    if (kept || !window.MutationObserver) return; kept = true;
    new MutationObserver(function () { if (root && !root.isConnected && readds++ < 40) document.body.appendChild(root); }).observe(document.body, { childList: true });
  }
  window.hhConsent = { open: open, state: read };
  document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-hh-cookie-prefs]'); if (t) { e.preventDefault(); open(); } });
  function init() { if (!read()) open(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
