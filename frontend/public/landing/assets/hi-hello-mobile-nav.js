/* Mobile / tablet menu: the same ordered section map as the desktop navbar. "Log in" is kept.
   The original items are hidden (not removed) so React's own tree is left alone. */
(function () {
  if (window.__hhMobileNav) return;
  var NAV=window.hhNavigation;if(!NAV)return;
  window.__hhMobileNav = true;
  var ITEMS=NAV.items;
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
    if (ITEMS[i].href) { window.location.assign(ITEMS[i].href); return; }
    closeMenu();
    // wait for the menu to collapse (and scroll lock to release) before scrolling
    setTimeout(function () {
      var t = document.querySelector(ITEMS[i].selector);
      if (i === 0 || !t) window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (ITEMS[i].label === 'FAQ' && window.hhFaqEnter) window.hhFaqEnter();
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
    NAV.mobile(ul,true,function(e,it,i){
      if(it.href)return;
      e.preventDefault();go(i);
    });
    NAV.mark(ul,act);
    // signed-in visitors also get "Log out" (the original "Log in" item is hidden for them); CSS shows it only when signed in
    var out = document.createElement('li'); out.className = 'hh-mitem hh-mlogout';
    var oa = document.createElement('a'); oa.className = LINK_CLS; oa.textContent = 'Log out'; oa.href = (window.hhApp || function (p) { return p; })('/logout');
    out.appendChild(oa); ul.appendChild(out);
    ul.classList.add('hh-mnav');
  }
  function scan() {
    var uls = document.querySelectorAll('nav ul.flex-col');
    for (var k = 0; k < uls.length; k++) {
      var ul = uls[k];
      if (ul.classList.contains('hh-mnav') || ul.classList.contains('hh-nav')) continue;
      // The menu is the list that holds the "Log in" item. (It used to also need an "API docs" item, which the site no longer has.)
      if (ul.querySelector('a[data-track-item="log_in_cta"]')) build(ul);
    }
  }
  var pend = false;
  function schedule() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; scan(); }); }
  function start() { scan(); new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
