/* Hero "Get a Call from Tara" box.
 *
 * The box is part of the compiled landing bundle (it was built for another product's demo agent
 * and an OTP flow our backend doesn't have). This script runs BEFORE that bundle's own submit
 * handler (capture phase on document) and replaces its behaviour:
 *   - a number in a supported country -> POST /api/public/demo-call; the demo agent (LIVE-Hi&HelloSales) calls the visitor.
 *   - a country outside the list -> popup and nothing is sent.
 * "Supported" = the countries the server reports on /api/public/demo-countries (loaded by hi-hello-hero.js into
 * window.__hhDemoCountries); the server re-checks every number, so this script only decides how to build it.
 */
(function () {
  'use strict';

  var API = '/api/public/demo-call';
  var NOT_ALLOWED = 'We can\u2019t call numbers in that country yet. Please pick a country from the list.';
  var busy = false;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- popup / toast ---------- */
  function closeModal() { var m = document.getElementById('hh-io-modal'); if (m) { m.remove(); document.removeEventListener('keydown', onKey, true); } }
  function onKey(e) { if (e.key === 'Escape') closeModal(); }

  function showModal(title, text) {
    closeModal();
    var m = document.createElement('div');
    m.id = 'hh-io-modal';
    m.className = 'hh-io-backdrop';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'hh-io-title');
    m.innerHTML = '<div class="hh-io-card">' +
      '<h2 id="hh-io-title">' + esc(title) + '</h2><p>' + esc(text) + '</p>' +
      '<button type="button" class="hh-io-btn">Got it</button></div>';
    m.addEventListener('click', function (e) { if (e.target === m || e.target.classList.contains('hh-io-btn')) closeModal(); });
    document.body.appendChild(m);
    document.addEventListener('keydown', onKey, true);
    m.querySelector('.hh-io-btn').focus();
  }

  /* ---------- reading the form ---------- */
  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  // The country picker comes from react-phone-number-input. Prefer its select value (ISO code), then
  // the flag's alt text; otherwise fall back to the dial code typed in the number itself.
  function selectedCountry(form) {
    var sel = form.querySelector('select.PhoneInputCountrySelect, .PhoneInputCountry select');
    if (sel && sel.value) return sel.value.toUpperCase();
    var img = form.querySelector('.PhoneInputCountryIconImg');
    if (img) {
      var label = (img.getAttribute('alt') || img.getAttribute('title') || '').toLowerCase();
      if (label.indexOf('india') !== -1) return 'IN';
      if (label) return 'OTHER';
    }
    return '';
  }

  // The calling code shown next to the number ("+1"); the hero box and the call dialog both have one. India if none is found.
  function dialCode(form) {
    var el = form.querySelector('.hx-phone-code, .hx-call-cc');
    var d = digits(el ? el.textContent : '');
    return d || '91';
  }
  // True unless the list of supported countries has loaded and this country is not in it.
  function countrySupported(iso) {
    var list = window.__hhDemoCountries;
    return !iso || iso === 'OTHER' ? !iso : !list || list.indexOf(iso) !== -1;
  }

  function analyse(form) {
    var input = form.querySelector('input.PhoneInputInput, input[type="tel"]');
    var raw = input ? input.value.trim() : '';
    var d = digits(raw);
    var country = selectedCountry(form);
    var hasPlus = raw.charAt(0) === '+';

    if (hasPlus) {
      // International format typed or pasted: the dial code is authoritative; the server checks it against the supported countries.
      return d.length >= 7 ? { ok: true, number: '+' + d, raw: raw } : { ok: false, raw: raw, reason: 'invalid' };
    }
    if (country && !countrySupported(country)) return { ok: false, raw: raw, reason: 'country' };
    if (!d) return { ok: false, raw: raw, reason: 'empty' };
    var dial = dialCode(form);
    d = d.replace(/^0+/, '');
    if (dial === '91') {
      // National Indian format. Drop a leading trunk 0 or a pasted 91.
      if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
      if (!/^[6-9]\d{9}$/.test(d)) return { ok: false, raw: raw, reason: 'invalid' };
      return { ok: true, number: '+91' + d, raw: raw };
    }
    if (d.indexOf(dial) === 0 && d.length > dial.length + 5) d = d.slice(dial.length); // a pasted number that already carries the code
    if (d.length < 6 || d.length > 12) return { ok: false, raw: raw, reason: 'invalid' };
    return { ok: true, number: '+' + dial + d, raw: raw };
  }

  /* ---------- submit ---------- */
  function setBusy(form, on) {
    busy = on;
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = on;
  }

  function onSubmit(e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM' || !form.querySelector('.PhoneInputInput')) return;

    // Take over from the bundle's own (OTP / third-party) handler.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (busy) return;

    var r = analyse(form);
    if (!r.ok) {
      if (r.reason === 'country') showModal('Country not supported yet', NOT_ALLOWED);
      else if (r.reason === 'empty') showModal('Enter your number', 'Please enter your phone number to receive the demo call.');
      else showModal('Invalid number', 'Please enter a valid mobile number for the selected country.');
      return;
    }

    setBusy(form, true);
    fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mobileNumber: r.number }) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
      })
      .then(function (out) {
        if (out.ok) showModal('Calling you now', (out.body && out.body.message) || 'Please pick up your phone.');
        else if (out.status === 400) showModal('Country not supported yet', NOT_ALLOWED);
        else showModal('Could not place the call', (out.body && out.body.detail) || 'Please try again in a moment.');
      })
      .catch(function () { showModal('Could not place the call', 'Please check your connection and try again.'); })
      .then(function () { setBusy(form, false); });
  }

  document.addEventListener('submit', onSubmit, true);
})();
