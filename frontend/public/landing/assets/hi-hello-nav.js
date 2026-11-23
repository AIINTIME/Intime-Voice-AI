/* Home section navigation, using the same map as mobile and standalone pages. */
(function () {
  var NAV=window.hhNavigation;if(!NAV)return;
  var ITEMS=NAV.items.map(function(item){return [item.label,item.selector,item.href,item.hash];});
  var CLS = 'absolute top-1/2 left-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-2 xl:flex hh-nav';
  function mount() {
    var old = document.querySelector('header ul[class*="-translate-x-1/2"]:not(.hh-nav)');
    if (!old || document.querySelector('header ul.hh-nav')) return !!old;
    var ul = document.createElement('ul'); ul.className = CLS;
    NAV.desktop(ul,true,function(e,item,i){
        if (!item.selector) return;
        var t = document.querySelector(item.selector); if (!t) return;
        e.preventDefault();
        if (i === 0) window.scrollTo({ top: 0, behavior: 'smooth' });
        else if (item.label === 'FAQ' && window.hhFaqEnter) window.hhFaqEnter();
        else t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    old.parentNode.insertBefore(ul, old);
    mirror(old, ul);
    track(ul);
    return true;
  }
  // follow the original list's fade, so the options hide when the navbar shrinks into its pill
  function mirror(old, ul) {
    old.__hhm = true;
    function sync() {
      var o = parseFloat(old.style.opacity); if (isNaN(o)) o = 1;
      ul.style.opacity = o;
      ul.style.visibility = o < 0.05 ? 'hidden' : 'visible';
      ul.style.pointerEvents = o < 0.5 ? 'none' : '';
      if(o < 0.05)NAV.close(false);
    }
    sync();
    new MutationObserver(sync).observe(old, { attributes: true, attributeFilter: ['style'] });
  }
  function track(ul) {
    if (!window.IntersectionObserver) return;
    var links = ul.querySelectorAll('a'), vis = {};
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { vis[e.target.getAttribute('data-hh-k')] = e.isIntersecting ? e.intersectionRatio : 0; });
      var best = -1, bv = 0;
      Object.keys(vis).forEach(function (k) { if (vis[k] > bv) { bv = vis[k]; best = +k; } });
      NAV.mark(ul,best);
      document.querySelectorAll('ul.hh-mnav').forEach(function(menu){NAV.mark(menu,best);});
    }, { rootMargin: '-80px 0px -35% 0px', threshold: [0, .1, .25, .5] });
    var seen = {};
    function attach() {
      var missing = 0;
      ITEMS.forEach(function (it, i) {
        if (seen[i] || !it[1]) return;
        var t = document.querySelector(it[1]);
        if (t) { seen[i] = 1; t.setAttribute('data-hh-k', i); io.observe(t); } else missing++;
      });
      return missing;
    }
    if (attach()) { var n = 0, iv = setInterval(function () { if (!attach() || ++n > 80) clearInterval(iv); }, 300); }
  }
  // landing page opened at /#faq, /#contact ... (links from the pricing page): scroll to that section once it exists
  var hashTimer = 0, hashScrollTimer = 0;
  function followHash() {
    clearInterval(hashTimer); clearTimeout(hashScrollTimer);
    var h = (location.hash || '').replace('#', ''); if (!h) return;
    if (h === 'security') { location.replace('/security'); return; }
    var map = { contact: 'section[data-track-view="bottom_cta"]', platform: 'section[data-track-section="hero"]', workflows:'#integrations-workflows',channels:'#omnichannel-workspace' };
    ITEMS.forEach(function (it) { if (it[1]) {map[it[3]]=it[1];map[it[0].toLowerCase().replace(/\s+/g, '-')]=it[1];} });
    var sel = map[h]; if (!sel) return;
    var n = 0; hashTimer = setInterval(function () {
      var t = document.querySelector(sel);
      if (t && document.readyState === 'complete') {
        clearInterval(hashTimer);
        hashScrollTimer = setTimeout(function () {
          if (h === 'home' || h === 'platform') window.scrollTo({ top: 0 });
          else if (h === 'faq' && window.hhFaqEnter) window.hhFaqEnter({ instant: true });
          else t.scrollIntoView({ block: h === 'contact' ? 'center' : 'start' });
        }, 400);
      }
      else if (++n > 60) clearInterval(hashTimer);
    }, 250);
  }
  followHash();
  window.addEventListener('hashchange', followHash);
  // any other "Industries" link (e.g. the dropdown menu) scrolls to the Industry solutions section instead of leaving the page
  if (!window.__hhIndLink) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="/industries"]');
    var t = a && document.querySelector('section[data-track-view="industry_solutions"]');
    if (!t) return;
    e.preventDefault();
    t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  window.__hhIndLink = true;
  function owned(el) { return !!el && Object.keys(el).some(function (k) { return k.indexOf('__react') === 0; }); }
  var tries = 0, pend = false;
  function keep() {
    if (pend) return; pend = true;
    requestAnimationFrame(function () {
      pend = false;
      var old = document.querySelector('header ul[class*="-translate-x-1/2"]:not(.hh-nav)'), nav = document.querySelector('header ul.hh-nav');
      if (old && owned(old)) { if (!nav) mount(); else if (!old.__hhm) mirror(old, nav); }
      else if (nav && !old) { nav.style.opacity = 0; nav.style.visibility = 'hidden'; nav.style.pointerEvents = 'none'; }
    });
  }
  function poll() {
    var old = document.querySelector('header ul[class*="-translate-x-1/2"]:not(.hh-nav)');
    if (old && (owned(old) || tries > 80)) {
      mount();
      new MutationObserver(keep).observe(document.body, { childList: true, subtree: true });
      return;
    }
    if (++tries < 300) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
