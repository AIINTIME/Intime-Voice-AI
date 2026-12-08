/* Hero section: adds the "AI Interaction & Execution OS" hero (styled by hi-hello-hero.css): pill, headline, subtitle, two
 * call buttons, the glass "H" artwork and the first-screen benefit row.
 *
 * The page's own hero belongs to its compiled code, so the new one is added once that code has started (putting it in the static
 * HTML would clash with it) and put back if the page ever redraws the hero. The stylesheet hides the original content and keeps
 * the section's room, so nothing below jumps.
 *
 * hi-hello-ola.js handles the primary button's interactive agent preview. The dialog below remains its fallback.
 * hi-hello-india-only.js handles the callback forms: Indian numbers only, POST /api/public/demo-call.
 * To change the wording, edit the TEXT block below.
 */
(function () {
  'use strict';
  if (window.__hhHero) return;
  window.__hhHero = true;

  var HERO = 'section[data-track-section="hero"]';
  var TEXT = {
    pill: 'AI Interaction &amp; Execution OS', // goes in via innerHTML, hence &amp;
    line1: 'AI That Interacts.',
    line2a: 'AI That ',
    line2b: 'Executes.',
    sub1: 'Voice, WhatsApp and web — powered by AI agents',
    sub2: 'that run enterprise workflows and get real business done.',
    talk: 'Talk with Tara',
    call: 'Get a Call from Tara',
    callShort: 'Get a Call'            // shown instead on phones, where the button is narrower
  };

  var SPARKLE = '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M13.5 8.5c.9 5.6 2 6.7 7.6 7.6-5.6.9-6.7 2-7.6 7.6-.9-5.6-2-6.7-7.6-7.6 5.6-.9 6.7-2 7.6-7.6z"/>' +
    '<path d="M26 4.5c.5 3 1 3.5 4 4-3 .5-3.5 1-4 4-.5-3-1-3.5-4-4 3-.5 3.5-1 4-4z"/>' +
    '<path d="M26.5 22c.4 2.2.8 2.6 3 3-2.2.4-2.6.8-3 3-.4-2.2-.8-2.6-3-3 2.2-.4 2.6-.8 3-3z"/></svg>';
  // Voice waveform: 7 evenly spaced round-capped bars, mirrored around the tallest centre bar, centred in the 41x34 box.
  var WAVE = '<svg class="hx-wave" viewBox="0 0 41 34" fill="#fff" aria-hidden="true">' +
    [10, 19, 27, 34, 27, 19, 10].map(function (h, i) {
      return '<rect x="' + (1.4 + i * 5.8).toFixed(1) + '" y="' + ((34 - h) / 2) + '" width="3.4" height="' + h + '" rx="1.7"/>';
    }).join('') + '</svg>';
  var ARROW = '<svg class="hx-arrow" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5"/></svg>';
  var PHONE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.75 3C3.78 3 3 3.78 3 4.75v1.06C3 14.2 9.8 21 18.19 21h1.06c.97 0 1.75-.78 1.75-1.75v-3.54c0-.66-.37-1.27-.97-1.56l-2.92-1.46a1.75 1.75 0 0 0-2.02.33l-.57.57c-.08.08-.17.08-.23.06a8.4 8.4 0 0 1-3.92-3.92c-.03-.06-.02-.15.06-.23l.57-.57a1.75 1.75 0 0 0 .33-2.02L9.85 3.97C9.56 3.37 8.95 3 8.29 3H4.75z"/></svg>';
  // Same icon filled with the "Talk with Tara" gradient, for the outlined "Get a Call from Tara" button.
  var PHONE_GRAD = PHONE.replace('fill="currentColor"', 'fill="url(#hxPhG)"').replace('aria-hidden="true">',
    'aria-hidden="true"><defs><linearGradient id="hxPhG" x1="0" y1="0.15" x2="1" y2="0.85">' +
    '<stop offset="0" stop-color="#1a73ff"/><stop offset=".28" stop-color="#1a60d8"/><stop offset=".66" stop-color="#1a926a"/><stop offset="1" stop-color="#2abf1a"/></linearGradient></defs>');
  var UNDERLINE = '<svg viewBox="0 0 348 28" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hxUl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0580fa"/><stop offset="0.11" stop-color="#0682fa"/><stop offset="0.23" stop-color="#068ee4"/><stop offset="0.35" stop-color="#0798d5"/><stop offset="0.47" stop-color="#18acb7"/><stop offset="0.58" stop-color="#25af87"/><stop offset="0.7" stop-color="#47c554"/><stop offset="0.79" stop-color="#5ad72b"/><stop offset="0.86" stop-color="#61da19"/><stop offset="0.94" stop-color="#78dd2b"/><stop offset="1" stop-color="#86df3a"/></linearGradient></defs>' +
    '<path d="M1.0 20.5L2.0 17.6L4.0 17.2L6.0 16.2L8.0 15.6L10.0 15.0L12.0 14.6L14.0 14.2L16.0 13.8L22.0 12.6L30.0 11.1L38.0 9.7L46.0 8.7L54.0 7.9L62.0 6.8L70.0 5.8L78.0 4.9L86.0 4.3L94.0 3.5L102.0 3.2L110.0 2.5L118.0 2.2L126.0 1.5L134.0 1.5L142.0 1.5L150.0 1.5L158.0 1.5L166.0 1.5L174.0 1.5L182.0 1.5L190.0 1.5L198.0 1.5L206.0 1.5L214.0 2.4L222.0 2.5L230.0 2.7L238.0 3.5L246.0 3.6L254.0 4.5L262.0 5.4L270.0 6.4L278.0 7.3L286.0 8.3L294.0 9.5L302.0 10.8L311.0 12.6L314.0 13.2L317.0 13.7L320.0 14.2L323.0 14.8L326.0 15.3L329.0 15.8L332.0 16.4L335.0 17.3L338.0 18.1L341.0 18.9L344.0 19.3L345.0 19.9L345.0 19.9L344.0 20.4L341.0 20.4L338.0 20.3L335.0 19.9L332.0 19.6L329.0 19.4L326.0 19.1L323.0 18.7L320.0 18.2L317.0 17.8L314.0 17.5L311.0 17.5L302.0 17.1L294.0 16.5L286.0 15.6L278.0 15.2L270.0 14.5L262.0 14.5L254.0 13.6L246.0 13.5L238.0 13.5L230.0 13.5L222.0 13.3L214.0 12.5L206.0 12.5L198.0 12.5L190.0 12.5L182.0 12.5L174.0 12.5L166.0 12.5L158.0 12.5L150.0 13.4L142.0 13.5L134.0 13.9L126.0 14.5L118.0 14.5L110.0 15.1L102.0 15.5L94.0 16.4L86.0 17.1L78.0 17.5L70.0 18.5L62.0 19.5L54.0 20.4L46.0 21.5L38.0 22.8L30.0 23.9L22.0 25.4L16.0 26.4L14.0 26.6L12.0 27.0L10.0 27.4L8.0 27.0L6.0 26.4L4.0 25.6L2.0 25.1L1.0 22.5Z" fill="url(#hxUl)"/></svg>';
  var FLAG = '<svg viewBox="0 0 22 15" aria-hidden="true"><rect width="22" height="5" fill="#ff9933"/><rect y="5" width="22" height="5" fill="#fff"/><rect y="10" width="22" height="5" fill="#138808"/><circle cx="11" cy="7.5" r="1.6" fill="none" stroke="#000080" stroke-width=".6"/></svg>';
  var CHEVRON = '<svg class="hx-phone-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>';

  var BENEFITS = [
    ['<path d="m18 2-13 17h10l-2 11 14-18H17l1-10Z"/>', 'Low Latency', 'Natural, real-time conversations'],
    ['<path d="m16 3 13 7-13 7L3 10l13-7Z"/><path d="m4 16 12 7 12-7M4 22l12 7 12-7"/>', 'Unified Context', 'Remembers, reasons, and acts', 'across your data'],
    ['<path d="M5 12V5h7m8 0h7v7M27 20v7h-7M12 27H5v-7M5 5l8 8m14-8-8 8m8 14-8-8M5 27l8-8"/>', 'Maximum Scale', 'From pilots to enterprise,', 'without limits'],
    ['<circle cx="16" cy="16" r="14"/><ellipse cx="16" cy="16" rx="6" ry="14"/><path d="M2 16h28"/>', 'Multilanguage', 'Talk to your customers in', 'their language']
  ];
  function benefitMarkup() {
    return '<ul class="hx-benefits" aria-label="Platform benefits">' + BENEFITS.map(function (b) {
      return '<li class="hx-benefit"><span class="hx-benefit-icon" aria-hidden="true">' +
        '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + b[0] + '</svg></span>' +
        '<div><strong>' + b[1] + '</strong><p>' + b[2] + (b[3] ? ' <br>' + b[3] : '') + '</p></div></li>';
    }).join('') + '</ul>';
  }

  function markup() {
    return '<div class="hx-hero"><div class="hx-row">' +
      '<div class="hx-copy">' +
      '<p class="hx-pill">' + SPARKLE + '<span>' + TEXT.pill + '</span></p>' +
      '<h1 class="hx-title"><span>' + TEXT.line1 + '</span><span>' + TEXT.line2a + '<em>' + TEXT.line2b + UNDERLINE + '</em></span></h1>' +
      '<p class="hx-sub">' + TEXT.sub1 + ' <br>' + TEXT.sub2 + '</p>' +
      '<div class="hx-cta">' +
      '<button type="button" class="hx-btn hx-btn-primary" data-hx-call="talk">' + WAVE + '<span>' + TEXT.talk + '</span>' + ARROW + '</button>' +
      '<form class="hx-phone-form" aria-label="' + TEXT.call + '" novalidate>' +
      '<span class="hx-phone-country">' +
      '<button type="button" class="hx-cc-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="hx-cc-pop" aria-label="Country calling code: India +91">' +
      '<img class="hx-cc-flag" src="' + flagSrc('IN') + '" alt="" width="20" height="14">' + CHEVRON + '</button>' +
      // Kept for hi-hello-india-only.js, which reads the chosen country from this select on submit; the picker updates it.
      '<select class="PhoneInputCountrySelect" tabindex="-1" aria-hidden="true"><option value="IN">India (+91)</option></select></span>' +
      '<span class="hx-phone-code" aria-hidden="true">+91</span>' +   // phones only: shows the chosen country's dial code
      '<input class="PhoneInputInput" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="Phone Number" aria-label="Phone number">' +
      '<button type="submit" class="hx-phone-submit">' + PHONE_GRAD + '<span class="hx-lbl-long">' + TEXT.call + '</span><span class="hx-lbl-short">' + TEXT.callShort + '</span></button>' +
      pickerMarkup() + '</form>' +
      '</div></div>' +
      '<div class="hx-visual" aria-hidden="true"><img src="/assets/hero/hero-visual.svg?v=6" alt="" width="820" height="680" decoding="async" fetchpriority="high"></div>' +
      '</div></div>' + benefitMarkup();
  }

  /* ---------- mounting ---------- */
  function owned(el) { return !!el && Object.keys(el).some(function (k) { return k.indexOf('__react') === 0; }); }

  // Run once per visit, including when hydration later replaces the hero's DOM.
  var entrancePlayed = false;
  function enter(wrap) {
    if (entrancePlayed) return;
    entrancePlayed = true;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    wrap.classList.add('hx-enter');
    var last = wrap.querySelector('.hx-benefit:last-child');
    function finish() {
      clearTimeout(fallback);
      wrap.classList.remove('hx-enter');
      wrap.removeEventListener('animationend', onEnd);
      wrap.removeEventListener('focusin', finish);
    }
    function onEnd(e) {
      if (e.target === last && e.animationName === 'hxReveal') finish();
    }
    wrap.addEventListener('animationend', onEnd);
    // Keyboard navigation immediately reveals every control.
    wrap.addEventListener('focusin', finish);
    var fallback = setTimeout(finish, 2000);
  }

  /* ---------- country picker ---------- */
  // Every country with a calling code, as "ISO|name|dial" (names and codes are the site's original phone-input data).
  // Flags are self-hosted in /assets/flags/ (country-flag-icons, MIT - see the LICENSE file there).
  // Choosing a country only updates the hidden <select class="PhoneInputCountrySelect">, which hi-hello-india-only.js reads on submit
  // (with the +code shown next to it) to build the number it sends to /api/public/demo-call.
  var COUNTRIES = 'AF|Afghanistan|93;AX|Åland Islands|358;AL|Albania|355;DZ|Algeria|213;AS|American Samoa|1;AD|Andorra|376;AO|Angola|244;AI|Anguilla|1;AG|Antigua and Barbuda|1;AR|Argentina|54;AM|Armenia|374;AW|Aruba|297;AC|Ascension Island|247;AU|Australia|61;AT|Austria|43;AZ|Azerbaijan|994;BS|Bahamas|1;BH|Bahrain|973;BD|Bangladesh|880;BB|Barbados|1;BY|Belarus|375;BE|Belgium|32;BZ|Belize|501;BJ|Benin|229;BM|Bermuda|1;BT|Bhutan|975;BO|Bolivia|591;BQ|Bonaire, Sint Eustatius and Saba|599;BA|Bosnia and Herzegovina|387;BW|Botswana|267;BR|Brazil|55;IO|British Indian Ocean Territory|246;BN|Brunei Darussalam|673;BG|Bulgaria|359;BF|Burkina Faso|226;BI|Burundi|257;KH|Cambodia|855;CM|Cameroon|237;CA|Canada|1;CV|Cape Verde|238;KY|Cayman Islands|1;CF|Central African Republic|236;TD|Chad|235;CL|Chile|56;CN|China|86;CX|Christmas Island|61;CC|Cocos (Keeling) Islands|61;CO|Colombia|57;KM|Comoros|269;CG|Congo|242;CD|Congo, Democratic Republic of the|243;CK|Cook Islands|682;CR|Costa Rica|506;CI|Cote d\'Ivoire|225;HR|Croatia|385;CU|Cuba|53;CW|Curaçao|599;CY|Cyprus|357;CZ|Czech Republic|420;DK|Denmark|45;DJ|Djibouti|253;DM|Dominica|1;DO|Dominican Republic|1;EC|Ecuador|593;EG|Egypt|20;SV|El Salvador|503;GQ|Equatorial Guinea|240;ER|Eritrea|291;EE|Estonia|372;ET|Ethiopia|251;FK|Falkland Islands|500;FO|Faroe Islands|298;FM|Federated States of Micronesia|691;FJ|Fiji|679;FI|Finland|358;FR|France|33;GF|French Guiana|594;PF|French Polynesia|689;GA|Gabon|241;GM|Gambia|220;GE|Georgia|995;DE|Germany|49;GH|Ghana|233;GI|Gibraltar|350;GR|Greece|30;GL|Greenland|299;GD|Grenada|1;GP|Guadeloupe|590;GU|Guam|1;GT|Guatemala|502;GG|Guernsey|44;GN|Guinea|224;GW|Guinea-Bissau|245;GY|Guyana|592;HT|Haiti|509;VA|Holy See (Vatican City State)|39;HN|Honduras|504;HK|Hong Kong|852;HU|Hungary|36;IS|Iceland|354;IN|India|91;ID|Indonesia|62;IR|Iran|98;IQ|Iraq|964;IE|Ireland|353;IM|Isle of Man|44;IL|Israel|972;IT|Italy|39;JM|Jamaica|1;JP|Japan|81;JE|Jersey|44;JO|Jordan|962;KZ|Kazakhstan|7;KE|Kenya|254;KI|Kiribati|686;XK|Kosovo|383;KW|Kuwait|965;KG|Kyrgyzstan|996;LA|Laos|856;LV|Latvia|371;LB|Lebanon|961;LS|Lesotho|266;LR|Liberia|231;LY|Libya|218;LI|Liechtenstein|423;LT|Lithuania|370;LU|Luxembourg|352;MO|Macao|853;MG|Madagascar|261;MW|Malawi|265;MY|Malaysia|60;MV|Maldives|960;ML|Mali|223;MT|Malta|356;MH|Marshall Islands|692;MQ|Martinique|596;MR|Mauritania|222;MU|Mauritius|230;YT|Mayotte|262;MX|Mexico|52;MD|Moldova|373;MC|Monaco|377;MN|Mongolia|976;ME|Montenegro|382;MS|Montserrat|1;MA|Morocco|212;MZ|Mozambique|258;MM|Myanmar|95;NA|Namibia|264;NR|Nauru|674;NP|Nepal|977;NL|Netherlands|31;NC|New Caledonia|687;NZ|New Zealand|64;NI|Nicaragua|505;NE|Niger|227;NG|Nigeria|234;NU|Niue|683;NF|Norfolk Island|672;KP|North Korea|850;MK|North Macedonia|389;MP|Northern Mariana Islands|1;NO|Norway|47;OM|Oman|968;PK|Pakistan|92;PW|Palau|680;PS|Palestine|970;PA|Panama|507;PG|Papua New Guinea|675;PY|Paraguay|595;PE|Peru|51;PH|Philippines|63;PL|Poland|48;PT|Portugal|351;PR|Puerto Rico|1;QA|Qatar|974;RE|Reunion|262;RO|Romania|40;RU|Russia|7;RW|Rwanda|250;BL|Saint Barthélemy|590;SH|Saint Helena|290;KN|Saint Kitts and Nevis|1;LC|Saint Lucia|1;MF|Saint Martin (French Part)|590;PM|Saint Pierre and Miquelon|508;VC|Saint Vincent and the Grenadines|1;WS|Samoa|685;SM|San Marino|378;ST|Sao Tome and Principe|239;SA|Saudi Arabia|966;SN|Senegal|221;RS|Serbia|381;SC|Seychelles|248;SL|Sierra Leone|232;SG|Singapore|65;SX|Sint Maarten|1;SK|Slovakia|421;SI|Slovenia|386;SB|Solomon Islands|677;SO|Somalia|252;ZA|South Africa|27;KR|South Korea|82;SS|South Sudan|211;ES|Spain|34;LK|Sri Lanka|94;SD|Sudan|249;SR|Suriname|597;SJ|Svalbard and Jan Mayen|47;SZ|Swaziland|268;SE|Sweden|46;CH|Switzerland|41;SY|Syria|963;TW|Taiwan|886;TJ|Tajikistan|992;TZ|Tanzania|255;TH|Thailand|66;TL|Timor-Leste|670;TG|Togo|228;TK|Tokelau|690;TO|Tonga|676;TT|Trinidad and Tobago|1;TA|Tristan da Cunha|290;TN|Tunisia|216;TR|Turkey|90;TM|Turkmenistan|993;TC|Turks and Caicos Islands|1;TV|Tuvalu|688;UG|Uganda|256;UA|Ukraine|380;AE|United Arab Emirates|971;GB|United Kingdom|44;US|United States|1;UY|Uruguay|598;UZ|Uzbekistan|998;VU|Vanuatu|678;VE|Venezuela|58;VN|Vietnam|84;VG|Virgin Islands, British|1;VI|Virgin Islands, U.S.|1;WF|Wallis and Futuna|681;EH|Western Sahara|212;YE|Yemen|967;ZM|Zambia|260;ZW|Zimbabwe|263';
  var CHECK = '<svg class="hx-cc-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8"/></svg>';
  var SEARCH = '<svg class="hx-cc-searchicon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m16.5 16.5-3.6-3.6"/></svg>';
  var countryList = null;
  // Only countries our carriers (Vobiz, Twilio, ... whatever is enabled on the server) support are offered. India until the list arrives
  // (and if it never does); hi-hello-india-only.js reads window.__hhDemoCountries to know whether the list has loaded.
  var allowedIso = ['IN'];
  window.__hhDemoCountries = null;
  if (window.fetch) {
    fetch('/api/public/demo-countries', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('countries'); return r.json(); })
      .then(function (list) {
        var isos = (Array.isArray(list) ? list : []).map(function (c) { return c && c.iso; }).filter(Boolean);
        if (isos.length) { allowedIso = isos; window.__hhDemoCountries = isos; countryList = null; }
      })
      .catch(function () { /* keep India only */ });
  }
  function countries() {
    if (!countryList) {
      countryList = COUNTRIES.split(';').map(function (r) {
        var p = r.split('|');
        return { iso: p[0], name: p[1], dial: p[2], key: plain(p[1]) };
      }).filter(function (c) { return allowedIso.indexOf(c.iso) !== -1; });
    }
    return countryList;
  }
  function plain(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function escHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function flagSrc(iso) { return '/assets/flags/' + iso + '.svg'; }

  function pickerMarkup() {
    return '<div class="hx-cc-pop" id="hx-cc-pop" role="dialog" aria-label="Choose a country" hidden>' +
      '<div class="hx-cc-searchbox">' + SEARCH +
      '<input class="hx-cc-search" type="text" role="combobox" aria-expanded="true" aria-controls="hx-cc-list" aria-autocomplete="list" ' +
      'autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search countries..." aria-label="Search countries"></div>' +
      '<ul class="hx-cc-list" id="hx-cc-list" role="listbox" aria-label="Countries"></ul></div>';
  }

  function wireCountryPicker(form) {
    var btn = form.querySelector('.hx-cc-btn');
    var pop = form.querySelector('.hx-cc-pop');
    var search = form.querySelector('.hx-cc-search');
    var list = form.querySelector('.hx-cc-list');
    var flag = form.querySelector('.hx-cc-flag');
    var select = form.querySelector('select.PhoneInputCountrySelect');
    var input = form.querySelector('.PhoneInputInput');
    var code = form.querySelector('.hx-phone-code');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var current = 'IN', shown = [], active = -1;

    function byIso(iso) { return countries().filter(function (c) { return c.iso === iso; })[0]; }
    function keepVisible(el) {
      var top = el.offsetTop, bottom = top + el.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    function setActive(i, scroll) {
      var opts = list.children;
      if (active >= 0 && opts[active]) opts[active].classList.remove('is-active');
      active = shown.length ? Math.max(0, Math.min(shown.length - 1, i)) : -1;
      var el = active >= 0 ? opts[active] : null;
      if (el) {
        el.classList.add('is-active');
        search.setAttribute('aria-activedescendant', el.id);
        if (scroll) keepVisible(el);
      } else {
        search.removeAttribute('aria-activedescendant');
      }
    }
    function render() {
      var q = plain(search.value.trim()), digits = q.replace(/^\++/, ''), all = countries();
      if (!q) {
        shown = all;
      } else if (/^\d+$/.test(digits)) {
        shown = all.filter(function (c) { return c.dial.indexOf(digits) === 0; });          // "91" / "+91" -> by calling code
      } else {
        shown = all.filter(function (c) { return c.key.indexOf(q) !== -1 || c.iso.toLowerCase() === q; })
          .sort(function (a, b) { return (b.key.indexOf(q) === 0) - (a.key.indexOf(q) === 0); }); // names that start with it first
      }
      list.innerHTML = shown.length ? shown.map(function (c, i) {
        var chosen = c.iso === current;
        return '<li class="hx-cc-opt" role="option" id="hx-cc-' + c.iso + '" data-i="' + i + '" aria-selected="' + chosen + '">' +
          '<img class="hx-cc-fl" src="' + flagSrc(c.iso) + '" alt="" width="24" height="16" loading="lazy" decoding="async">' +
          '<span class="hx-cc-name">' + escHtml(c.name) + '</span><span class="hx-cc-dial">+' + c.dial + '</span>' +
          (chosen ? CHECK : '<span class="hx-cc-check"></span>') + '</li>';
      }).join('') : '<li class="hx-cc-empty" role="presentation">No countries found</li>';
      active = -1;
      setActive(q ? 0 : shown.indexOf(byIso(current)), false);
    }
    function open() {
      if (!pop.hidden) return;
      // Fit the list to the space below the field (5-8 rows); the page scrolls a touch if it still runs past the bottom edge.
      var avail = window.innerHeight - form.getBoundingClientRect().bottom - 8 - 62 - 14;
      list.style.maxHeight = Math.round(Math.max(190, Math.min(323, avail))) + 'px';
      search.value = '';
      render();
      pop.hidden = false;
      form.classList.add('is-picking');
      btn.setAttribute('aria-expanded', 'true');
      var el = list.children[active];
      if (el) list.scrollTop = Math.max(0, el.offsetTop - (list.clientHeight - el.offsetHeight) / 2); // selected country in view, like the original
      search.focus({ preventScroll: true });
      pop.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
    function close(refocus) {
      if (pop.hidden) return;
      pop.hidden = true;
      form.classList.remove('is-picking');
      btn.setAttribute('aria-expanded', 'false');
      if (refocus) btn.focus();
    }
    function choose(iso) {
      var c = byIso(iso);
      if (!c) return;
      current = iso;
      flag.src = flagSrc(iso);
      select.innerHTML = '<option value="' + iso + '">' + escHtml(c.name) + ' (+' + c.dial + ')</option>';
      select.value = iso;
      btn.setAttribute('aria-label', 'Country calling code: ' + c.name + ' +' + c.dial);
      code.textContent = '+' + c.dial;
      close(false);
      input.focus();
    }

    btn.addEventListener('click', function () { if (pop.hidden) open(); else close(true); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
    });
    search.addEventListener('input', render);
    search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1, true); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1, true); }
      else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) choose(shown[active].iso); } // Enter must not submit the call form
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }          // and must not end the Tara preview
      else if (e.key === 'Tab') close(false);
    });
    list.addEventListener('mouseover', function (e) {
      var li = e.target.closest && e.target.closest('.hx-cc-opt');
      if (li) setActive(+li.getAttribute('data-i'), false);
    });
    list.addEventListener('click', function (e) {
      var li = e.target.closest && e.target.closest('.hx-cc-opt');
      if (li && shown[+li.getAttribute('data-i')]) choose(shown[+li.getAttribute('data-i')].iso);
    });
    document.addEventListener('pointerdown', function (e) {
      if (!form.isConnected) return;
      if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) close(false);
    });
  }

  /* ---------- "Talk with Tara" wave ---------- */
  // The icon's bars dance while the Tara preview is open (hi-hello-ola.js sets aria-expanded="true" on the button for exactly that
  // long, and back to "false" once the preview has fully ended) and then settle at rest. Pause / Mute on the preview freeze them,
  // the same as the preview's own waveform. Every loop starts and ends at the bar's resting height, so stopping can finish the
  // current loop instead of snapping.
  var WAVE_BASE = [10, 19, 27, 34, 27, 19, 10];
  var WAVE_DANCE = [[22, 8, 26], [30, 12, 24], [16, 33, 20], [34, 14, 30], [18, 32, 12], [28, 10, 24], [24, 8, 20]]; // heights at 25/50/75% of a loop
  var WAVE_MS = [900, 1100, 1000, 1200, 950, 1050, 850];
  function waveLive(wrap) {
    var trigger = wrap.querySelector('.hx-btn-primary[data-hx-call="talk"]');
    var visual = wrap.querySelector('.hx-visual');
    var bars = trigger ? trigger.querySelectorAll('.hx-wave rect') : [];
    if (!bars.length || !bars[0].animate || !window.MutationObserver) return;
    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var anims = [];

    function frames(i) {
      var s = WAVE_DANCE[i].map(function (h) { return 'scaleY(' + (h / WAVE_BASE[i]).toFixed(3) + ')'; });
      var ease = 'ease-in-out';
      return [{ transform: 'scaleY(1)', easing: ease }, { transform: s[0], easing: ease }, { transform: s[1], easing: ease },
        { transform: s[2], easing: ease }, { transform: 'scaleY(1)' }];
    }
    function drop(a) { a.cancel(); anims = anims.filter(function (x) { return x !== a; }); }
    function update() {
      var live = trigger.getAttribute('aria-expanded') === 'true' && !reduce.matches;
      var frozen = !!visual && (visual.getAttribute('data-ola-paused') === 'true' || visual.getAttribute('data-ola-muted') === 'true');
      if (live) {
        if (!anims.length) {
          anims = Array.prototype.map.call(bars, function (bar, i) {
            var a = bar.animate(frames(i), { duration: WAVE_MS[i], iterations: Infinity, delay: i * 35 });
            a.onfinish = function () { drop(a); };
            return a;
          });
        } else {
          anims.forEach(function (a) { a.effect.updateTiming({ iterations: Infinity }); }); // reopened while still settling
        }
        anims.forEach(function (a) { if (frozen) a.pause(); else a.play(); });
      } else {
        anims.slice().forEach(function (a) {
          var t = a.effect.getComputedTiming();
          if (t.phase === 'before') { drop(a); return; }            // hadn't started moving yet
          a.effect.updateTiming({ iterations: (t.currentIteration || 0) + 1 }); // ends when the current loop does
          a.play();
        });
      }
    }
    var observer = new MutationObserver(update);
    observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    if (visual) observer.observe(visual, { attributes: true, attributeFilter: ['data-ola-paused', 'data-ola-muted'] });
    update();
  }

  function mount() {
    var sec = document.querySelector(HERO);
    if (!sec) return null;
    if (!sec.querySelector(':scope > .hx-wrap')) {
      var wrap = document.createElement('div');
      wrap.className = 'hx-wrap';
      wrap.innerHTML = markup();
      // The existing capture-phase callback handler owns submission. Prevent a reload if it is unavailable.
      var form = wrap.querySelector('.hx-phone-form');
      form.addEventListener('submit', function (e) { e.preventDefault(); });
      wireCountryPicker(form);
      // The field's hint: "Phone Number" on desktop; on phones the fuller "Enter your phone number" whenever it really fits in the field,
      // otherwise the shorter "Phone number" (measured, so it adapts to however wide the field ends up).
      var phone = form.querySelector('.PhoneInputInput');
      var probe = document.createElement('canvas').getContext('2d');
      var hint = function () {
        if (window.innerWidth > 900) { phone.placeholder = 'Phone Number'; return; }
        var cs = window.getComputedStyle(phone), ph = window.getComputedStyle(phone, '::placeholder');
        probe.font = (ph.fontWeight || '400') + ' ' + (ph.fontSize || '13px') + ' ' + cs.fontFamily;
        var room = phone.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        phone.placeholder = room > 0 && probe.measureText('Enter your phone number').width + 4 <= room ? 'Enter your phone number' : 'Phone number';
      };
      hint(); window.addEventListener('resize', function () { if (form.isConnected) hint(); }, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(hint).observe(phone);   // runs once the field has a real width
      waveLive(wrap);
      enter(wrap);
      sec.insertBefore(wrap, sec.firstChild);
    }
    return sec;
  }

  var tries = 0, readds = 0, watching = false;
  function watch(sec) {
    if (watching || !window.MutationObserver) return;
    watching = true;
    new MutationObserver(function () {
      if (sec.querySelector(':scope > .hx-wrap') || readds >= 20) return; // capped, so a page that keeps redrawing can't loop us
      readds++; requestAnimationFrame(mount);
    }).observe(sec, { childList: true });
  }
  function poll() {
    var sec = document.querySelector(HERO), h1 = sec && sec.querySelector('h1:not(.hx-title)');
    if (sec && (owned(h1) || tries > 60)) { mount(); watch(sec); return; }
    if (++tries < 200) setTimeout(poll, 50);
  }

  /* ---------- navbar marker ---------- */
  // Marks the page while it is scrolled to the very top: the navbar's frosted layer is then cleared (see the stylesheet), so
  // the hero's background runs straight behind the navbar. Once the page scrolls, the navbar goes back to its frosted pill.
  // The page's own code resets the <html> element a moment after load (dropping classes and attributes alike), so the marker is
  // re-applied whenever it goes missing. Writes happen only when the state really changes, so the observer can't loop.
  var root = document.documentElement;
  function topState() {
    var want = (window.scrollY || 0) < 4, has = root.hasAttribute('data-hh-top');
    if (want && !has) root.setAttribute('data-hh-top', ''); else if (!want && has) root.removeAttribute('data-hh-top');
  }
  topState(); window.addEventListener('scroll', topState, { passive: true });
  if (window.MutationObserver) new MutationObserver(topState).observe(root, { attributes: true });

  /* ---------- "call me" dialog ---------- */
  var CALL_COPY = {
    talk: ['Talk with Tara', 'Enter your mobile number and Tara, our AI voice agent, will call you right now. No sign up needed.'],
    call: ['Get a call from Tara', 'Enter your mobile number and Tara, our AI voice agent, will call you right now.']
  };
  var callObserver = null;

  function closeCall() {
    var m = document.getElementById('hx-call');
    if (m) m.remove();
    document.removeEventListener('keydown', onKey, true);
    if (callObserver) { callObserver.disconnect(); callObserver = null; }
  }
  function onKey(e) {
    if (e.key === 'Escape' && !document.getElementById('hh-io-modal')) closeCall(); // the result popup handles its own Escape
  }
  function openCall(kind) {
    closeCall();
    var c = CALL_COPY[kind] || CALL_COPY.call;
    var m = document.createElement('div');
    m.id = 'hx-call';
    m.className = 'hh-io-backdrop';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'hx-call-title');
    m.innerHTML = '<div class="hh-io-card hx-call-card">' +
      '<h2 id="hx-call-title">' + c[0] + '</h2><p>' + c[1] + '</p>' +
      '<form class="hx-call-form" novalidate>' +
      '<label class="hx-call-field"><span class="hx-call-cc">' + FLAG + '+91</span>' +
      '<input class="PhoneInputInput" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="Mobile number" aria-label="Mobile number"></label>' +
      '<button type="submit" class="hx-call-go">Call me</button></form>' +
      '<p class="hx-call-note">Indian mobile numbers only for now. International numbers are coming soon.</p>' +
      '<button type="button" class="hh-vc-x" aria-label="Close">&times;</button></div>';
    document.body.appendChild(m);
    document.addEventListener('keydown', onKey, true);
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.hh-vc-x')) closeCall(); });
    // hi-hello-india-only.js takes the submit over (capture phase). This is only a safety net so the page never reloads without it.
    m.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); });
    // When the call is placed, that script shows "Calling you now": close this dialog behind it. Errors leave it open to retry.
    if (window.MutationObserver) {
      callObserver = new MutationObserver(function () {
        var r = document.getElementById('hh-io-modal'), t = r && r.querySelector('h2');
        if (t && /calling you now/i.test(t.textContent)) closeCall();
      });
      callObserver.observe(document.body, { childList: true });
    }
    m.querySelector('input').focus();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hx-call]');
    if (!b) return;
    e.preventDefault();
    openCall(b.getAttribute('data-hx-call'));
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
