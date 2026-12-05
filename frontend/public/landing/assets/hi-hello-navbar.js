/* Navbar behaviour for standalone marketing pages: the same as the home page's React navbar (which can't run on a static page).
   - at the very top the bar is clear; after the page scrolls 80px it shrinks into a centred pill (back out below 40px), with the same
     spring (stiffness 420, damping 38, mass .6) the home page uses; the centre links fade out as it shrinks
   - once the page content has scrolled out of view (the footer) the bar slides away
   - phones and small tablets: the menu button opens a panel with the same links
   The look itself comes from hi-hello-navbar.css and the site's Tailwind stylesheets. */
(function () {
  var nav = document.querySelector('nav[data-track-section="navbar"]');
  if (!nav || nav.__hhBar) return;
  nav.__hhBar = true;
  var root = nav.querySelector('[data-hh-pill-root]'), glass = nav.querySelector('[data-hh-glass]'), center = nav.querySelector('[data-hh-center]');
  var toggle = nav.querySelector('[data-hh-toggle]'), panel = nav.querySelector('[data-hh-panel]'), overlay = nav.querySelector('[data-hh-overlay]');
  var NAV=window.hhNavigation;
  if(NAV){
    if(center)NAV.desktop(center,false);
    var mobileList=panel&&panel.querySelector('ul');if(mobileList)NAV.mobile(mobileList,false);
    var pageIndex=NAV.items.findIndex(function(item){return item.href===window.location.pathname.replace(/\/$/,'');});
    if(center)NAV.mark(center,pageIndex);if(mobileList)NAV.mark(mobileList,pageIndex);
    if(pageIndex>=0)nav.querySelectorAll('a[data-hh-i="'+pageIndex+'"]').forEach(function(a){a.setAttribute('aria-current','page');});
  }
  var html = document.documentElement;
  var reduce = false; try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---- top of the page: the glass is cleared (hi-hello-navbar.css keys on html[data-hh-top]) ---- */
  function top() { var want = (window.scrollY || 0) < 4; if (want !== html.hasAttribute('data-hh-top')) { if (want) html.setAttribute('data-hh-top', ''); else html.removeAttribute('data-hh-top'); } }
  top(); window.addEventListener('scroll', top, { passive: true });
  if (window.MutationObserver) new MutationObserver(top).observe(html, { attributes: true });

  /* ---- spring: --pill (0..1) and the slide-away offset y (0..-100) ---- */
  var K = 420, C = 38, M = .6;
  var anim = { pill: { x: 0, v: 0, to: 0, eps: .0008 }, y: { x: 0, v: 0, to: 0, eps: .4 } }, raf = 0, last = 0;
  function paint() {
    root.style.setProperty('--pill', String(+anim.pill.x.toFixed(4)));
    root.style.transform = Math.abs(anim.y.x) < .05 ? 'none' : 'translateY(' + anim.y.x.toFixed(2) + 'px)';
  }
  function tick(t) {
    var dt = Math.min(.05, (t - last) / 1000 || .016); last = t; var moving = false;
    for (var k in anim) {
      var s = anim[k], n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
      for (var i = 0; i < n; i++) { var a = (-K * (s.x - s.to) - C * s.v) / M; s.v += a * h; s.x += s.v * h; }
      if (Math.abs(s.x - s.to) < s.eps && Math.abs(s.v) < s.eps * 20) { s.x = s.to; s.v = 0; } else moving = true;
    }
    paint(); raf = moving ? requestAnimationFrame(tick) : 0;
  }
  function go(k, to) {
    anim[k].to = to;
    if (reduce) { anim[k].x = to; anim[k].v = 0; paint(); return; }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  /* ---- pill ---- */
  var ON = 'border-[rgba(17,24,39,0.10)] shadow-[0_6px_16px_-4px_var(--tw-shadow-color)] shadow-foreground/[0.12] dark:border-white/10 dark:shadow-[inset_0_0_0_1px_var(--tw-shadow-color)] dark:shadow-white/[0.08]';
  var OFF = 'border-transparent shadow-none';
  var BASE = glass.className.replace(OFF, '').replace(/\s+$/, '');
  var pill = false;
  function setPill(on) {
    if (on === pill) return; pill = on;
    glass.className = BASE + ' ' + (on ? ON : OFF);
    if(on&&NAV)NAV.close(false);
    if (center) { // the centre links: fade out quickly, fade back in after a short delay (as the home page does)
      center.style.transition = on ? 'opacity .1s ease-out, visibility 0s linear .1s' : 'opacity .18s ease-out .08s, visibility 0s linear .08s';
      center.style.opacity = on ? '0' : '1'; center.style.visibility = on ? 'hidden' : 'visible'; center.style.pointerEvents = on ? 'none' : '';
    }
    go('pill', on ? 1 : 0);
  }
  function onScroll() { var y = window.scrollY || 0; if (reduce) setPill(false); else if (y > 80) setPill(true); else if (y < 40) setPill(false); }
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });

  /* ---- slide away once the page content is out of view (only the footer left), unless the menu is open or a link has keyboard focus ---- */
  var gone = false, focusRing = false, open = false;
  function slide() { var hide = gone && !open && !focusRing; go('y', hide ? -100 : 0); root.classList.toggle('pointer-events-none', hide); }
  var stage = document.querySelector('.hhpp-stage') || document.querySelector('main');
  if (stage && window.IntersectionObserver) new IntersectionObserver(function (es) { gone = !es[0].isIntersecting; slide(); }, { rootMargin: '-' + (nav.offsetHeight / 2) + 'px 0px 0px 0px' }).observe(stage);
  var header = nav.querySelector('header');
  header.addEventListener('focusin', function (e) { try { focusRing = e.target.matches(':focus-visible'); } catch (x) { focusRing = false; } slide(); });
  header.addEventListener('focusout', function (e) { if (!header.contains(e.relatedTarget)) { focusRing = false; slide(); } });

  /* ---- phone / tablet menu ---- */
  var BARS = toggle.innerHTML;
  var CROSS = '<svg aria-hidden="true" width="22px" height="22px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><mask id="hh-ico-cross" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#000"></rect><g fill="none" style="color:#fff"><path d="M4.75 4.75L19.25 19.25M19.25 4.75L4.75 19.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path></g></mask><rect width="24" height="24" fill="currentColor" mask="url(#hh-ico-cross)"></rect></svg>';
  var hideTimer = 0;
  // open: a soft drop-and-grow; close: a quicker retreat. The same easing the page's own animations use.
  var EASE_OPEN = 'opacity .28s cubic-bezier(.22,1,.36,1), transform .32s cubic-bezier(.22,1,.36,1)', EASE_CLOSE = 'opacity .18s ease-in, transform .2s ease-in';
  var HIDDEN = 'translateY(-14px) scale(.97)';
  panel.style.transformOrigin = 'top center';
  panel.style.transition = reduce ? 'none' : EASE_OPEN;
  overlay.style.transition = reduce ? 'none' : 'opacity .24s ease-out';
  function setMenu(on) {
    if (on === open) return; open = on; clearTimeout(hideTimer);
    toggle.setAttribute('aria-expanded', on ? 'true' : 'false'); toggle.innerHTML = on ? CROSS : BARS;
    if (on) {
      // start from the hidden pose, show, then let the transition run to the open pose
      panel.style.transition = 'none'; panel.style.opacity = '0'; panel.style.transform = HIDDEN;
      panel.hidden = false; overlay.hidden = false; void panel.offsetWidth;
      panel.style.transition = reduce ? 'none' : EASE_OPEN;
      panel.style.opacity = '1'; panel.style.transform = 'none'; overlay.style.opacity = '1';
    } else {
      panel.style.transition = reduce ? 'none' : EASE_CLOSE;
      panel.style.opacity = '0'; panel.style.transform = HIDDEN; overlay.style.opacity = '0';
      hideTimer = setTimeout(function () { panel.hidden = true; overlay.hidden = true; }, reduce ? 0 : 220);
    }
    slide();
  }
  toggle.addEventListener('click', function () { setMenu(!open); });
  overlay.addEventListener('click', function () { setMenu(false); });
  panel.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { setMenu(false); toggle.focus(); } });
  // widening the window to desktop size closes the menu (the toggle is hidden there)
  try { var mq = window.matchMedia('(min-width: 1280px)'); (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function (e) { if (e.matches) setMenu(false); }); } catch (e) {}
})();
