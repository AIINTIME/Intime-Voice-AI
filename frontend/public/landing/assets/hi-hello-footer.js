/* Replaces the footer content with the Hi & Hello footer */
(function () {
  // Contact details shown in the footer
  var CONTACT = { email: 'support@intimeinc.co.in', phone: '+91 90385 72773', tel: '+919038572773' };

  var SOCIAL = {
    instagram: 'https://www.instagram.com/hiandhello.ai?srtk=MWNwMG05bzJjNDlzYQ%3D%3D&utm_source=qr',
    facebook: 'https://www.facebook.com/profile.php?id=61596139793181'
  };

  // Link columns. Each link is [label, section selector on the landing page (or null), page path (or null)].
  // A link with a selector scrolls to that section on the landing page; on other pages (pricing, contact sales) it opens /#section.
  // A link with only a path opens that page. A link with neither is shown as plain text (not clickable) until its page exists.
  var COLS = [
    ['Platform', [
      ['Overview', 'section[data-track-section="hero"]', '/'],
      ['Product experience', 'section[data-track-view="use_cases"]'],
      ['Workflows', 'section[data-track-view="workflows"]'],
      ['Channels', 'section[data-track-view="omnichannel_banner"]'],
      ['Industries', 'section[data-track-view="industry_solutions"]']
    ]],
    ['Explore', [
      ['Pricing', null, '/pricing'],
      ['FAQ', 'section[data-track-view="faq"]'],
      ['Contact sales', null, '/contact-sales']
    ]],
    // Legal pages. An entry without a path is shown as plain text until its page exists:
    // add the page's path as the 3rd value (e.g. ['Privacy Policy', null, '/privacy']).
    ['Legal', [
      ['Privacy Policy', null, '/privacy'],
      ['Terms of Service', null, '/terms'],
      ['Cookie Policy', null, '/cookies'],
      ['DPDP', null, '/dpdp']
    ]]
  ];

  var ICON = {
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    instagram: '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>',
    facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>'
  };
  function svg(name, size) {
    return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
  }
  function slug(s) { return s.toLowerCase().replace(/\s+/g, '-'); }
  function smooth() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }

  function linkEl(it, abs) {
    var sel = it[1], path = it[2];
    if (!sel && !path) { var s = document.createElement('span'); s.className = 'hh-fsoon'; s.textContent = it[0]; return s; }
    var a = document.createElement('a'); a.textContent = it[0];
    if (!sel) { a.href = path; return a; }
    if (abs) { a.href = path || '/#' + slug(it[0]); return a; }
    a.href = '#' + slug(it[0]);
    a.addEventListener('click', function (e) {
      var t = document.querySelector(sel); if (!t) return; e.preventDefault();
      if (path === '/') window.scrollTo({ top: 0, behavior: smooth() }); else t.scrollIntoView({ behavior: smooth(), block: 'start' });
    });
    return a;
  }

  // on other pages (pricing, contact sales) the same footer is drawn into <div id="hh-site-footer">; its section links then go to the landing page
  function build(abs) {
    var f = document.createElement('footer'); f.className = 'hh-footer'; f.setAttribute('data-hh-footer', '');
    var inner = document.createElement('div'); inner.className = 'hh-fi';
    inner.innerHTML =
      '<div class="hh-fmain">' +
        '<div class="hh-fbrand">' +
          '<a class="hh-flogo" href="/" aria-label="Hi &amp; Hello home"><img src="/brand/hi-hello-logo-light.png" alt="Hi &amp; Hello" width="158" height="50"></a>' +
          '<p class="hh-ftag">AI That Interacts. AI That Executes.<br>An interaction platform connecting conversations, context and authorized business actions.</p>' +
          '<div class="hh-fcontact">' +
            '<a href="mailto:' + CONTACT.email + '">' + CONTACT.email + '</a>' +
            '<a href="tel:' + CONTACT.tel + '">' + CONTACT.phone + '</a>' +
          '</div>' +
          '<div class="hh-fquick">' +
            '<a href="/contact-sales" aria-label="Contact sales" title="Contact sales">' + svg('send', 18) + '</a>' +
            '<a href="mailto:' + CONTACT.email + '" aria-label="Email us" title="Email us">' + svg('mail', 18) + '</a>' +
            '<a href="tel:' + CONTACT.tel + '" aria-label="Call us" title="Call us">' + svg('phone', 18) + '</a>' +
            '<span class="hh-fdiv" aria-hidden="true"></span>' +
            '<a href="' + SOCIAL.instagram.replace(/&/g, '&amp;') + '" target="_blank" rel="noopener noreferrer" aria-label="Hi &amp; Hello on Instagram" title="Instagram">' + svg('instagram', 18) + '</a>' +
            '<a href="' + SOCIAL.facebook + '" target="_blank" rel="noopener noreferrer" aria-label="Hi &amp; Hello on Facebook" title="Facebook">' + svg('facebook', 18) + '</a>' +
          '</div>' +
        '</div>' +
        '<nav class="hh-fcols" aria-label="Footer"></nav>' +
      '</div>' +
      '<hr>' +
      '<div class="hh-fbot"><span>© 2026 INTIME IT Services Pvt. Ltd. All rights reserved. Hi &amp; Hello is a product of INTIME IT Services Pvt. Ltd.</span>' +
        '<button type="button" class="hh-fup">Back to top ' + svg('up', 14) + '</button></div>';
    var nav = inner.querySelector('.hh-fcols');
    COLS.forEach(function (col) {
      var d = document.createElement('div'); d.className = 'hh-fcol';
      var h = document.createElement('h3'); h.textContent = col[0]; d.appendChild(h);
      var ul = document.createElement('ul');
      col[1].forEach(function (it) { var li = document.createElement('li'); li.appendChild(linkEl(it, abs)); ul.appendChild(li); });
      d.appendChild(ul); nav.appendChild(d);
    });
    inner.querySelector('.hh-fup').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: smooth() }); });
    f.appendChild(inner); return f;
  }

  /* ---------- animated wave (replaces the tile pattern under the footer) ---------- */
  function startWaveProc(box) {
    var cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
    var W = 0, H = 0, dpr = 1, raf = 0, running = false, t0 = performance.now();
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var LAYERS = [
      { c: .56, a: .27, wl: .31, sp: .50, ph: 0.0, tw: 1.15, n: 46 },
      { c: .56, a: .23, wl: .31, sp: .50, ph: 1.05, tw: -.95, n: 42 },
      { c: .56, a: .15, wl: .46, sp: .34, ph: 2.4, tw: .8, n: 26 }
    ];
    var SP = []; for (var i = 0; i < 70; i++) SP.push({ x: Math.random(), y: .2 + Math.random() * .75, r: .5 + Math.random() * 1.4, p: Math.random() * 6.28, s: .6 + Math.random() * 1.4 });
    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = box.clientWidth; H = box.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function yAt(L, x, u, time) {
      var k = 6.2832 / (W * L.wl), w = time * L.sp * 1.6;
      var env = .82 + .18 * Math.sin(x / W * 4 + time * .3 + L.ph);                    // slow swell along the ribbon
      var tw = L.tw * (.75 + .25 * Math.sin(x / W * 2.6 - time * .35 + L.ph));           // twist between the two edges
      var e1 = Math.sin(k * x + w + L.ph), e2 = Math.sin(k * x + w + L.ph + tw);
      return H * L.c + H * L.a * env * ((1 - u) * e1 + u * e2) + H * .02 * Math.sin(k * 2.3 * x + w * 1.4);
    }
    function frame(now) {
      var time = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      var g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, '#22d3ee'); g.addColorStop(.25, '#3b82f6'); g.addColorStop(.5, '#7c5cff'); g.addColorStop(.75, '#a855f7'); g.addColorStop(1, '#3b82f6');
      var step = Math.max(4, Math.round(W / 260));
      LAYERS.forEach(function (L) {
        ctx.strokeStyle = g; ctx.lineWidth = 1; ctx.shadowBlur = 0;
        // mesh: long strands
        ctx.globalAlpha = .2;
        for (var i = 0; i <= L.n; i++) {
          var u = i / L.n; ctx.beginPath();
          for (var x = -step; x <= W + step; x += step) { var y = yAt(L, x, u, time); if (x <= -step) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.stroke();
        }
        // mesh: cross-hatching between the two edges
        ctx.globalAlpha = .09;
        ctx.beginPath();
        for (var x2 = 0; x2 <= W; x2 += 6) { ctx.moveTo(x2, yAt(L, x2, 0, time)); ctx.lineTo(x2, yAt(L, x2, 1, time)); }
        ctx.stroke();
        // glowing edges
        [0, 1].forEach(function (u) {
          ctx.beginPath();
          for (var x = -step; x <= W + step; x += step) { var y = yAt(L, x, u, time); if (x <= -step) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.shadowBlur = 18; ctx.shadowColor = u ? '#8b5cf6' : '#38bdf8'; ctx.lineWidth = 2; ctx.globalAlpha = .75; ctx.stroke();
          ctx.shadowBlur = 0; ctx.lineWidth = 1; ctx.globalAlpha = .55; ctx.strokeStyle = '#bfe9ff'; ctx.stroke(); ctx.strokeStyle = g;
        });
      });
      // drifting sparks
      ctx.shadowBlur = 0; ctx.fillStyle = '#7cc4ff';
      SP.forEach(function (s) {
        ctx.globalAlpha = (.25 + .6 * (.5 + .5 * Math.sin(time * s.s + s.p))) * .8;
        var x = ((s.x + time * .004 * s.s) % 1) * W, y = H * s.y + Math.sin(time * .5 + s.p) * 4;
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.2832); ctx.fill();
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
    function play() { if (running || reduce) return; running = true; raf = requestAnimationFrame(loop); }
    function stop() { running = false; cancelAnimationFrame(raf); }
    size(); frame(performance.now());
    if (window.ResizeObserver) new ResizeObserver(function () { size(); if (!running) frame(performance.now()); }).observe(box);
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { es[0].isIntersecting ? play() : stop(); }, { threshold: 0 }).observe(box); else play();
  }

  /* the supplied wave picture, drawn on a canvas: endless mirrored scroll + ripple + glow pulse */
  function startWave(box) {
    var img = new Image(); img.decoding = 'async';
    img.onload = function () { startWaveImg(box, img); };
    img.onerror = function () { startWaveProc(box); };
    img.src = '/assets/hh-footer-wave.webp?v=12';
  }
  function startWaveImg(box, img) {
    box.classList.add('hh-wave-img');
    var cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
    var W = 0, H = 0, dpr = 1, sc = 1, P = 1, raf = 0, running = false, t0 = performance.now();
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var IW = img.naturalWidth, IH = img.naturalHeight, STRIP = 2;
    var SP = []; for (var i = 0; i < 46; i++) SP.push({ x: Math.random(), y: .1 + Math.random() * .8, r: .5 + Math.random() * 1.2, p: Math.random() * 6.28, s: .5 + Math.random() * 1.3 });
    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = box.clientWidth; H = box.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sc = Math.max(W / IW, H / IH); P = IW * sc;           // cover: picture width on screen
    }
    // x on screen -> x in the picture, mirrored every other tile so the loop is seamless
    function srcX(x, off) { var m = (x + off) % (2 * P); if (m < 0) m += 2 * P; return (m < P ? m : 2 * P - m) / sc; }
    function draw(time) {
      var off = time * 20 * Math.max(.6, W / 1440);          // slow drift (px/s)
      var ch = IH * sc, yC = H / 2;
      var kx = 6.2832 / (W * .5), kx2 = 6.2832 / (W * .8), kx3 = 6.2832 / (W * .33);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
      var sw = STRIP / sc;
      for (var x = 0; x < W; x += STRIP) {
        // travelling pulses (different speeds/lengths, so the shape keeps evolving instead of repeating)
        var lift = H * .085 * Math.sin(x * kx - time * 1.05) + H * .04 * Math.sin(x * kx3 + time * .7);
        var stretch = 1 + .34 * Math.sin(x * kx2 - time * .62 + 1.3) + .10 * Math.sin(x * kx3 - time * 1.3);
        var warp = 26 * Math.sin(x * .006 + time * .8);                   // sideways flow
        var sx = Math.min(Math.max(srcX(x + warp, off), 0), IW - sw);
        var dh = ch * stretch;
        ctx.drawImage(img, sx, 0, sw + .6, IH, x, yC - dh / 2 + lift, STRIP + .6, dh);
      }
      ctx.globalCompositeOperation = 'lighter';
      // sparks
      ctx.fillStyle = '#7cc4ff';
      SP.forEach(function (s) {
        ctx.globalAlpha = (.2 + .6 * (.5 + .5 * Math.sin(time * s.s + s.p))) * .7;
        var x = ((s.x + time * .003 * s.s) % 1) * W, y = H * s.y + Math.sin(time * .5 + s.p) * 4;
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.2832); ctx.fill();
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    function loop(now) { draw((now - t0) / 1000); raf = requestAnimationFrame(loop); }
    function play() { if (running || reduce) return; running = true; raf = requestAnimationFrame(loop); }
    function stop() { running = false; cancelAnimationFrame(raf); }
    size(); draw(0);
    if (window.ResizeObserver) new ResizeObserver(function () { size(); if (!running) draw((performance.now() - t0) / 1000); }).observe(box);
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { es[0].isIntersecting ? play() : stop(); }, { threshold: 0 }).observe(box); else play();
  }
  function mountWave() {
    var old = document.querySelector('footer[data-track-section="footer"]'); if (!old) return;
    var tiles = old.parentElement && old.parentElement.nextElementSibling;
    if (tiles && /bg-black/.test(tiles.className) && !tiles.classList.contains('hh-wave')) tiles.classList.add('hh-hide-tiles');
    // The animated wave band that used to be added under the footer has been removed (startWave and friends are now unused).
  }
  function owned(el) { return !!el && Object.keys(el).some(function (k) { return k.indexOf('__react') === 0; }); }
  function mount() {
    var old = document.querySelector('footer[data-track-section="footer"]');
    if (!old || document.querySelector('footer[data-hh-footer]')) return;
    old.insertAdjacentElement('afterend', build());
  }
  function mountAll() { mount(); mountWave(); }
  var tries = 0, pend = false;
  function keep() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; var old = document.querySelector('footer[data-track-section="footer"]'); if (old && owned(old)) mountAll(); }); }
  function poll() {
    var old = document.querySelector('footer[data-track-section="footer"]');
    if (old && (owned(old) || tries > 80)) { mountAll(); new MutationObserver(keep).observe(document.body, { childList: true, subtree: true }); return; }
    if (++tries < 300) setTimeout(poll, 100);
  }
  function standalone() { var host = document.getElementById('hh-site-footer'); if (host) host.replaceWith(build(true)); return !!host; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { standalone() || poll(); }); else standalone() || poll();
})();
