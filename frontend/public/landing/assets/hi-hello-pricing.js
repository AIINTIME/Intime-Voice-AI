/* Pricing page: draws the heading and the four plan cards from "Mockup Data/landing/pricing.json" (served at /mockup-data/pricing). */
(function () {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lines(s) { return esc(s).split('\n').join('<br>'); }   // "\n" in the data is a line break
  function $(id) { return document.getElementById(id); }

  function card(p) {
    var feat = !!p.featured;
    return '<article class="hhpp-card hhpp-' + (feat ? 'feat' : esc(p.id)) + '">' +
      (feat ? '<span class="hhpp-dust" aria-hidden="true"></span>' + (p.badge ? '<span class="hhpp-badge">' + esc(p.badge) + '</span>' : '') : '') +
      '<h2 class="hhpp-name">' + esc(p.name) + '</h2>' +
      '<p class="hhpp-desc">' + lines(p.blurb) + '</p>' +
      '<ul class="hhpp-list">' + p.features.map(function (f) { return '<li>' + lines(f) + '</li>'; }).join('') + '</ul>' +
      '<a class="hhpp-cta" href="' + esc((window.hhApp || function (x) { return x; })(p.ctaHref)) + '">' + esc(p.cta) + '</a></article>';
  }

  function render(D) {
    $('hero-title').textContent = D.hero.title;
    $('hero-sub').textContent = D.hero.sub;
    $('plans').innerHTML = D.plans.map(card).join('');
  }

  fetch('/mockup-data/pricing', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () { $('plans').innerHTML = '<p class="hhpp-msg">Pricing is unavailable right now. Please try again shortly.</p>'; });

  // signed-in visitors see "Get Started" instead of Sign up / Log in (same saved login the app uses)
  function auth() { var on = false; try { on = window.hhAuth ? window.hhAuth().authed : !!localStorage.getItem('intime-auth-session'); } catch (e) {} document.documentElement.classList.toggle('hh-authed', on); }
  auth(); window.addEventListener('storage', auth); window.addEventListener('pageshow', auth);
})();
