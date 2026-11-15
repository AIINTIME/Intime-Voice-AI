/* Contact sales page: draws the form from "Mockup Data/landing/contact-sales.json" (served at /mockup-data/contact-sales),
   validates it, and posts it to /api/contact-sales. */
(function () {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  var D, form, busy = false;

  // the waveform mark in the side panel
  (function mark() {
    var hs = [6, 10, 18, 30, 44, 56, 46, 34, 22, 36, 52, 40, 26, 16, 10, 6], s = '';
    hs.forEach(function (h, i) { var o = Math.min(1, .3 + Math.min(i, hs.length - 1 - i) * .12); s += '<rect x="' + (6 + i * 12) + '" y="' + (40 - h / 2) + '" width="5" height="' + h + '" rx="2.5" fill="#4189f5" opacity="' + o.toFixed(2) + '"/>'; });
    document.querySelector('.hcs-mark').innerHTML = s;
  })();

  function field(id, f, type, half) {
    return '<div class="hcs-f' + (half ? ' hcs-half' : '') + '"><label for="f-' + id + '">' + esc(f.label) + ' <i aria-hidden="true">*</i></label>' +
      '<input id="f-' + id + '" name="' + id + '" type="' + type + '" placeholder="' + esc(f.placeholder) + '" autocomplete="' + ({ firstName: 'given-name', lastName: 'family-name', email: 'email', jobTitle: 'organization-title', company: 'organization', website: 'url' }[id] || 'off') + '" required aria-required="true" aria-describedby="e-' + id + '"/>' +
      '<p class="hcs-err" id="e-' + id + '" role="alert"></p></div>';
  }
  function select(id, f) {
    return '<div class="hcs-f hcs-half"><label for="f-' + id + '">' + esc(f.label) + ' <i aria-hidden="true">*</i></label>' +
      '<div class="hcs-sel"><select id="f-' + id + '" name="' + id + '" required aria-required="true" aria-describedby="e-' + id + '"><option value="" disabled selected>' + esc(f.placeholder) + '</option>' +
      f.options.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select></div>' +
      '<p class="hcs-err" id="e-' + id + '" role="alert"></p></div>';
  }

  function render() {
    var F = D.fields;
    $('title').textContent = D.title; $('sub').textContent = D.sub;
    $('panel-h').textContent = D.panel.heading;
    $('panel-steps').innerHTML = D.panel.steps.map(function (s) { return '<li><b>' + esc(s.title) + '</b><span>' + esc(s.text) + '</span></li>'; }).join('');
    $('form-area').innerHTML =
      '<form class="hcs-form" id="form" novalidate>' +
      '<div class="hcs-card">' +
      '<div class="hcs-row">' + field('firstName', F.firstName, 'text', true) + field('lastName', F.lastName, 'text', true) + '</div>' +
      '<div class="hcs-row">' + field('email', F.email, 'email', true) + field('jobTitle', F.jobTitle, 'text', true) + '</div>' +
      '<div class="hcs-row">' + field('company', F.company, 'text', true) + field('website', F.website, 'text', true) + '</div>' +
      '<div class="hcs-row">' + select('interest', F.interest) + select('volume', F.volume) + '</div>' +
      '<div class="hcs-f"><label for="f-useCase">' + esc(F.useCase.label) + ' <i aria-hidden="true">*</i></label>' +
      '<textarea id="f-useCase" name="useCase" rows="3" maxlength="3000" placeholder="' + esc(F.useCase.placeholder) + '" required aria-required="true" aria-describedby="e-useCase"></textarea>' +
      '<p class="hcs-err" id="e-useCase" role="alert"></p></div>' +
      '<div class="hcs-hp" aria-hidden="true"><label>Leave this empty<input type="text" name="hp" tabindex="-1" autocomplete="off"/></label></div>' +
      '</div>' +
      '<p class="hcs-fail" id="fail" role="alert" hidden></p>' +
      '<div class="hcs-foot"><button class="hhp-btn hhp-primary hcs-submit" type="submit" id="submit">' + esc(D.submit) + '</button>' +
      '<p class="hcs-consent">' + esc(D.consent) + '</p></div>' +
      '</form>';
    form = $('form');
    form.addEventListener('submit', onSubmit);
    form.addEventListener('input', function (e) { if (e.target.name) clear(e.target); });
    form.addEventListener('change', function (e) { if (e.target.name) clear(e.target); });
  }

  function clear(el) { el.removeAttribute('aria-invalid'); var m = $('e-' + el.name); if (m) m.textContent = ''; }
  function bad(el, msg) { el.setAttribute('aria-invalid', 'true'); var m = $('e-' + el.name); if (m) m.textContent = msg; }

  function validate() {
    var first = null, data = {};
    ['firstName', 'lastName', 'email', 'jobTitle', 'company', 'website', 'interest', 'volume', 'useCase'].forEach(function (k) {
      var el = form.elements[k], v = (el.value || '').trim(); data[k] = v; clear(el);
      var msg = !v ? D.required : (k === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) ? D.invalidEmail : '';
      if (msg) { bad(el, msg); if (!first) first = el; }
    });
    data.hp = form.elements.hp.value;
    return { ok: !first, first: first, data: data };
  }

  function onSubmit(e) {
    e.preventDefault(); if (busy) return;
    var r = validate(); $('fail').hidden = true;
    if (!r.ok) { r.first.focus(); return; }
    busy = true; var btn = $('submit'); btn.disabled = true; btn.textContent = D.sending;
    fetch('/api/contact-sales', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r.data) })
      .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
      .then(done)
      .catch(function () { busy = false; btn.disabled = false; btn.textContent = D.submit; var f = $('fail'); f.textContent = D.error; f.hidden = false; });
  }

  function done() {
    var S = D.success;
    $('form-area').innerHTML = '<div class="hcs-card hcs-done" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="#4189f5" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12.5 3 3 5-6"/></svg>' +
      '<h2>' + esc(S.title) + '</h2><p>' + esc(S.text) + '</p><a class="hhp-btn hhp-primary" href="' + esc(S.ctaHref) + '">' + esc(S.cta) + '</a></div>';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  fetch('/mockup-data/contact-sales', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { D = d; render(); })
    .catch(function () { $('form-area').innerHTML = '<p class="hcs-sub">The form is unavailable right now. Please try again shortly.</p>'; });

  function auth() { var on = false; try { on = window.hhAuth ? window.hhAuth().authed : !!localStorage.getItem('intime-auth-session'); } catch (e) {} document.documentElement.classList.toggle('hh-authed', on); }
  auth(); window.addEventListener('storage', auth); window.addEventListener('pageshow', auth);
})();
