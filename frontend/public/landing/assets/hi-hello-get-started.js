/* "Get Started" (and Log in / Sign up, since this app has no /login page) open the app dashboard.
   1) Rewrites the links' href, so plain navigation, middle-click and "open in new tab" all work.
   2) Capture-phase click handler as a backstop, in case React re-renders the original href. */
(function () {
  if (window.__hhGetStarted) return;
  window.__hhGetStarted = true;
  var DASHBOARD = '/dashboard';

  function isCta(el) {
    if (!el || el.tagName !== 'A' && el.tagName !== 'BUTTON') return false;
    if (el.getAttribute('data-track-item') === 'book_a_demo_cta') return true; // navbar CTA, relabelled "Get Started" in hi-hello-buttons.css
    var href = el.getAttribute('href');
    if (href === '/login') return true; // "Log in" / "Sign up"
    return (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'get started';
  }

  function fixLinks() {
    var links = document.querySelectorAll('a[data-track-item="book_a_demo_cta"], a[href="/login"], a[href="/book-a-demo"]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      // footer "Book a Demo" / "Request a demo" text links are left alone
      if (a.getAttribute('href') === '/book-a-demo' && a.getAttribute('data-track-item') !== 'book_a_demo_cta') continue;
      if (a.getAttribute('href') !== DASHBOARD) {
        a.setAttribute('href', DASHBOARD);
        a.removeAttribute('target');
      }
    }
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; fixLinks(); });
  }
  fixLinks();
  document.addEventListener('DOMContentLoaded', fixLinks);
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    var el = e.target.closest && e.target.closest('a,button');
    if (!isCta(el)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(DASHBOARD, '_blank');
    else window.location.assign(DASHBOARD);
  }, true);
})();
