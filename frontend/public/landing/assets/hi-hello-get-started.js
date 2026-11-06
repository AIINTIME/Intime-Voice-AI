/* "Get Started" (shown only to logged-in visitors) opens the app dashboard; "Log in" opens /login and "Sign up" /signup.
   1) Rewrites the links' href, so plain navigation, middle-click and "open in new tab" all work.
   2) Capture-phase click handler as a backstop, in case React re-renders the original href. */
(function () {
  if (window.__hhGetStarted) return;
  window.__hhGetStarted = true;
  var DASHBOARD = '/dashboard';
  var LOGIN = '/login';
  var SIGNUP = '/signup';

  // Is someone logged in? The app (same origin) keeps its login under this key in localStorage.
  // <html class="hh-authed"> makes the CSS show "Get Started" and hide "Log in" / "Sign up".
  function syncAuthState() {
    var authed = false;
    try { authed = !!window.localStorage.getItem('intime-auth-session'); } catch (e) {}
    document.documentElement.classList.toggle('hh-authed', authed);
  }
  syncAuthState();
  window.addEventListener('storage', syncAuthState);
  window.addEventListener('pageshow', syncAuthState); // back/forward cache: the login may have changed

  // Where a CTA should go: LOGIN for "Log in", DASHBOARD for the others, null if `el` is not a CTA.
  function targetFor(el) {
    if (!el || el.tagName !== 'A' && el.tagName !== 'BUTTON') return null;
    var item = el.getAttribute('data-track-item');
    if (item === 'log_in_cta') return LOGIN;
    if (item === 'sign_up_nav' || item === 'sign_up_cta') return SIGNUP; // navbar clone / footer "Sign up"
    if (item === 'book_a_demo_cta') return DASHBOARD; // navbar CTA, relabelled "Get Started" in hi-hello-buttons.css
    if ((el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'get started') return DASHBOARD;
    return null;
  }

  function fixLinks() {
    var links = document.querySelectorAll('a[data-track-item="book_a_demo_cta"], a[data-track-item="sign_up_cta"], a[href="/login"], a[href="/book-a-demo"]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      // footer "Book a Demo" / "Request a demo" text links are left alone
      if (a.getAttribute('href') === '/book-a-demo' && a.getAttribute('data-track-item') !== 'book_a_demo_cta') continue;
      var dest = targetFor(a) || DASHBOARD;
      if (a.getAttribute('href') !== dest) {
        a.setAttribute('href', dest);
        a.removeAttribute('target');
      }
    }
  }

  // Navbar "Sign up": a clone of the "Get Started" button, placed between it and "Log in" (desktop, like Log in).
  // Injected after hydration so React's own tree is untouched; re-added if React re-renders the navbar.
  function addSignUp() {
    var login = document.querySelector('header a[data-track-item="log_in_cta"]');
    var gs = document.querySelector('header a[data-track-item="book_a_demo_cta"]');
    if (!login || !gs) return;
    var slot = login.parentElement; // the "hidden xl:block" wrapper around Log in
    if (!slot || !slot.parentElement) return;
    if (slot.parentElement.querySelector('a[data-hh-signup]')) return;
    var a = gs.cloneNode(false);
    a.removeAttribute('target');
    a.setAttribute('href', SIGNUP);
    a.setAttribute('data-track-item', 'sign_up_nav');
    a.setAttribute('data-hh-signup', '');
    a.textContent = 'Sign up';
    slot.parentElement.insertBefore(a, slot);
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; fixLinks(); addSignUp(); });
  }
  fixLinks(); addSignUp();
  document.addEventListener('DOMContentLoaded', function () { fixLinks(); addSignUp(); });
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
