/* Mobile / tablet menu: same options as the desktop navbar (Home / Product experience / Workflows / Channels /
   Industries / FAQ) instead of the original API Docs / Pricing / Case Studies / Resources items. "Log in" is kept.
   The original items are hidden (not removed) so React's own tree is left alone. */
(function () {
  if (window.__hhMobileNav) return;
  window.__hhMobileNav = true;
  var ITEMS = [
    ['Home', 'section[data-track-section="hero"]'],
    ['Product experience', '#ai-agents-platform'],
    ['Workflows', 'section[data-track-view="workflows"]'],
    ['Channels', 'section[data-track-view="omnichannel_banner"]'],
    ['Industries', 'section[data-track-view="industry_solutions"]'],
    ['FAQ', 'section[data-track-view="faq"]'],
    ['Pricing', null, '/pricing'], // not a section: opens the pricing page
    ['Security', null, '/security'],
    ['Contact sales', null, '/contact-sales'] // opens the contact-sales page
  ];
  var LINK_CLS = 'button button--full-width button--lg button--ghost h-12 justify-start rounded-xl px-4 font-semibold focus-visible:status-focused';

  function activeIndex() {
    var on = document.querySelector('header ul.hh-nav a.hh-on');
    return on ? +on.getAttribute('data-hh-i') : 0;
  }
  function closeMenu() {
    var b = document.querySelector('nav button[aria-label="Toggle menu"], header button[aria-label="Toggle menu"]');
    if (b && b.getAttribute('aria-expanded') !== 'false') b.click();
  }
  function go(i) {
    if (ITEMS[i][2]) { window.location.assign(ITEMS[i][2]); return; }
    closeMenu();
    // wait for the menu to collapse (and scroll lock to release) before scrolling
    setTimeout(function () {
      var t = document.querySelector(ITEMS[i][1]);
      if (i === 0 || !t) window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (ITEMS[i][0] === 'FAQ' && window.hhFaqEnter) window.hhFaqEnter();
      else t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 320);
  }
  function build(ul) {
    var first = ul.firstElementChild, act = activeIndex();
    // hide every original item except the "Log in" one
    Array.prototype.forEach.call(ul.children, function (li) {
      if (li.classList.contains('hh-mitem')) return;
      if (li.querySelector('a[data-track-item="log_in_cta"]')) return;
      li.classList.add('hh-mhide');
    });
    ITEMS.forEach(function (it, i) {
      var li = document.createElement('li'); li.className = 'hh-mitem';
      var a = document.createElement('a'); a.className = LINK_CLS + (i === act ? ' hh-on' : '');
      a.textContent = it[0]; a.href = it[2] || (i === 0 ? '/' : it[1].charAt(0) === '#' ? it[1] : '#' + it[0].toLowerCase().replace(/\s+/g, '-'));
      a.addEventListener('click', function (e) { if (!it[2]) e.preventDefault(); go(i); });
      li.appendChild(a); ul.insertBefore(li, first);
    });
    // signed-in visitors also get "Log out" (the original "Log in" item is hidden for them); CSS shows it only when signed in
    var out = document.createElement('li'); out.className = 'hh-mitem hh-mlogout';
    var oa = document.createElement('a'); oa.className = LINK_CLS; oa.textContent = 'Log out'; oa.href = '/logout';
    out.appendChild(oa); ul.appendChild(out);
    ul.classList.add('hh-mnav');
  }
  function scan() {
    var uls = document.querySelectorAll('nav ul.flex-col');
    for (var k = 0; k < uls.length; k++) {
      var ul = uls[k];
      if (ul.classList.contains('hh-mnav') || ul.classList.contains('hh-nav')) continue;
      if (ul.querySelector('a[data-track-item="api_docs"]') && ul.querySelector('a[data-track-item="log_in_cta"]')) build(ul);
    }
  }
  var pend = false;
  function schedule() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; scan(); }); }
  function start() { scan(); new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
