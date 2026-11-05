/* Brand strip -> single-line auto-scrolling carousel (pause on hover/touch, drag or scroll by hand) */
(function () {
  var tries = 0;
  function build(sec) {
    var grid = sec.querySelector(':scope > div');
    if (!grid || sec.querySelector('.hh-marquee')) return;
    var items = Array.prototype.slice.call(grid.children);
    if (!items.length) return;
    var box = document.createElement('div'); box.className = 'hh-marquee'; box.setAttribute('aria-label', 'Our clients');
    var track = document.createElement('div'); track.className = 'hh-marquee-track';
    for (var c = 0; c < 2; c++) items.forEach(function (it) {
      var n = it.cloneNode(true);
      if (c) n.setAttribute('aria-hidden', 'true');
      var im = n.querySelector('img'); if (im) im.loading = 'eager';
      track.appendChild(n);
    });
    box.appendChild(track); sec.appendChild(box);
    document.documentElement.classList.add('hh-marq');

    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var pos = 0, paused = false, dragging = false, sx = 0, sl = 0;
    function half() { return track.scrollWidth / 2; }
    function wrap() { var h = half(); if (h && box.scrollLeft >= h) box.scrollLeft -= h; else if (box.scrollLeft <= 0 && h) box.scrollLeft += h; }
    box.addEventListener('scroll', function () { if (paused || dragging) { pos = box.scrollLeft; wrap(); } }, { passive: true });
    box.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') paused = true; });
    box.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !dragging) { paused = false; pos = box.scrollLeft; } });
    box.addEventListener('touchstart', function () { paused = true; }, { passive: true });
    box.addEventListener('touchend', function () { setTimeout(function () { paused = false; pos = box.scrollLeft; }, 1800); }, { passive: true });
    box.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse') return;
      dragging = true; sx = e.clientX; sl = box.scrollLeft; box.classList.add('hh-drag'); box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', function (e) { if (dragging) { box.scrollLeft = sl - (e.clientX - sx); wrap(); } });
    function end() { if (!dragging) return; dragging = false; box.classList.remove('hh-drag'); pos = box.scrollLeft; }
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);

    if (reduce) return;
    var last = performance.now(), SPEED = 38; // px per second
    function tick(t) {
      var dt = Math.min(64, t - last); last = t;
      if (!paused && !dragging && !document.hidden) {
        pos += SPEED * dt / 1000;
        var h = half(); if (h && pos >= h) pos -= h;
        box.scrollLeft = pos;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="logo_strip"]');
    var ok = sec && sec.querySelector('img');
    if (ok) { var k = Object.keys(sec).some(function (x) { return x.indexOf('__react') === 0; }); if (k || tries > 40) return build(sec); }
    if (++tries < 150) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
