/* Live-agent gate. Frontend only: no request is made. After a valid submit only a "done" status is kept in localStorage
 * (hh_demo_gate_v1), so the same browser is not asked again; the details themselves are never stored.
 *
 * Every button that starts a live agent on the home page first opens the "Try a Live AI Employee" form:
 *   - the carousel "Try Live" buttons (button[data-hha-demo], hi-hello-agents-platform.js)
 *   - the hero "Talk with Tara" button (hi-hello-ola.js)
 *   - .hhv-play (hi-hello-voice-call.js)
 * The agent starts only after the visitor submits a valid form. The listener sits on window in the capture phase, so it runs before
 * the page's own handlers (some of them stop propagation) and the agent cannot be started around it. After a valid submit the same
 * click is replayed once and the page's own handler starts the agent exactly as before. "Close" and Escape start nothing.
 *
 * The details are kept in memory only while the form is open. They are announced once, as a "hh:demo-lead" event on window, for a
 * future CRM or analytics hook:  window.addEventListener('hh:demo-lead', function (e) { e.detail ... });
 * Nothing listens to it today, so today the details go nowhere.
 *   detail = { name, phone (E.164), countryIso, email ('' if left empty), consent: true, consentAt (ISO time), agent, source }
 *
 * The country list is the one in hi-hello-hero.js (ISO|name|dial code); flags are /assets/flags/{ISO}.svg.
 */
