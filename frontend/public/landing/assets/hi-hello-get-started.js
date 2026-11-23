/* Signed-in CTA: "Get Started" for anyone who can use the app (an Admin, or a User with pages switched on), else "View profile".
   Opens the app dashboard, whose auth gate sends a User to the first page they may open, or to their profile page.
   "Log in" opens /login and "Sign up" /signup.
   1) Rewrites the links' href, so plain navigation, middle-click and "open in new tab" all work.
   2) Capture-phase click handler as a backstop, in case React re-renders the original href. */
(function () {
  if (window.__hhGetStarted) return;
  window.__hhGetStarted = true;
  // The product may live on another host (app.hiandhello.ai): hhApp() makes these absolute there and leaves them alone otherwise.
  var toApp = window.hhApp || function (p) { return p; };
  var DASHBOARD = toApp('/dashboard');
  var LOGIN = toApp('/login');
  var SIGNUP = toApp('/signup');
  var LOGOUT = toApp('/logout');
  // after signing out the app sends the visitor back to the page they were on; it can't read that from a cross-host Referer, so say it explicitly
  function withReturn(h) { return /\/logout(\?|$)/.test(h) && h.indexOf('return=') < 0 ? h + (h.indexOf('?') < 0 ? '?' : '&') + 'return=' + encodeURIComponent(location.pathname) : h; }
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href*="/logout"]'); if (a) a.setAttribute('href', withReturn(a.getAttribute('href'))); }, true);
  var ctaLabel = 'Get Started';

  // Is someone logged in? The app (same origin) keeps its login under this key in localStorage.
  // <html class="hh-authed"> makes the CSS show "Get Started" and hide "Log in" / "Contact Sales".
  function syncAuthState() {
    var authed = false;
    ctaLabel = 'Get Started';
    try {
      // this origin's saved login, or the shared "signed in" hint cookie when the app is on another host (see hi-hello-hosts.js)
      var a = window.hhAuth ? window.hhAuth() : null;
      if (a) { authed = a.authed; if (a.app === false || (a.app == null && a.role && a.role !== 'admin')) ctaLabel = 'View profile'; }
      else { var raw = window.localStorage.getItem('intime-auth-session'); authed = !!raw; var session = raw && JSON.parse(raw); if (session && (session.app === false || (session.app == null && session.role && session.role !== 'admin'))) ctaLabel = 'View profile'; }
    } catch (e) {}
    document.documentElement.classList.toggle('hh-authed', authed);
    fixLinks();
  }
  syncAuthState();
  window.addEventListener('storage', syncAuthState);
  window.addEventListener('pageshow', syncAuthState); // back/forward cache: the login may have changed

  // Where a CTA should go: LOGIN for "Log in", DASHBOARD for the others, null if `el` is not a CTA.
  function targetFor(el) {
    if (!el || el.tagName !== 'A' && el.tagName !== 'BUTTON') return null;
    var item = el.getAttribute('data-track-item');
    if (item === 'log_in_cta') return LOGIN;
    if (item === 'sign_up_cta') return SIGNUP; // the "Get started now" section's "Sign up"
    if (item === 'get_started_cta') return DASHBOARD; // navbar CTA, labelled in hi-hello-buttons.css
    if ((el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'get started') return DASHBOARD;
    return null;
  }

  function fixLinks() {
    var links = document.querySelectorAll('a[data-track-item="get_started_cta"], a[data-track-item="sign_up_cta"], a[href="/login"], a[href="/book-a-demo"], a.hhp-in[href="/dashboard"]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      if (a.getAttribute('data-track-item') === 'get_started_cta') {
        if (a.getAttribute('data-hh-cta-label') !== ctaLabel) a.setAttribute('data-hh-cta-label', ctaLabel);
        if (a.getAttribute('aria-label') !== ctaLabel) a.setAttribute('aria-label', ctaLabel);
      } else if (a.classList.contains('hhp-in') && a.textContent !== ctaLabel) {
        a.textContent = ctaLabel;
      }
      // a leftover /book-a-demo text link is left alone (the proxy sends it to /contact-sales on the website)
      if (a.getAttribute('href') === '/book-a-demo' && a.getAttribute('data-track-item') !== 'get_started_cta') continue;
      var dest = targetFor(a) || DASHBOARD;
      if (a.getAttribute('href') !== dest) {
        a.setAttribute('href', dest);
        a.removeAttribute('target');
      }
    }
  }

  // Navbar "Contact Sales" (it replaced "Request Demo", which replaced "Sign up"): a clone of the "Get Started" button, placed between it and "Log in" (desktop, like
  // Log in). It opens the contact page, which is part of the website, so the link stays relative.
  // Injected after hydration so React's own tree is untouched; re-added if React re-renders the navbar.
  var REQUEST_DEMO = '/contact-sales';
  function addRequestDemo() {
    var login = document.querySelector('header a[data-track-item="log_in_cta"]');
    var gs = document.querySelector('header a[data-track-item="get_started_cta"]');
    if (!login || !gs) return;
    var slot = login.parentElement; // the "hidden xl:block" wrapper around Log in
    if (!slot || !slot.parentElement) return;
    if (slot.parentElement.querySelector('a[data-hh-request-demo]')) return;
    var a = gs.cloneNode(false);
    a.removeAttribute('aria-label');
    a.removeAttribute('data-hh-cta-label');
    a.removeAttribute('target');
    a.setAttribute('href', REQUEST_DEMO);
    a.setAttribute('data-track-item', 'request_demo_nav');
    a.setAttribute('data-hh-request-demo', '');
    a.textContent = 'Contact Sales';
    slot.parentElement.insertBefore(a, slot);
  }

  // Navbar "Log out": shown only to signed-in visitors (CSS keys it on html.hh-authed), next to "Get Started". It links to the app's
  // /logout page, which signs out properly (server-side too) and brings the visitor back here. Re-added if React redraws the navbar.
  function addLogOut() {
    var gs = document.querySelector('header a[data-track-item="get_started_cta"]');
    if (!gs || !gs.parentElement) return;
    if (gs.parentElement.querySelector('a[data-hh-logout]')) return;
    var a = gs.cloneNode(false);
    a.removeAttribute('aria-label');
    a.removeAttribute('data-hh-cta-label');
    a.removeAttribute('target');
    a.setAttribute('href', LOGOUT);
    a.setAttribute('data-track-item', 'log_out_nav');
    a.setAttribute('data-hh-logout', '');
    a.textContent = 'Log out';
    gs.parentElement.insertBefore(a, gs);
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; fixLinks(); addRequestDemo(); addLogOut(); });
  }
  fixLinks(); addRequestDemo(); addLogOut();
  // "Log out" and "Contact Sales" are also in the page's HTML. If the page's own code redraws the navbar and drops them, put them back
  // straight away (this observer's callback runs before the next paint), so a visitor never sees a button vanish and return.
  new MutationObserver(function () {
    if (!document.querySelector('a[data-hh-logout]')) addLogOut();
    if (!document.querySelector('a[data-hh-request-demo]')) addRequestDemo();
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () { fixLinks(); addRequestDemo(); addLogOut(); });
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    var el = e.target.closest && e.target.closest('a,button');
    var dest = targetFor(el);
    if (!dest) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(dest, '_blank');
    else window.location.assign(dest);
  }, true);
})();
