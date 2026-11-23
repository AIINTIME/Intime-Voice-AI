/* Replaces the footer content with the Hi & Hello footer */
(function () {
  // Contact details and social profiles shown in the footer's Connect column.
  var CONTACT = { email: 'support@hiandhello.ai', phone: '+91 8617206515', tel: '+918617206515', whatsapp: '918617206515' };
  var SOCIAL = [
    { name: 'WhatsApp', icon: 'whatsapp', url: 'https://wa.me/' + CONTACT.whatsapp },
    { name: 'Instagram', icon: 'instagram', url: 'https://www.instagram.com/hiandhello.ai' },
    { name: 'Facebook', icon: 'facebook', url: 'https://www.facebook.com/profile.php?id=61596139793181' }
  ];

  // Link columns. Each link is [label, section selector on the landing page (or null), page path (or null), section hash (optional)].
  // Platform and Explore list the navbar's options (hi-hello-navigation.js), in the same order and with the same labels.
  // A link with a selector scrolls to that section on the landing page; on other pages (pricing, contact sales) it opens /#hash.
  // A link with only a path opens that page. A link with neither is shown as plain text (not clickable) until its page exists.
  var COLS = [
    ['Platform', [
      ['Home', 'section[data-track-section="hero"]', '/', 'home'],
      ['Product experience', '#ai-agents-platform', null, 'ai-agents-platform'],
      ['Execution', '#how-hi-hello-works', null, 'how-hi-hello-works'],
      ['Omnichannel', '#omnichannel-workspace', null, 'omnichannel-workspace'],
      ['Integrations', '#integrations-workflows', null, 'integrations-workflows'],
      ['AI Agent Studio', '#ai-agent-studio-preview', null, 'ai-agent-studio-preview'],
      ['Campaigns, Simulation & Analytics', '#campaigns-simulation-analytics', null, 'campaigns-simulation-analytics']
    ]],
    ['Explore', [
      ['Implementation & Support', '#implementation-support', null, 'implementation-support'],
      ['Security & Governance', '#security-governance', null, 'security-governance'],
      ['FAQ', 'section[data-track-view="faq"]', null, 'faq'],
      ['About', null, '/about'],
      ['Use cases', null, '/use-cases'],
      ['Pricing', null, '/pricing'],
      ['Security', null, '/security'],
      ['Contact sales', null, '/contact-sales']
    ]],
    // Legal pages. An entry without a path is shown as plain text until its page exists:
    // add the page's path as the 3rd value (e.g. ['Privacy Policy', null, '/privacy']).
    ['Legal', [
      ['Privacy Policy', null, '/privacy'],
      ['Terms of Service', null, '/terms'],
      ['Cookie Policy', null, '/cookies'],
      ['Refund & Cancellation', null, '/refund-policy'],
      ['CERT-In', null, '/cert-in'],
      ['DPDP', null, '/dpdp']
    ]]
  ];

  // The big wordmark reads "Hi and Hello"; the last word turns into each of these in turn, then back to "Hello".
  // lang: language tag (picks the right letter shapes) | font: family loaded in hi-hello-footer.css (the page font has no glyphs for these scripts)
  // size: evens out how tall each script looks next to the Latin capitals (1 = same font size)
  var GREETINGS = [
    { word: 'Hello', lang: 'en' },
    { word: 'নমস্কার', lang: 'bn', font: 'HH Bengali', size: 1 },     // Bengali / Bangla
    { word: 'مرحبا', lang: 'ar', font: 'HH Arabic', size: 1 },        // Arabic
    { word: 'प्रणाम', lang: 'bho', font: 'HH Devanagari', size: 1 },   // Bhojpuri
    { word: 'สวัสดี', lang: 'th', font: 'HH Thai', size: 1 },          // Thai
    { word: 'ନମସ୍କାର', lang: 'or', font: 'HH Oriya', size: 1 },        // Odia
    { word: 'नमस्ते', lang: 'ne', font: 'HH Devanagari', size: 1 }     // Nepali
  ];
  var GREETING_EVERY = 2800; // ms each word stays

  var ICON = {
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    install: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    instagram: '<path fill="currentColor" stroke="none" d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/>',
    // solid marks (drawn filled, not outlined)
    whatsapp: '<path fill="currentColor" stroke="none" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
    facebook: '<path fill="currentColor" stroke="none" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/>',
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
    if (abs) { a.href = path || '/#' + (it[3] || slug(it[0])); return a; }
    a.href = '#' + (it[3] || slug(it[0]));
    a.addEventListener('click', function (e) {
      var t = document.querySelector(sel); if (!t) return; e.preventDefault();
      if (path === '/') window.scrollTo({ top: 0, behavior: smooth() });
      else if (it[0] === 'FAQ' && window.hhFaqEnter) window.hhFaqEnter();
      else t.scrollIntoView({ behavior: smooth(), block: 'start' });
    });
    return a;
  }

  // One row of the Connect column: round icon + text. With no href the row is plain text.
  function connectRow(icon, text, href, external) {
    var li = document.createElement('li');
    var el = document.createElement(href ? 'a' : 'span'); el.className = 'hh-fconn' + (href ? '' : ' hh-fsoon');
    if (href) { el.href = href; if (external) { el.target = '_blank'; el.rel = 'noopener noreferrer'; } }
    el.innerHTML = '<span class="hh-fico">' + svg(icon, 14) + '</span><span class="hh-ftxt"></span>';
    el.lastChild.textContent = text; li.appendChild(el); return li;
  }

  // The product-updates form is front end only for now: it checks the address and says thanks, nothing is sent or stored yet.
  // To connect it, post `email` to your list service where the comment below says so.
  function wireSubscribe(form, note) {
    var input = form.querySelector('input'), NOTE = note.textContent;
    function say(msg, state) { note.textContent = msg; note.className = 'hh-fnote' + (state ? ' is-' + state : ''); }
    input.addEventListener('input', function () { form.classList.remove('is-bad'); if (note.className.indexOf('is-') > -1) say(NOTE); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { form.classList.add('is-bad'); say('Please enter a valid email address.', 'bad'); input.focus(); return; }
      // (connect to your mailing list here, e.g. fetch('/your-endpoint', { method: 'POST', body: JSON.stringify({ email: email }) }))
      input.value = ''; say('Thanks for subscribing. You will hear from us once a week.', 'ok');
    });
  }

  // Animate SVG text positioning directly: transforms on tspans can compute without visibly moving glyphs.
  function wireWordmarkWobble(big, motion) {
    var svg = big.querySelector('svg'), text = svg.querySelector('text');
    var frame = 0, previous = 0, hovering = false, cursor = null, centers = [];
    var letters = [], strengths = [];
    function refresh() {
      letters = Array.prototype.slice.call(big.querySelectorAll('.hh-fletter'));
      strengths = letters.map(function () { return 0; });
    }
    refresh();
    function measure() {
      // Cache resting glyph positions in viewBox coordinates, independent of screen size.
      if (letters.length !== big.querySelectorAll('.hh-fletter').length) refresh(); // the greeting words have been added
      centers = letters.map(function (letter) {
        // a whole greeting word moves as one piece; the English letters move one by one
        var box = letter.classList.contains('hh-fwunit') ? letter.hhBox : letter.getExtentOfChar(0);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
    }
    function reset() {
      cancelAnimationFrame(frame); frame = 0; previous = 0;
      strengths.fill(0);
      letters.forEach(function (letter) { letter.removeAttribute('dy'); letter.removeAttribute('rotate'); });
    }
    function tick(now) {
      if (motion.matches) { reset(); return; }
      var dt = previous ? Math.min((now - previous) / 1000, .05) : 1 / 60;
      previous = now;
      var blend = 1 - Math.exp(-dt * 14), active = false;
      letters.forEach(function (letter, i) {
        var influence = 0;
        if (hovering && cursor) {
          var dx = (centers[i].x - cursor.x) / 170;
          var dy = (centers[i].y - cursor.y) / 190;
          var distance = dx * dx + dy * dy;
          if (distance < 1) influence = Math.pow(1 - distance, 2);
        }
        strengths[i] += (influence - strengths[i]) * blend;
        if (strengths[i] < .002 && influence === 0) {
          strengths[i] = 0;
          letter.removeAttribute('dy'); letter.removeAttribute('rotate');
          return;
        }
        active = true;
        var phase = now * .0052 - i * .55;
        letter.setAttribute('dy', (Math.sin(phase) * 12 * strengths[i]).toFixed(3));
        // (turning single letters would pull joined scripts such as Arabic apart, so the greeting words only bob up and down)
        if (!letter.classList.contains('hh-fwunit')) letter.setAttribute('rotate', (Math.sin(phase + .5) * 1.8 * strengths[i]).toFixed(3));
      });
      if (active) frame = requestAnimationFrame(tick);
      else reset();
    }
    function follow(e) {
      if (motion.matches || e.pointerType === 'touch') return;
      if (!frame) measure();
      var matrix = svg.getScreenCTM();
      if (!matrix) return;
      var point = svg.createSVGPoint(); point.x = e.clientX; point.y = e.clientY;
      cursor = point.matrixTransform(matrix.inverse());
      hovering = true;
      if (!frame) frame = requestAnimationFrame(tick);
    }
    big.addEventListener('pointerenter', follow);
    big.addEventListener('pointermove', follow);
    big.hhRefreshLetters = refresh;
    function settle() { hovering = false; }
    big.addEventListener('pointerleave', settle);
    big.addEventListener('pointercancel', settle);
    function syncMotion() { if (motion.matches) reset(); }
    if (motion.addEventListener) motion.addEventListener('change', syncMotion);
    else motion.addListener(syncMotion);
  }

  // The last word of the wordmark changes language every few seconds: it slides up and fades out while the next one rises in.
  // "Hello" is lifted into its own group (at exactly the place it had), and each other language is one more group beside it.
  function wireGreetings(big, motion) {
    var NS = 'http://www.w3.org/2000/svg', svg = big.querySelector('svg'), text = svg.querySelector('text'), grad = svg.querySelector('linearGradient');
    var HELLO_AT = 7, LINE_Y = 219, BASE_SIZE = 240; // 'Hi and Hello': the H of Hello is the 8th character
    var GREETING_Y = LINE_Y - 32; // Leave room for script descenders above the footer's clipped edge.
    var groups = [], current = 0, timer = 0, visible = false, started = false, tween = 0;
    function mk(name, attrs) { var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }

    function setup() {
      if (started) return; started = true;
      var letters = Array.prototype.slice.call(text.querySelectorAll('.hh-fletter'));
      if (letters.length !== 'Hi and Hello'.length) return;
      var xStart = text.getStartPositionOfChar(0).x, xWord = text.getStartPositionOfChar(HELLO_AT).x, xEnd = text.getEndPositionOfChar(letters.length - 1).x;
      var slot = xEnd - xWord; if (!(slot > 40)) return;
      var tail = (parseFloat(grad.getAttribute('x2')) || 1200) - xEnd; // how far the colour runs on past the last letter

      // "Hello": same letters, same place, in a group of its own
      var helloText = mk('text', { x: xWord, y: LINE_Y, textLength: slot, lengthAdjust: 'spacingAndGlyphs', fill: text.getAttribute('fill') });
      helloText.setAttribute('xml:space', 'preserve');
      letters.slice(HELLO_AT).forEach(function (l) { helloText.appendChild(l); });
      text.setAttribute('textLength', xWord - xStart);
      var helloG = mk('g', { 'class': 'hh-fw is-on' }); helloG.appendChild(helloText); svg.appendChild(helloG);
      groups.push({ g: helloG, end: xEnd });

      // the other languages: one piece of text each, left edge where "Hello" starts, shrunk only if it would be wider than "Hello" was.
      // The letters of these scripts overlap a little where they join (the top bar of Devanagari and Bengali), which would show as brighter
      // seams under the see-through gradient. So the word is drawn as a flat white mask, and the gradient is painted through it.
      GREETINGS.slice(1).forEach(function (gr, n) {
        var t = mk('text', { x: xWord, y: GREETING_Y, fill: '#fff', lang: gr.lang });
        t.style.fontFamily = '"' + gr.font + '","HH Inter",sans-serif'; t.style.letterSpacing = '0'; t.style.fontSize = (BASE_SIZE * gr.size) + 'px';
        var u = mk('tspan', { 'class': 'hh-fletter hh-fwunit', y: GREETING_Y }); u.textContent = gr.word; t.appendChild(u);
        var g = mk('g', { 'class': 'hh-fw' }); g.appendChild(t); svg.appendChild(g);
        var w = t.getBBox().width;
        if (w > slot) { t.style.fontSize = (BASE_SIZE * gr.size * slot / w) + 'px'; w = t.getBBox().width; }
        var b = t.getBBox(); u.hhBox = { x: b.x, y: b.y, width: b.width, height: b.height };
        var id = 'hh-footer-word-' + n, X = -100, Y = -250, WD = 1400, HT = 800;
        var mask = mk('mask', { id: id, maskUnits: 'userSpaceOnUse', x: X, y: Y, width: WD, height: HT });
        mask.appendChild(t); g.appendChild(mask);
        g.appendChild(mk('rect', { x: X, y: Y, width: WD, height: HT, fill: text.getAttribute('fill'), mask: 'url(#' + id + ')' }));
        groups.push({ g: g, end: xWord + w });
      });
      groups.forEach(function (o) { o.end += tail; });
      if (big.hhRefreshLetters) big.hhRefreshLetters();
      if (visible) schedule();
    }

    function fitGradient(to) {
      var from = parseFloat(grad.getAttribute('x2')); cancelAnimationFrame(tween);
      if (motion.matches || !isFinite(from)) { grad.setAttribute('x2', to); return; }
      var t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, (now - t0) / 800), e = 1 - Math.pow(1 - k, 3);
        grad.setAttribute('x2', (from + (to - from) * e).toFixed(2));
        if (k < 1) tween = requestAnimationFrame(step);
      })(t0);
    }
    function show(i) {
      if (i === current || !groups[i]) return;
      var out = groups[current].g, into = groups[i];
      out.classList.remove('is-on'); out.classList.add('is-out');
      into.g.classList.add('is-on'); fitGradient(into.end);
      setTimeout(function () { // park the old word below, ready for its next turn (no animation for that jump)
        out.style.transition = 'none'; out.classList.remove('is-out'); void out.getBoundingClientRect(); out.style.transition = '';
      }, 1000);
      current = i;
    }
    function schedule() { clearTimeout(timer); if (visible && groups.length) timer = setTimeout(function () { show((current + 1) % groups.length); schedule(); }, GREETING_EVERY); }

    if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) schedule(); else clearTimeout(timer); }).observe(big);
    else visible = true;
    // wait until the footer is on the page and the fonts are in: the letter positions are measured from the real glyphs
    var fonts = GREETINGS.filter(function (g) { return g.font; }).map(function (g) { return document.fonts.load('700 100px "' + g.font + '"', g.word); });
    var tries = 0;
    (function ready() {
      if (!big.isConnected || !(svg.getBoundingClientRect().width > 0)) { if (++tries < 200) setTimeout(ready, 100); return; }
      Promise.all([document.fonts.ready].concat(fonts)).then(setup, setup);
    })();
  }

  // "Install app": the app (a PWA) lives on its own host, and a web app can only be installed from the host it belongs to, so this
  // button can't install anything itself. It explains and sends the visitor to /install on the app host, which does the real install.
  function openInstall(opener) {
    if (document.getElementById('hh-imodal')) return;
    var href = (window.hhApp || function (p) { return p; })('/install');
    var root = document.createElement('div'); root.id = 'hh-imodal'; root.className = 'hh-imodal';
    root.innerHTML =
      '<div class="hh-imodal-backdrop" data-close></div>' +
      '<div class="hh-imodal-card" role="dialog" aria-modal="true" aria-labelledby="hh-imodal-title">' +
        '<button type="button" class="hh-imodal-x" data-close aria-label="Close">' + svg('close', 18) + '</button>' +
        '<h2 id="hh-imodal-title">Install the Hi &amp; Hello app</h2>' +
        '<p>Use Hi &amp; Hello in its own window, straight from your desktop or home screen. The app lives at <strong>app.hiandhello.ai</strong>, so the install happens there.</p>' +
        '<ul>' +
          '<li><strong>Computer:</strong> Chrome and Edge show an Install button.</li>' +
          '<li><strong>Android:</strong> Chrome offers Install app or Add to Home screen.</li>' +
          '<li><strong>iPhone and iPad:</strong> open it in Safari, tap Share, then Add to Home Screen.</li>' +
        '</ul>' +
        '<div class="hh-imodal-actions"><a class="hh-imodal-go" href="' + href + '">Continue to the app</a><button type="button" class="hh-imodal-no" data-close>Not now</button></div>' +
      '</div>';
    function close() {
      document.removeEventListener('keydown', onKey, true); root.remove();
      document.documentElement.classList.remove('hh-imodal-open');
      if (opener && opener.focus) opener.focus();
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = root.querySelectorAll('a[href],button'); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    root.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    document.documentElement.classList.add('hh-imodal-open');
    root.querySelector('.hh-imodal-go').focus();
  }

  // on other pages (pricing, contact sales) the same footer is drawn into <div id="hh-site-footer">; its section links then go to the landing page
  function build(abs) {
    var f = document.createElement('footer'); f.className = 'hh-footer'; f.setAttribute('data-hh-footer', '');
    var inner = document.createElement('div'); inner.className = 'hh-fi';
    inner.innerHTML =
      '<div class="hh-fmain">' +
        '<div class="hh-fbrand">' +
          '<a class="hh-flogo" href="/" aria-label="Hi &amp; Hello home"><img class="hh-flogo-wordmark" src="/brand/hi-hello-logo-footer.png" alt="Hi &amp; Hello" width="155" height="42"><img class="hh-flogo-symbol" src="/brand/hi-hello-logo-nav.png?v=1" alt="" aria-hidden="true" width="155" height="42"></a>' +
          '<p class="hh-ftag"><strong>AI That Interacts. AI That Executes.</strong><span>An interaction platform connecting conversations, context and authorized business actions.</span></p>' +
          '<div class="hh-fnews">' +
            '<h3>Get product updates</h3>' +
            '<p>Join our updates for new features, use cases and AI innovation, once a week.</p>' +
            '<form class="hh-fform" novalidate>' +
              '<label class="hh-fin"><span class="hh-fmail">' + svg('mail', 16) + '</span><input type="email" name="email" placeholder="Enter your email" autocomplete="email" aria-label="Email address" aria-describedby="hh-fnote"></label>' +
              '<button type="submit">Subscribe ' + svg('arrow', 16) + '</button>' +
            '</form>' +
            '<p class="hh-fnote" id="hh-fnote" role="status">By subscribing, you agree to receive our weekly email updates.</p>' +
          '</div>' +
        '</div>' +
        '<nav class="hh-fcols" aria-label="Footer"></nav>' +
      '</div>' +
      '<hr>' +
      '<div class="hh-fbot"><span>© 2026 INTIME IT Services Pvt. Ltd. All rights reserved.</span>' +
        '<span class="hh-fbot-r"><button type="button" class="hh-finstall" aria-haspopup="dialog">' + svg('install', 14) + ' Install app</button>' +
        '<button type="button" class="hh-fup">Back to top ' + svg('up', 14) + '</button></span></div>';
    var nav = inner.querySelector('.hh-fcols');
    COLS.forEach(function (col) {
      var d = document.createElement('div'); d.className = 'hh-fcol';
      var h = document.createElement('h3'); h.textContent = col[0]; d.appendChild(h);
      var ul = document.createElement('ul');
      col[1].forEach(function (it) { var li = document.createElement('li'); li.appendChild(linkEl(it, abs)); ul.appendChild(li); });
      d.appendChild(ul); nav.appendChild(d);
    });
    var conn = document.createElement('div'); conn.className = 'hh-fcol hh-fcol-connect';
    var ch = document.createElement('h3'); ch.textContent = 'Connect'; conn.appendChild(ch);
    var cul = document.createElement('ul');
    cul.appendChild(connectRow('mail', CONTACT.email, 'mailto:' + CONTACT.email));
    cul.appendChild(connectRow('phone', CONTACT.phone, 'tel:' + CONTACT.tel));
    SOCIAL.forEach(function (sc) { cul.appendChild(connectRow(sc.icon, sc.name, sc.url, true)); });
    conn.appendChild(cul); nav.appendChild(conn);
    wireSubscribe(inner.querySelector('.hh-fform'), inner.querySelector('.hh-fnote'));
    inner.querySelector('.hh-fup').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: smooth() }); });
    inner.querySelector('.hh-finstall').addEventListener('click', function (e) { openInstall(e.currentTarget); });
    f.appendChild(inner);
    // the big "Hi and Hello" wordmark along the bottom (decorative)
    var big = document.createElement('div'); big.className = 'hh-fbig'; big.setAttribute('aria-hidden', 'true');
    // Keep the original Inter typeface and fit every letter within the padded viewBox.
    big.innerHTML = '<svg viewBox="0 0 1200 255" focusable="false" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="hh-footer-wordmark-colors" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1200" y2="0">' +
        '<stop class="hh-fcolor-blue" offset="0" stop-color="#4669eb" stop-opacity=".72"/>' +
        '<stop class="hh-fcolor-middle" offset=".5" stop-color="#bdd6e6" stop-opacity=".43"/>' +
        '<stop class="hh-fcolor-green" offset="1" stop-color="#28ef8c" stop-opacity=".72"/>' +
      '</linearGradient></defs>' +
      '<g><text x="16" y="219" textLength="1148" lengthAdjust="spacingAndGlyphs" xml:space="preserve" fill="url(#hh-footer-wordmark-colors)">' +
      'Hi and Hello'.split('').map(function (letter) { return '<tspan class="hh-fletter" y="219">' + letter + '</tspan>'; }).join('') +
      '</text></g></svg>';
    f.appendChild(big);
    // The gradient stays anchored while CSS animates its colours in place.
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    wireWordmarkWobble(big, motion);
    wireGreetings(big, motion);
    return f;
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