(function () {
  'use strict';
  if (window.__hhDemoGate) return;
  window.__hhDemoGate = true;

  var TRIGGERS = 'button[data-hha-demo], section[data-track-section="hero"] .hx-btn-primary[data-hx-call="talk"], .hhv-play';
  var COUNTRIES = 'AF|Afghanistan|93;AX|Åland Islands|358;AL|Albania|355;DZ|Algeria|213;AS|American Samoa|1;AD|Andorra|376;AO|Angola|244;AI|Anguilla|1;AG|Antigua and Barbuda|1;AR|Argentina|54;AM|Armenia|374;AW|Aruba|297;AC|Ascension Island|247;AU|Australia|61;AT|Austria|43;AZ|Azerbaijan|994;BS|Bahamas|1;BH|Bahrain|973;BD|Bangladesh|880;BB|Barbados|1;BY|Belarus|375;BE|Belgium|32;BZ|Belize|501;BJ|Benin|229;BM|Bermuda|1;BT|Bhutan|975;BO|Bolivia|591;BQ|Bonaire, Sint Eustatius and Saba|599;BA|Bosnia and Herzegovina|387;BW|Botswana|267;BR|Brazil|55;IO|British Indian Ocean Territory|246;BN|Brunei Darussalam|673;BG|Bulgaria|359;BF|Burkina Faso|226;BI|Burundi|257;KH|Cambodia|855;CM|Cameroon|237;CA|Canada|1;CV|Cape Verde|238;KY|Cayman Islands|1;CF|Central African Republic|236;TD|Chad|235;CL|Chile|56;CN|China|86;CX|Christmas Island|61;CC|Cocos (Keeling) Islands|61;CO|Colombia|57;KM|Comoros|269;CG|Congo|242;CD|Congo, Democratic Republic of the|243;CK|Cook Islands|682;CR|Costa Rica|506;CI|Cote d\'Ivoire|225;HR|Croatia|385;CU|Cuba|53;CW|Curaçao|599;CY|Cyprus|357;CZ|Czech Republic|420;DK|Denmark|45;DJ|Djibouti|253;DM|Dominica|1;DO|Dominican Republic|1;EC|Ecuador|593;EG|Egypt|20;SV|El Salvador|503;GQ|Equatorial Guinea|240;ER|Eritrea|291;EE|Estonia|372;ET|Ethiopia|251;FK|Falkland Islands|500;FO|Faroe Islands|298;FM|Federated States of Micronesia|691;FJ|Fiji|679;FI|Finland|358;FR|France|33;GF|French Guiana|594;PF|French Polynesia|689;GA|Gabon|241;GM|Gambia|220;GE|Georgia|995;DE|Germany|49;GH|Ghana|233;GI|Gibraltar|350;GR|Greece|30;GL|Greenland|299;GD|Grenada|1;GP|Guadeloupe|590;GU|Guam|1;GT|Guatemala|502;GG|Guernsey|44;GN|Guinea|224;GW|Guinea-Bissau|245;GY|Guyana|592;HT|Haiti|509;VA|Holy See (Vatican City State)|39;HN|Honduras|504;HK|Hong Kong|852;HU|Hungary|36;IS|Iceland|354;IN|India|91;ID|Indonesia|62;IR|Iran|98;IQ|Iraq|964;IE|Ireland|353;IM|Isle of Man|44;IL|Israel|972;IT|Italy|39;JM|Jamaica|1;JP|Japan|81;JE|Jersey|44;JO|Jordan|962;KZ|Kazakhstan|7;KE|Kenya|254;KI|Kiribati|686;XK|Kosovo|383;KW|Kuwait|965;KG|Kyrgyzstan|996;LA|Laos|856;LV|Latvia|371;LB|Lebanon|961;LS|Lesotho|266;LR|Liberia|231;LY|Libya|218;LI|Liechtenstein|423;LT|Lithuania|370;LU|Luxembourg|352;MO|Macao|853;MG|Madagascar|261;MW|Malawi|265;MY|Malaysia|60;MV|Maldives|960;ML|Mali|223;MT|Malta|356;MH|Marshall Islands|692;MQ|Martinique|596;MR|Mauritania|222;MU|Mauritius|230;YT|Mayotte|262;MX|Mexico|52;MD|Moldova|373;MC|Monaco|377;MN|Mongolia|976;ME|Montenegro|382;MS|Montserrat|1;MA|Morocco|212;MZ|Mozambique|258;MM|Myanmar|95;NA|Namibia|264;NR|Nauru|674;NP|Nepal|977;NL|Netherlands|31;NC|New Caledonia|687;NZ|New Zealand|64;NI|Nicaragua|505;NE|Niger|227;NG|Nigeria|234;NU|Niue|683;NF|Norfolk Island|672;KP|North Korea|850;MK|North Macedonia|389;MP|Northern Mariana Islands|1;NO|Norway|47;OM|Oman|968;PK|Pakistan|92;PW|Palau|680;PS|Palestine|970;PA|Panama|507;PG|Papua New Guinea|675;PY|Paraguay|595;PE|Peru|51;PH|Philippines|63;PL|Poland|48;PT|Portugal|351;PR|Puerto Rico|1;QA|Qatar|974;RE|Reunion|262;RO|Romania|40;RU|Russia|7;RW|Rwanda|250;BL|Saint Barthélemy|590;SH|Saint Helena|290;KN|Saint Kitts and Nevis|1;LC|Saint Lucia|1;MF|Saint Martin (French Part)|590;PM|Saint Pierre and Miquelon|508;VC|Saint Vincent and the Grenadines|1;WS|Samoa|685;SM|San Marino|378;ST|Sao Tome and Principe|239;SA|Saudi Arabia|966;SN|Senegal|221;RS|Serbia|381;SC|Seychelles|248;SL|Sierra Leone|232;SG|Singapore|65;SX|Sint Maarten|1;SK|Slovakia|421;SI|Slovenia|386;SB|Solomon Islands|677;SO|Somalia|252;ZA|South Africa|27;KR|South Korea|82;SS|South Sudan|211;ES|Spain|34;LK|Sri Lanka|94;SD|Sudan|249;SR|Suriname|597;SJ|Svalbard and Jan Mayen|47;SZ|Swaziland|268;SE|Sweden|46;CH|Switzerland|41;SY|Syria|963;TW|Taiwan|886;TJ|Tajikistan|992;TZ|Tanzania|255;TH|Thailand|66;TL|Timor-Leste|670;TG|Togo|228;TK|Tokelau|690;TO|Tonga|676;TT|Trinidad and Tobago|1;TA|Tristan da Cunha|290;TN|Tunisia|216;TR|Turkey|90;TM|Turkmenistan|993;TC|Turks and Caicos Islands|1;TV|Tuvalu|688;UG|Uganda|256;UA|Ukraine|380;AE|United Arab Emirates|971;GB|United Kingdom|44;US|United States|1;UY|Uruguay|598;UZ|Uzbekistan|998;VU|Vanuatu|678;VE|Venezuela|58;VN|Vietnam|84;VG|Virgin Islands, British|1;VI|Virgin Islands, U.S.|1;WF|Wallis and Futuna|681;EH|Western Sahara|212;YE|Yemen|967;ZM|Zambia|260;ZW|Zimbabwe|263';
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var all = null, passing = null, st = null;

  /* One status for the whole site: a visitor who has submitted the form once is not asked again, on any agent or either form, on
     later visits too. Only the status is kept in this browser's localStorage (key below). The name, phone and email are never stored. */
  var DONE_KEY = 'hh_demo_gate_v1', doneInMemory = false;
  function isDone() {
    if (doneInMemory) return true;
    try {
      var raw = window.localStorage.getItem(DONE_KEY), rec = raw && JSON.parse(raw);
      return !!(rec && rec.done === true);
    } catch (e) { return false; } // storage blocked or the value is damaged: ask again
  }
  function markDone() {
    doneInMemory = true; // still honoured for this page view when storage is blocked (private mode)
    try { window.localStorage.setItem(DONE_KEY, JSON.stringify({ done: true, consent: true, at: new Date().toISOString() })); } catch (e) { /* blocked or full */ }
  }

  var ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  var ICON_CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>';
  var ICON_ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';

  function countries() {
    if (!all) all = COUNTRIES.split(';').map(function (r) { var p = r.split('|'); return { iso: p[0], name: p[1], dial: p[2] }; });
    return all;
  }
  function byIso(iso) { return countries().filter(function (c) { return c.iso === iso; })[0]; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function flag(iso) { return '/assets/flags/' + iso + '.svg'; }
  function visible(el) { return el.offsetParent !== null && !el.disabled; }

  // The name of the agent behind a button, for the event only.
  function agentName(btn) {
    var card = btn.closest('.hha-card'), h = card && card.querySelector('h3');
    if (h) return h.textContent.trim();
    if (btn.matches('[data-hx-call="talk"]')) return 'Tara';
    return btn.getAttribute('data-name') || '';
  }

  // The heading follows the button: the hero "Talk with Tara" button gets its own, every other trigger keeps "Try a Live AI Employee".
  function heading(btn) {
    return btn && btn.matches('[data-hx-call="talk"]') ? 'Talk with <span>Tara</span>' : 'Try a Live <span>AI Employee</span>';
  }

  function markup(trigger) {
    var india = byIso('IN');
    return '<div class="hhdl-card" role="dialog" aria-modal="true" aria-labelledby="hhdl-title" aria-describedby="hhdl-sub">' +
      '<button type="button" class="hhdl-x" aria-label="Close">' + ICON_X + '</button>' +
      '<div class="hhdl-logo"><img src="/brand/hi-hello-logo-nav.png" width="959" height="259" alt="Hi &amp; Hello Interaction OS"><span class="hhdl-reg" aria-hidden="true">&reg;</span></div>' +
      '<h2 id="hhdl-title">' + heading(trigger) + '</h2>' +
      '<p class="hhdl-sub" id="hhdl-sub">Enter your details to start a live conversation.</p>' +
      '<form novalidate>' +
        '<div class="hhdl-field"><label for="hhdl-name">Name <b aria-hidden="true">*</b></label>' +
          '<input id="hhdl-name" name="name" type="text" autocomplete="name" maxlength="100" placeholder="Enter your full name" aria-required="true" aria-describedby="hhdl-name-err">' +
          '<p class="hhdl-err" id="hhdl-name-err" hidden></p></div>' +
        '<div class="hhdl-field"><label for="hhdl-phone">Phone Number <b aria-hidden="true">*</b></label>' +
          '<div class="hhdl-phone">' +
            '<button type="button" class="hhdl-cc" aria-haspopup="listbox" aria-expanded="false" aria-controls="hhdl-pop" aria-label="Country calling code: ' + esc(india.name) + ' +' + india.dial + '">' +
              '<img src="' + flag('IN') + '" alt="" width="25" height="18"><span>+' + india.dial + '</span>' + ICON_CHEVRON + '</button>' +
            '<input id="hhdl-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="Enter your phone number" aria-required="true" aria-describedby="hhdl-phone-err">' +
            '<div class="hhdl-pop" id="hhdl-pop" role="dialog" aria-label="Choose a country" hidden>' +
              '<input class="hhdl-search" type="text" role="combobox" aria-expanded="true" aria-controls="hhdl-list" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search countries..." aria-label="Search countries">' +
              '<ul class="hhdl-list" id="hhdl-list" role="listbox" aria-label="Countries"></ul></div>' +
          '</div><p class="hhdl-err" id="hhdl-phone-err" hidden></p></div>' +
        '<div class="hhdl-field"><label for="hhdl-email">Email <small>(Optional)</small></label>' +
          '<input id="hhdl-email" name="email" type="email" autocomplete="email" maxlength="160" placeholder="Enter your email address" aria-describedby="hhdl-email-err">' +
          '<p class="hhdl-err" id="hhdl-email-err" hidden></p></div>' +
        '<p class="hhdl-note">By submitting, you agree that Hi &amp; Hello may use your details to arrange this demo and contact you about the experience.</p>' +
        '<div class="hhdl-consent"><input id="hhdl-consent" name="consent" type="checkbox" aria-describedby="hhdl-consent-err">' +
          '<label for="hhdl-consent">I agree to the <a href="/terms" target="_blank" rel="noopener">Terms &amp; Conditions</a> and consent to being contacted as described in the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</label>' +
          '<p class="hhdl-err" id="hhdl-consent-err" hidden></p></div>' +
        '<button type="submit" class="hhdl-go"><span>Continue to Live Demo</span>' + ICON_ARROW + '</button>' +
      '</form></div>';
  }

  /* ---------- country picker ---------- */
  function paintOptions(s, query) {
    var q = (query || '').trim().toLowerCase().replace(/^\+/, '');
    s.items = countries().filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1 || c.dial.indexOf(q) === 0 || c.iso.toLowerCase() === q; });
    s.list.innerHTML = s.items.map(function (c, i) {
      return '<li class="hhdl-opt" role="option" id="hhdl-o-' + c.iso + '" data-i="' + i + '" aria-selected="' + (c.iso === s.iso) + '">' +
        '<img src="' + flag(c.iso) + '" alt="" width="24" height="16" loading="lazy" decoding="async"><span class="hhdl-oname">' + esc(c.name) + '</span><span class="hhdl-odial">+' + c.dial + '</span></li>';
    }).join('') || '<li class="hhdl-none" role="presentation">No country found</li>';
    var at = -1; s.items.forEach(function (c, i) { if (c.iso === s.iso) at = i; });
    setActive(s, at < 0 ? 0 : at, !query);
  }
  function setActive(s, i, scroll) {
    var rows = s.list.querySelectorAll('.hhdl-opt');
    Array.prototype.forEach.call(rows, function (r) { r.classList.remove('is-active'); });
    if (!rows.length) { s.search.removeAttribute('aria-activedescendant'); return; }
    s.active = Math.max(0, Math.min(rows.length - 1, i));
    var el = rows[s.active]; el.classList.add('is-active');
    s.search.setAttribute('aria-activedescendant', el.id);
    if (scroll !== false) s.list.scrollTop = Math.max(0, el.offsetTop - (s.list.clientHeight - el.offsetHeight) / 2);
    else if (el.offsetTop < s.list.scrollTop) s.list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > s.list.scrollTop + s.list.clientHeight) s.list.scrollTop = el.offsetTop + el.offsetHeight - s.list.clientHeight;
  }
  function openPop(s) {
    s.search.value = ''; paintOptions(s, '');
    s.pop.hidden = false; s.cc.setAttribute('aria-expanded', 'true'); s.popOpen = true;
    s.search.focus({ preventScroll: true });
  }
  function closePop(s, refocus) {
    if (!s.popOpen) return;
    s.pop.hidden = true; s.cc.setAttribute('aria-expanded', 'false'); s.popOpen = false;
    if (refocus) s.cc.focus({ preventScroll: true });
  }
  function choose(s, iso) {
    var c = byIso(iso); if (!c) return;
    s.iso = iso;
    s.cc.querySelector('img').src = flag(iso);
    s.cc.querySelector('span').textContent = '+' + c.dial;
    s.cc.setAttribute('aria-label', 'Country calling code: ' + c.name + ' +' + c.dial);
    clearError(s, 'phone');
    closePop(s, false); s.phone.focus({ preventScroll: true });
  }

  /* ---------- validation ---------- */
  function showError(s, key, text) {
    var err = s.root.querySelector('#hhdl-' + key + '-err'); if (!err) return;
    err.textContent = text; err.hidden = false;
    var field = key === 'phone' ? s.phone : s.root.querySelector('#hhdl-' + key);
    if (field) field.setAttribute('aria-invalid', 'true');
    if (key === 'phone') s.root.querySelector('.hhdl-phone').classList.add('is-bad');
  }
  function clearError(s, key) {
    var err = s.root.querySelector('#hhdl-' + key + '-err'); if (!err || err.hidden) return;
    err.hidden = true; err.textContent = '';
    var field = key === 'phone' ? s.phone : s.root.querySelector('#hhdl-' + key);
    if (field) field.removeAttribute('aria-invalid');
    if (key === 'phone') s.root.querySelector('.hhdl-phone').classList.remove('is-bad');
  }
  function validate(s) {
    var bad = {}, name = s.root.querySelector('#hhdl-name').value.trim(), email = s.root.querySelector('#hhdl-email').value.trim();
    var raw = s.phone.value.replace(/[\s().-]/g, ''), national = raw.replace(/^0+/, '');
    if (name.length < 2 || !/\p{L}/u.test(name)) bad.name = 'Please enter your full name.';
    if (!raw) bad.phone = 'Please enter your phone number.';
    else if (!/^\d+$/.test(raw)) bad.phone = 'Use digits only. The country code is already selected.';
    else if (s.iso === 'IN' ? !/^[6-9]\d{9}$/.test(national) : (national.length < 6 || national.length > 14)) bad.phone = s.iso === 'IN' ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid phone number.';
    if (email && !EMAIL.test(email)) bad.email = 'Enter a valid email address.';
    if (!s.root.querySelector('#hhdl-consent').checked) bad.consent = 'Please agree to continue.';
    var dial = byIso(s.iso).dial;
    return { bad: bad, ok: !Object.keys(bad).length, values: { name: name, phone: '+' + dial + national, countryIso: s.iso, email: email } };
  }

  /* ---------- open / close ---------- */
  function lock(s) {
    var de = document.documentElement, sw = window.innerWidth - de.clientWidth;
    s.prev = { overflow: de.style.overflow, pad: de.style.paddingRight };
    if (sw > 0) de.style.paddingRight = sw + 'px';
    de.style.overflow = 'hidden';
  }
  function unlock(s) { var de = document.documentElement; de.style.overflow = s.prev.overflow; de.style.paddingRight = s.prev.pad; }

  function closeForm(s, refocus) {
    if (st !== s) return;
    st = null; unlock(s); s.root.remove();
    if (refocus && s.trigger.isConnected) s.trigger.focus({ preventScroll: true });
  }

  function openForm(trigger) {
    var root = document.createElement('div'); root.className = 'hhdl'; root.id = 'hhdl'; root.innerHTML = markup(trigger);
    var s = st = { root: root, trigger: trigger, iso: 'IN', popOpen: false, items: [], active: 0, dirty: false };
    s.form = root.querySelector('form'); s.phone = root.querySelector('#hhdl-phone');
    s.cc = root.querySelector('.hhdl-cc'); s.pop = root.querySelector('.hhdl-pop');
    s.search = root.querySelector('.hhdl-search'); s.list = root.querySelector('.hhdl-list');
    lock(s); document.body.appendChild(root);

    root.querySelector('.hhdl-x').addEventListener('click', function () { closeForm(s, true); });
    root.addEventListener('mousedown', function (e) { if (e.target === root && !s.dirty) closeForm(s, true); }); // a click outside only closes an untouched form
    root.addEventListener('input', function (e) {
      s.dirty = true;
      var t = e.target;
      if (t.id === 'hhdl-name') clearError(s, 'name'); else if (t.id === 'hhdl-phone') clearError(s, 'phone'); else if (t.id === 'hhdl-email') clearError(s, 'email');
    });
    root.querySelector('#hhdl-consent').addEventListener('change', function () { s.dirty = true; clearError(s, 'consent'); });
    root.addEventListener('click', function (e) { if (s.popOpen && !e.target.closest('.hhdl-pop, .hhdl-cc')) closePop(s, false); });

    s.cc.addEventListener('click', function () { if (s.popOpen) closePop(s, true); else openPop(s); });
    s.cc.addEventListener('keydown', function (e) { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !s.popOpen) { e.preventDefault(); openPop(s); } });
    s.search.addEventListener('input', function () { paintOptions(s, s.search.value); });
    s.search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(s, s.active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(s, s.active - 1); }
      else if (e.key === 'Home') { e.preventDefault(); setActive(s, 0); }
      else if (e.key === 'End') { e.preventDefault(); setActive(s, s.items.length - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (s.items[s.active]) choose(s, s.items[s.active].iso); }
    });
    s.list.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keeps focus in the search box
    s.list.addEventListener('click', function (e) { var li = e.target.closest('.hhdl-opt'); if (li && s.items[+li.getAttribute('data-i')]) choose(s, s.items[+li.getAttribute('data-i')].iso); });

    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (s.popOpen) closePop(s, true); else closeForm(s, true); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(root.querySelectorAll('button, input, a[href]'), visible);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    s.form.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = validate(s);
      ['name', 'phone', 'email', 'consent'].forEach(function (k) { if (r.bad[k]) showError(s, k, r.bad[k]); else clearError(s, k); });
      if (!r.ok) {
        var first = ['name', 'phone', 'email', 'consent'].filter(function (k) { return r.bad[k]; })[0];
        (first === 'phone' ? s.phone : root.querySelector('#hhdl-' + first)).focus();
        return;
      }
      proceed(s, r.values);
    });

    root.querySelector('#hhdl-name').focus({ preventScroll: true });
  }

  // Valid form: close it, announce the details once, then let the page start the agent by replaying the click.
  function proceed(s, v) {
    var trigger = s.trigger;
    closeForm(s, false);
    markDone();
    try {
      window.dispatchEvent(new CustomEvent('hh:demo-lead', { detail: {
        name: v.name, phone: v.phone, countryIso: v.countryIso, email: v.email,
        consent: true, consentAt: new Date().toISOString(), agent: agentName(trigger), source: 'landing/live-agent'
      } }));
    } catch (e) { /* an unusual listener must never block the demo */ }
    if (!trigger.isConnected || trigger.disabled) return; // the page re-rendered underneath: the visitor can press the button again
    passing = trigger;
    try { trigger.click(); } finally { passing = null; }
  }

  // Runs before every other click handler on the page (window, capture phase).
  window.addEventListener('click', function (e) {
    var t = e.target, b = t && t.closest && t.closest(TRIGGERS);
    if (!b || b === passing) return;
    if (b.getAttribute('aria-expanded') === 'true') return; // the hero button while it reads "End preview": ending is not starting
    if (isDone()) return; // the visitor already submitted the form: the page's own handler starts the agent straight away
    e.preventDefault(); e.stopImmediatePropagation();
    if (!st) openForm(b);
  }, true);
})();
