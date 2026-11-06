/* Pricing page: draws the hero and plan cards from "Mockup Data/landing/pricing.json" (served at /mockup-data/pricing). */
(function () {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function li(a) { return a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); }
  function $(id) { return document.getElementById(id); }

  function render(D) {
    var H = D.hero, p = D.plan, e = D.enterprise, groups = '';
    $('hero-pill').textContent = H.pill; $('hero-title').textContent = H.title; $('hero-accent').textContent = H.titleAccent; $('hero-sub').textContent = H.sub;

    p.groups.forEach(function (g) { groups += '<div class="hhp-grp"><h3>' + esc(g.title) + '</h3><ul>' + li(g.items) + '</ul></div>'; });
    $('plans').innerHTML =
      '<div class="hhp-card hhp-feat"><span class="hhp-badge">' + esc(p.badge) + '</span>' +
      '<p class="hhp-label">' + esc(p.label) + '</p>' +
      '<div class="hhp-price"><b>' + esc(p.price) + '</b><span>' + esc(p.unit) + '</span></div>' +
      '<p class="hhp-note">' + esc(p.priceNote) + '</p>' +
      '<p class="hhp-blurb">' + esc(p.blurb) + '</p><span class="hhp-tag">' + esc(p.tag) + '</span>' +
      groups +
      '<p class="hhp-topup">' + esc(p.topup) + '</p>' +
      '<a class="hhp-btn hhp-primary hhp-cta" href="' + esc(p.ctaHref) + '">' + esc(p.cta) + '</a></div>' +
      '<div class="hhp-card hhp-ent"><p class="hhp-label">' + esc(e.label) + '</p><h3 class="hhp-ent-t">' + esc(e.title) + '</h3>' +
      '<p class="hhp-ent-p">' + esc(e.text) + '</p>' +
      '<a class="hhp-btn" href="/contact-sales">' + esc(e.cta) + '</a></div>';
  }

  fetch('/mockup-data/pricing', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () { $('plans').innerHTML = '<p class="hhp-sub">Pricing is unavailable right now. Please try again shortly.</p>'; });


  // signed-in visitors see "Get Started" instead of Sign up / Log in (same saved login the app uses)
  function auth() { var on = false; try { on = !!localStorage.getItem('intime-auth-session'); } catch (e) {} document.documentElement.classList.toggle('hh-authed', on); }
  auth(); window.addEventListener('storage', auth); window.addEventListener('pageshow', auth);
})();
