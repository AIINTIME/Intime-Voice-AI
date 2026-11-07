/* "INDUSTRY SOLUTIONS" section, inserted directly below the Channels ("One agent. Every channel.") card.
   Every element animates in on scroll; the isometric scene on the right changes (and animates) per industry. */
(function () {
  var tries = 0;
  var NS = 'http://www.w3.org/2000/svg';

  function svgIcon(inner, cls) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = inner;
    return s;
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function idx(node, i, j) { node.style.setProperty('--i', i); node.style.setProperty('--j', j === undefined ? i : j); return node; }

  var ICONS = {
    manufacturing: '<path d="M3 20h18M5 20V9l5 3V9l5 3V5h4v15"/>',
    realestate: '<path d="M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>',
    healthcare: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    education: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>',
    retail: '<path d="M3 4h2l2.5 11h10L20 7H6.5"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
    finance: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'
  };
  var I = {
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-width="2.4"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    chart: '<rect x="3" y="12" width="4" height="8" rx="1"/><rect x="10" y="7" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="17" rx="1"/>',
    userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 7.5v6M16 10.5h6"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    sync: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/><path d="M19 20c0 1.4-2 2-5 2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" stroke-width="2"/>',
    book: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="17" rx="2.5"/><path d="M9 4.5h6v3H9zM8.5 14l2.5 2.5 4.5-5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
    box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
    badge: '<path d="M12 3l2.4 1.8 3-.2 1 2.8 2.4 1.8-.9 2.9.9 2.9-2.4 1.8-1 2.8-3-.2L12 21l-2.4-1.8-3 .2-1-2.8-2.4-1.8.9-2.9-.9-2.9 2.4-1.8 1-2.8 3 .2z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    userCheck: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6 1.5 0 2.8.4 3.9 1.1"/><path d="M15 17.5l2.2 2.2 4-4.4"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7M8.5 6C13 6 13 12 15.5 12"/>',
    audit: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.5-4.5M8.5 11l1.7 1.7 3-3.4"/>'
  };
  // four tile icons per industry, in the same order as the tile labels
  var TILE_ICONS = {
    manufacturing: [I.chat, I.layers, I.check, I.chart],
    realestate: [I.userPlus, I.sliders, I.pin, I.sync],
    healthcare: [I.user, I.shield, I.calendar, I.headset],
    education: [I.help, I.book, I.clock, I.clipboard],
    retail: [I.mail, I.box, I.truck, I.badge],
    finance: [I.userCheck, I.file, I.flow, I.audit]
  };

  var DATA = [
    { key: 'healthcare', pill: 'Healthcare', tag: 'Healthcare operations',
      title: 'An AI patient-service coordinator.',
      text: 'Answer routine service questions from approved sources, coordinate appointments and send reminders. Medical advice and emergencies remain with qualified professionals.',
      tiles: ['Patient enquiry', 'Approved guidance', 'Appointment', 'Human escalation'] },
    { key: 'manufacturing', pill: 'Manufacturing', tag: 'Manufacturing & distribution',
      title: 'An AI assistant for orders and receivables.',
      text: 'Retrieve permitted order and invoice information, coordinate customer follow-ups, capture responses and keep the appropriate team informed.',
      tiles: ['Customer enquiry', 'ERP context', 'Approved next step', 'Tracked outcome'] },
    { key: 'realestate', pill: 'Real estate', tag: 'Real estate',
      title: 'An AI property sales advisor.',
      text: 'Qualify buyer enquiries, use approved project information, organize site visits and synchronize permitted CRM updates.',
      tiles: ['Lead arrives', 'Buyer preferences', 'Schedule site visit', 'CRM follow-up'] },
    { key: 'education', pill: 'Education', tag: 'Education & admissions',
      title: 'An AI admissions counsellor.',
      text: 'Answer course and admissions questions, speak in supported languages, capture interest and coordinate human counselling.',
      tiles: ['Prospect enquiry', 'Programme facts', 'Counselling slot', 'CRM update'] },
    { key: 'retail', pill: 'Retail', tag: 'Retail & e-commerce',
      title: 'An AI shopping and support assistant.',
      text: 'Respond to product enquiries through approved channels, retrieve permitted order information and coordinate support or order follow-ups.',
      tiles: ['Message', 'Product context', 'Order status', 'Resolution'] },
    { key: 'finance', pill: 'Financial services', tag: 'Financial services',
      title: 'An AI service and reminder coordinator.',
      text: 'Handle identity-verified routine requests, capture authorized customer responses, maintain auditability and escalate sensitive cases.',
      tiles: ['Verified enquiry', 'Permitted record', 'Approved workflow', 'Audit & review'] }
  ];

  /* ---------- isometric scene builder ---------- */
  var OX = 260, OY = 224, KC = 0.9, KS = 0.45;
  function P(x, y, z) { return [OX + (x - y) * KC, OY + (x + y) * KS - z]; }
  function pts(a) { return a.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
  function poly(a, fill, extra) { return '<polygon points="' + pts(a) + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  var C = {
    blue: { t: '#eaf2ff', l: '#8db3ff', r: '#5b8df3' },
    deep: { t: '#cfe0ff', l: '#6f9bf7', r: '#3f74ea' },
    pale: { t: '#f7faff', l: '#cfe0ff', r: '#aac6fc' },
    belt: { t: '#7fa6f8', l: '#5b8df3', r: '#3f74ea' },
    tan:  { t: '#f8dfb4', l: '#e9b86e', r: '#c8914a' },
    green:{ t: '#e5f4ea', l: '#b9ddc6', r: '#8cc3a1' }
  };
  function box(x, y, z, w, d, h, c, extra) {
    var z1 = z + h;
    return poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x, y + d, z1)], c.l) +
           poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x + w, y, z1)], c.r) +
           poly([P(x, y, z1), P(x + w, y, z1), P(x + w, y + d, z1), P(x, y + d, z1)], c.t, extra);
  }
  function winL(Y, x1, x2, z1, z2, fill) { return poly([P(x1, Y, z1), P(x2, Y, z1), P(x2, Y, z2), P(x1, Y, z2)], fill); }
  function winR(X, y1, y2, z1, z2, fill) { return poly([P(X, y1, z1), P(X, y2, z1), P(X, y2, z2), P(X, y1, z2)], fill); }
  function pop(i, inner, cls) { return '<g class="hhi-pop' + (cls ? ' ' + cls : '') + '" style="--i:' + i + '">' + inner + '</g>'; }
  function circ(cx, cy, r, fill, extra) { return '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r + '" fill="' + fill + '"' + (extra || '') + '/>'; }

  // floating bar-chart card (top-left of every scene)
  function chartCard(i) {
    var bars = '';
    [[18, 24], [42, 36], [66, 48], [90, 58]].forEach(function (b, k) {
      bars += '<rect class="hhi-bar" style="animation-delay:' + (k * 0.25) + 's" x="' + b[0] + '" y="' + (74 - b[1]) + '" width="14" height="' + b[1] + '" rx="3" fill="' + ['#8db3ff', '#5b8df3', '#2f66e6', '#6f9bf7'][k] + '"/>';
    });
    return pop(i, '<g transform="translate(46 22)"><g class="hhi-float"><rect width="122" height="86" rx="13" fill="#fff" fill-opacity=".92" stroke="#d3e3ff"/>' + bars + '</g></g>');
  }

  function sceneManufacturing() {
    var s = '';
    // conveyor + moving cartons
    s += pop(1, box(-62, 24, 0, 134, 26, 10, C.belt) + box(-62, 24, 10, 134, 4, 4, C.deep) + box(-62, 46, 10, 134, 4, 4, C.deep));
    [0, 1.6].forEach(function (d) {
      var o = P(-52, 31, 14);
      s += '<g transform="translate(' + o[0].toFixed(1) + ' ' + o[1].toFixed(1) + ')"><g class="hhi-belt" style="animation-delay:' + d + 's">' +
        poly([[0, 0], [16, 7], [0, 14], [-16, 7]], C.tan.t, ' transform="translate(0 -14)"') +
        poly([[-16, -7], [0, 0], [0, 14], [-16, 7]], C.tan.l) + poly([[0, 0], [16, -7], [16, 7], [0, 14]], C.tan.r) +
        '</g></g>';
    });
    // annex + main hall
    s += pop(2, box(-96, -62, 0, 74, 56, 34, C.pale) + winL(-6, -86, -34, 8, 22, '#7fa6f8'));
    s += pop(3, box(-16, -84, 0, 106, 86, 54, C.blue) +
      winL(2, -2, 42, 0, 34, '#2f66e6') + winL(2, 50, 78, 20, 40, '#8db3ff') +
      winR(90, -70, -50, 22, 40, '#8db3ff') + winR(90, -42, -22, 22, 40, '#8db3ff'));
    // sawtooth roof
    s += pop(4, box(-6, -76, 54, 36, 70, 20, C.deep) + box(36, -76, 54, 36, 70, 20, C.blue) + box(78, -76, 54, 10, 70, 20, C.deep));
    // chimneys + smoke
    s += pop(5, box(56, -84, 74, 13, 13, 72, C.deep) + box(74, -84, 74, 13, 13, 100, C.blue));
    var t1 = P(62.5, -77.5, 146), t2 = P(80.5, -77.5, 174);
    [[t1, 0], [t1, 1.4], [t2, 0.7], [t2, 2.1]].forEach(function (q) {
      s += '<circle class="hhi-smoke" style="animation-delay:' + q[1] + 's" cx="' + q[0][0].toFixed(1) + '" cy="' + q[0][1].toFixed(1) + '" r="7" fill="#fff" fill-opacity=".85"/>';
    });
    // robotic arm
    var b = P(-84, 20, 16);
    s += pop(6, box(-92, 12, 0, 16, 16, 16, C.deep) +
      '<g transform="translate(' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + ')"><g class="hhi-arm">' +
      '<line x1="0" y1="0" x2="14" y2="-34" stroke="#5b8df3" stroke-width="9" stroke-linecap="round"/>' +
      '<line x1="14" y1="-34" x2="52" y2="-30" stroke="#3f74ea" stroke-width="8" stroke-linecap="round"/>' +
      '<circle cx="14" cy="-34" r="7" fill="#cfe0ff" stroke="#5b8df3" stroke-width="2"/>' +
      '<rect x="48" y="-26" width="12" height="14" rx="3" fill="#2f66e6"/></g></g>');
    s += chartCard(7);
    return s;
  }

  function sceneRealEstate() {
    var s = '';
    s += pop(1, box(-70, -58, 0, 72, 62, 52, C.pale) + winL(4, -60, -44, 10, 26, '#8db3ff') + winL(4, -34, -18, 10, 26, '#8db3ff') + winL(4, -8, 8, 10, 26, '#8db3ff'));
    s += pop(2, box(22, -80, 0, 56, 56, 128, C.blue));
    var tw = '';
    for (var z = 14; z < 120; z += 22) { tw += winL(-24, 30, 44, z, z + 12, '#cfe0ff') + winL(-24, 52, 68, z, z + 12, '#8db3ff') + winR(78, -72, -58, z, z + 12, '#a9c6fb') + winR(78, -48, -34, z, z + 12, '#cfe0ff'); }
    s += pop(3, tw);
    // house
    var hx = -26, hy = 18, hw = 64, hd = 44, hh = 34;
    var z1 = hh, ridge = P(hx, hy + hd / 2, z1 + 26), ridge2 = P(hx + hw, hy + hd / 2, z1 + 26);
    s += pop(4, box(hx, hy, 0, hw, hd, hh, C.pale) + winL(hy + hd, hx + 8, hx + 26, 8, 24, '#7fa6f8') + winL(hy + hd, hx + 38, hx + 54, 0, 22, '#3f74ea') +
      poly([P(hx - 4, hy + hd + 4, z1), P(hx + hw + 4, hy + hd + 4, z1), ridge2, ridge], '#5b8df3') +
      poly([P(hx + hw + 4, hy + hd + 4, z1), P(hx + hw + 4, hy - 2, z1), ridge2], '#3f74ea'));
    // tree
    var tr = P(70, 26, 0);
    s += pop(5, '<rect x="' + (tr[0] - 3) + '" y="' + (tr[1] - 22) + '" width="6" height="22" rx="2" fill="#6f9bf7"/>' + circ(tr[0], tr[1] - 34, 17, '#9fc0ff') + circ(tr[0] - 9, tr[1] - 26, 11, '#7fa6f8'));
    // floating location pin
    s += pop(6, '<g transform="translate(70 30)"><g class="hhi-float"><rect x="-6" y="-6" width="108" height="86" rx="13" fill="#fff" fill-opacity=".92" stroke="#d3e3ff"/>' +
      '<path d="M48 18c-14 0-24 10-24 23 0 17 24 34 24 34s24-17 24-34c0-13-10-23-24-23z" fill="#2f66e6"/><circle cx="48" cy="40" r="9" fill="#fff"/></g></g>');
    return s;
  }

  function tree(x, y, big) {
    var t = P(x, y, 0), r = big ? 19 : 15;
    return '<rect x="' + (t[0] - 3) + '" y="' + (t[1] - r - 12) + '" width="6" height="' + (r + 12) + '" rx="2" fill="#7aa58b"/>' +
      circ(t[0], t[1] - r - 16, r, '#8fcaa8') + circ(t[0] - r * .55, t[1] - r - 6, r * .65, '#6fb48a') + circ(t[0] + r * .6, t[1] - r - 10, r * .6, '#a6d8bb');
  }
  function planter(x, y) { return box(x, y, 0, 26, 18, 12, C.pale); }
  function sceneHealthcare() {
    /* Layered, animated clinic illustration: the building is the base image; the calendar, patient card,
       trees, bushes, sign and lobby are separate cut-outs (assets/hh-hc-*.webp) animated with CSS (.hc-*). */
    var L = {"treeL": [36.49, 176.63, 54.25, 82.49], "bushL": [22.84, 228.67, 31.73, 29.51], "treeR": [450.84, 203.28, 49.81, 52.98], "bushR1": [381.99, 227.4, 38.71, 32.36], "bushR2": [417.52, 222.64, 32.68, 35.53], "cal": [346.14, 35.45, 131.67, 119.93], "calchk": [410.23, 99.85, 20.94, 21.57], "card": [77.1, 194.4, 154.83, 98.35], "cardpulse": [180.84, 243.89, 35.85, 33.95], "avatar": [93.59, 208.36, 38.39, 38.39], "cross": [277.93, 123.02, 33.63, 41.24], "lobby": [280.78, 189.32, 64.09, 75.19], "base": [0.0, 18.0, 520.0, 304.58]};
    function im(n, cls) { var b = L[n]; return '<image' + (cls ? ' class="' + cls + '"' : '') + ' href="/assets/hh-hc-' + n + '.webp?v=1" x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '"/>'; }
    function ping(cx, cy, r, d) { return '<circle class="hc-ping" cx="' + cx + '" cy="' + cy + '" r="' + r + '" style="animation-delay:' + d + 's"/>'; }
    function plus(x, y, sc, d, dur) { return '<g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')"><path class="hc-plus" style="animation-delay:' + d + 's;animation-duration:' + dur + 's" d="M-1.2 -4h2.4v2.8h2.8v2.4h-2.8v2.8h-2.4v-2.8h-2.8v-2.4h2.8z"/></g>'; }
    function shine(n, d) { var b = L[n]; return '<g mask="url(#hc-m-' + n + ')"><rect class="hc-shine" x="' + (b[0] - 60) + '" y="' + (b[1] - 4) + '" width="46" height="' + (b[3] + 8) + '" fill="url(#hc-sh)" style="animation-delay:' + d + 's;--hcw:' + (b[2] + 70) + 'px"/></g>'; }
    var s = '<defs>' +
      '<linearGradient id="hc-sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<mask id="hc-m-card" maskUnits="userSpaceOnUse">' + im('card') + '</mask><mask id="hc-m-cal" maskUnits="userSpaceOnUse">' + im('cal') + '</mask></defs>';
    var cx = L.cross[0] + L.cross[2] / 2, cy = L.cross[1] + L.cross[3] / 2;
    // platform ripples + the building (base image)
    s += pop(0, '<ellipse class="hc-ripple" cx="260" cy="270" rx="236" ry="36"/><ellipse class="hc-ripple r2" cx="260" cy="270" rx="236" ry="36"/>');
    s += pop(1, im('base'));
    // lobby: warm light breathes
    s += pop(2, im('lobby', 'hc-lobby'));
    // trees and bushes sway / breathe from their roots
    s += pop(3, '<g class="hc-sway hc-sway1">' + im('treeL') + '</g><g class="hc-breathe" style="animation-delay:-1.2s">' + im('bushL') + '</g>');
    s += pop(4, '<g class="hc-breathe" style="animation-delay:-2.4s">' + im('bushR1') + '</g><g class="hc-breathe" style="animation-delay:-.4s">' + im('bushR2') + '</g><g class="hc-sway hc-sway2">' + im('treeR') + '</g>');
    // clinic sign: the cross pulses and glows
    s += pop(5, '<g class="hc-cross">' + im('cross') + '</g>');
    // floating "+" particles
    s += pop(6, plus(cx - 6, 150, 1.5, 0, 5) + plus(cx + 70, 140, 1.1, 1.6, 6) + plus(cx + 150, 150, 1.3, 3.1, 5.6) + plus(cx - 70, 160, 1, 2.2, 6.4) + plus(cx + 215, 165, 1.2, 0.9, 5.2));
    // calendar: floats, shines, the booked day pulses and pings
    var chk = L.calchk, chx = chk[0] + chk[2] / 2, chy = chk[1] + chk[3] / 2;
    s += pop(7, '<g class="hc-float"><g class="hc-cal">' + im('cal') + shine('cal', 0.4) +
      ping(chx, chy, 9, 0) + ping(chx, chy, 9, 1.2) + '<g class="hc-beat">' + im('calchk') + '</g></g></g>');
    // patient card: floats (other phase), shines, avatar and heartbeat tile pulse
    var cp = L.cardpulse, cpx = cp[0] + cp[2] / 2, cpy = cp[1] + cp[3] / 2, av = L.avatar, avx = av[0] + av[2] / 2, avy = av[1] + av[3] / 2;
    s += pop(8, '<g class="hc-float hc-float2"><g>' + im('card') + shine('card', 1.6) +
      '<g class="hc-avatar">' + im('avatar') + '</g>' + ping(avx, avy, 17, .6) +
      ping(cpx, cpy, 13, 0) + '<g class="hc-heart">' + im('cardpulse') + '</g></g></g>');
    return s;
  }

  function sceneEducation() {
    var s = '';
    s += pop(1, box(-86, -66, 0, 150, 80, 20, C.pale) + box(-70, -58, 20, 118, 64, 40, C.blue));
    var cols = '';
    for (var x = -62; x < 40; x += 22) { cols += box(x, 8, 20, 9, 8, 40, C.pale); }
    s += pop(2, cols);
    // pediment
    var Y = 16;
    s += pop(3, poly([P(-76, Y, 60), P(58, Y, 60), P(-9, Y, 86)], '#8db3ff') + poly([P(-60, Y, 62), P(42, Y, 62), P(-9, Y, 80)], '#cfe0ff') + box(-76, -52, 60, 134, 68, 4, C.deep));
    // steps + door
    s += pop(4, box(-40, 16, 0, 62, 16, 6, C.pale) + box(-32, 16, 6, 46, 10, 6, C.pale) + winL(8, -22, -4, 20, 42, '#2f66e6'));
    // clock tower
    s += pop(5, box(34, -58, 60, 24, 24, 38, C.deep) + winL(-34, 40, 52, 70, 86, '#eaf2ff'));
    // graduation cap
    s += pop(6, '<g transform="translate(64 26)"><g class="hhi-float"><rect x="-8" y="-6" width="124" height="90" rx="13" fill="#fff" fill-opacity=".92" stroke="#d3e3ff"/>' +
      '<polygon points="54,18 98,38 54,58 10,38" fill="#2f66e6"/><path d="M28 46v16c0 6 12 12 26 12s26-6 26-12V46l-26 12z" fill="#5b8df3"/><line x1="94" y1="40" x2="94" y2="64" stroke="#2f66e6" stroke-width="3" stroke-linecap="round"/></g></g>');
    return s;
  }

  function sceneRetail() {
    var s = '';
    s += pop(1, box(-70, -58, 0, 134, 78, 52, C.blue));
    s += pop(2, winL(20, -56, -10, 6, 34, '#cfe0ff') + winL(20, 6, 52, 6, 34, '#cfe0ff') + winL(20, -6, 4, 0, 30, '#2f66e6'));
    // awning stripes
    var aw = '', n = 8, wI = 134 / n;
    for (var i = 0; i < n; i++) {
      var x0 = -70 + i * wI, x1 = x0 + wI;
      aw += poly([P(x0, 20, 40), P(x1, 20, 40), P(x1, 34, 28), P(x0, 34, 28)], i % 2 ? '#eaf2ff' : '#2f66e6');
    }
    s += pop(3, aw);
    s += pop(4, box(-70, -58, 52, 134, 78, 5, C.deep));
    // crates + sign post
    s += pop(5, box(-110, 18, 0, 26, 26, 22, C.tan) + box(-104, 26, 22, 20, 20, 16, C.tan));
    s += pop(6, '<g transform="translate(60 26)"><g class="hhi-float"><rect x="-6" y="-6" width="114" height="90" rx="13" fill="#fff" fill-opacity=".92" stroke="#d3e3ff"/>' +
      '<g transform="translate(24 12) scale(2.4)" fill="none" stroke="#2f66e6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.5 11h10L20 7H6.5"/><circle cx="9" cy="19" r="1.4" fill="#2f66e6"/><circle cx="17" cy="19" r="1.4" fill="#2f66e6"/></g></g></g>');
    return s;
  }

  function sceneFinance() {
    var s = '';
    s += pop(1, box(-70, -60, 0, 140, 80, 12, C.pale) + box(-62, -52, 12, 124, 64, 8, C.blue));
    var cols = '';
    for (var x = -54; x < 52; x += 22) { cols += box(x, 6, 20, 10, 9, 44, C.pale); }
    s += pop(2, cols);
    s += pop(3, box(-70, -60, 64, 140, 80, 12, C.deep) + poly([P(-70, 20, 76), P(70, 20, 76), P(0, 20, 108)], '#8db3ff') + poly([P(-54, 20, 78), P(54, 20, 78), P(0, 20, 102)], '#cfe0ff'));
    // coin stacks
    function coins(cx, cy, n, delay) {
      var g = '';
      for (var k = 0; k < n; k++) {
        var y = cy - k * 9;
        g += '<ellipse cx="' + cx + '" cy="' + (y + 6) + '" rx="26" ry="11" fill="#5b8df3"/><rect x="' + (cx - 26) + '" y="' + y + '" width="52" height="6" fill="#5b8df3"/>' +
             '<ellipse cx="' + cx + '" cy="' + y + '" rx="26" ry="11" fill="#cfe0ff" stroke="#8db3ff"/><ellipse cx="' + cx + '" cy="' + y + '" rx="14" ry="5.5" fill="none" stroke="#8db3ff"/>';
      }
      return '<g class="hhi-coin" style="animation-delay:' + delay + 's">' + g + '</g>';
    }
    var c1 = P(-96, 40, 0), c2 = P(-62, 62, 0);
    s += pop(4, coins(c1[0], c1[1], 5, 0));
    s += pop(5, coins(c2[0], c2[1], 3, 0.6));
    s += pop(6, '<g transform="translate(56 26)"><g class="hhi-float"><rect x="-6" y="-6" width="118" height="90" rx="13" fill="#fff" fill-opacity=".92" stroke="#d3e3ff"/>' +
      '<circle cx="53" cy="39" r="27" fill="#2f66e6"/><text x="53" y="50" text-anchor="middle" font-size="32" font-weight="700" fill="#fff" font-family="inherit">₹</text></g></g>');
    return s;
  }

  function buildArt() {
    var scenes = [sceneHealthcare, sceneManufacturing, sceneRealEstate, sceneEducation, sceneRetail, sceneFinance]; // same order as DATA
    var out = '<svg viewBox="0 0 520 330" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="hhi-pt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6f9ff"/><stop offset="1" stop-color="#c8dbff"/></linearGradient>' +
      '<linearGradient id="hhi-ps" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd3fe"/><stop offset="1" stop-color="#93b5f8"/></linearGradient></defs>' +
      '<ellipse class="hhi-ring" cx="260" cy="224" rx="235" ry="85" fill="none" stroke="#8db3ff" stroke-width="2"/>' +
      '<g class="hhi-plat"><path d="M25,224 L25,244 A235,85 0 0 0 495,244 L495,224 Z" fill="url(#hhi-ps)"/>' +
      '<ellipse cx="260" cy="224" rx="235" ry="85" fill="url(#hhi-pt)"/><ellipse cx="260" cy="224" rx="200" ry="72" fill="none" stroke="#fff" stroke-opacity=".7"/></g>';
    scenes.forEach(function (fn, k) { out += '<g class="hhi-scene' + (k === 0 ? ' hhi-act' : '') + '" data-k="' + k + '">' + fn() + '</g>'; });
    return out + '</svg>';
  }

  function build(anchor) {
    if (document.querySelector('.hhi')) return;
    var sec = document.createElement('section');
    sec.className = 'hhi';
    sec.setAttribute('data-track-view', 'industry_solutions');
    var wrap = el('div', 'hhi-wrap');

    var art = el('div', 'hhi-art');
    art.innerHTML = buildArt();
    var scenes = art.querySelectorAll('.hhi-scene');

    wrap.appendChild(idx(el('p', 'hhi-eyebrow hhi-r', 'Industry solutions'), 0));
    var h = el('h2', 'hhi-h');
    var words = [['Built', 0], ['around', 0], ['your', 1], ['industry’s', 1], ['workflow.', 1]];
    words.forEach(function (w, k) {
      var sp = el('span', 'hhi-w' + (w[1] ? ' hhi-blue' : ''), w[0]);
      idx(sp, 1 + k);
      h.appendChild(sp);
      if (k < words.length - 1) h.appendChild(document.createTextNode(' '));
    });
    wrap.appendChild(h);
    wrap.appendChild(idx(el('p', 'hhi-sub hhi-r', 'The same core platform can support different industries by changing the agent’s role, approved knowledge, integrations and action permissions.'), 7));

    wrap.appendChild(art);
    var pills = el('div', 'hhi-pills');
    pills.setAttribute('role', 'tablist');
    pills.setAttribute('aria-label', 'Industries');
    wrap.appendChild(pills);

    var panel = idx(el('div', 'hhi-panel hhi-r'), 9);
    panel.setAttribute('role', 'tabpanel');
    var left = el('div', 'hhi-left');
    var tag = idx(el('span', 'hhi-tag'), 11, 0); tag.setAttribute('data-a', '');
    var title = idx(el('h3', 'hhi-title'), 12, 1); title.setAttribute('data-a', '');
    var text = idx(el('p', 'hhi-text'), 13, 2); text.setAttribute('data-a', '');
    left.appendChild(tag); left.appendChild(title); left.appendChild(text);
    var tiles = el('div', 'hhi-tiles');
    var tileIcons = [], tileLabels = [0, 1, 2, 3].map(function (k) {
      var t = idx(el('div', 'hhi-tile'), 12 + k, 1 + k); t.setAttribute('data-a', 'pop');
      var b = el('span', 'hhi-tile-ic'), sv = svgIcon(''); b.appendChild(sv); tileIcons.push(sv);
      var l = el('span', 'hhi-tile-l');
      t.appendChild(b); t.appendChild(l); tiles.appendChild(t);
      return l;
    });
    panel.appendChild(left); panel.appendChild(el('span', 'hhi-div')); panel.appendChild(tiles);
    wrap.appendChild(panel);
    sec.appendChild(wrap);

    var btns = DATA.map(function (d, i) {
      var b = idx(el('button', 'hhi-pill hhi-r'), 8 + i * 0.5);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.appendChild(svgIcon(ICONS[d.key]));
      b.appendChild(document.createTextNode(d.pill));
      b.addEventListener('click', function () { show(i, true); });
      pills.appendChild(b);
      return b;
    });

    var cur = -1, swapTimer = null;
    function fill(i) {
      var d = DATA[i];
      tag.textContent = d.tag;
      title.textContent = d.title;
      text.textContent = d.text;
      tileLabels.forEach(function (l, k) { l.textContent = d.tiles[k]; });
      tileIcons.forEach(function (sv, k) { sv.innerHTML = TILE_ICONS[d.key][k]; });
    }
    function show(i, animate) {
      if (i === cur) return;
      cur = i;
      btns.forEach(function (b, k) { b.classList.toggle('hhi-on', k === i); b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      Array.prototype.forEach.call(scenes, function (g, k) { g.classList.toggle('hhi-act', k === i); }); art.classList.toggle('hhi-hc', DATA[i].key === 'healthcare');
      clearTimeout(swapTimer);
      if (!animate) { fill(i); return; }
      panel.classList.add('hhi-swap');
      swapTimer = setTimeout(function () { fill(i); panel.classList.remove('hhi-swap'); }, 190);
    }
    show(0, false);

    anchor.parentNode.insertBefore(sec, anchor.nextSibling);

    // Every industry card is as tall as the tallest one, so switching tabs never changes its size.
    // Measured with each tab's text in place; redone when the width changes or the font finishes loading.
    function equalize() {
      var keep = cur, tallest = 0;
      panel.style.minHeight = '';
      DATA.forEach(function (d, i) { fill(i); tallest = Math.max(tallest, panel.offsetHeight); });
      fill(keep);
      panel.style.minHeight = tallest + 'px';
    }
    // Fit the whole section (heading to card) inside the window: on shorter windows the illustration shrinks to the
    // room that is left, and is dropped when there is no room for even a small one. The stacked mobile layout just scrolls.
    var ART_RATIO = 520 / 330, ART_MIN = 96, eyebrow = wrap.querySelector('.hhi-eyebrow');
    function fit() {
      art.style.width = ''; art.style.display = '';
      if (window.innerWidth < 900) return;
      var hdr = document.querySelector('header');
      var avail = window.innerHeight - (hdr ? hdr.getBoundingClientRect().bottom : 0) - 28; // below the navbar, minus a little air
      var natural = art.offsetHeight;
      var rest = panel.offsetTop + panel.offsetHeight - eyebrow.offsetTop - natural;       // everything except the illustration
      var room = avail - rest;
      if (room >= natural) return;
      if (room < ART_MIN) { art.style.display = 'none'; return; }
      art.style.width = Math.round(room * ART_RATIO) + 'px';
    }
    function layout() { equalize(); fit(); }

    var eqTimer = null, eqWidth = window.innerWidth;
    window.addEventListener('resize', function () {
      clearTimeout(eqTimer);
      eqTimer = setTimeout(function () {
        if (window.innerWidth !== eqWidth) { eqWidth = window.innerWidth; equalize(); } // a height-only change doesn't reflow the card
        fit();
      }, 120);
    });
    layout();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

    // scroll-in reveal (everything staggers in once the section is on screen)
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function reveal() { sec.classList.add('hhi-in'); setTimeout(function () { sec.classList.add('hhi-ready'); }, 1900); }
    if (reduce || !('IntersectionObserver' in window)) { reveal(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { reveal(); io.disconnect(); }
    }, { threshold: 0.12 });
    io.observe(sec);
  }

  function poll() {
    var sec = document.querySelector('section[data-track-view="omnichannel_banner"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
