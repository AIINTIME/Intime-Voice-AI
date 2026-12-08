/* "Talk with Tara": the hero animation plus a real browser voice session (hi-hello-voice-session.js, slug "ola").
   The phone callback ("Get a Call from Tara", hi-hello-india-only.js) and the carousel demos keep their own handlers. */
(function () {
  'use strict';
  if (window.__hhOlaPreview) return;
  window.__hhOlaPreview = true;
  var NS = 'http://www.w3.org/2000/svg';
  var BUTTON = 'section[data-track-section="hero"] .hx-btn-primary[data-hx-call="talk"]';
  var assetPromise = null, model = null, loading = false, generation = 0;
  var icons = {
    mute: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
    unmute: '<path d="M9 5v7a3 3 0 0 0 5 2M15 9V5a3 3 0 0 0-5-2M5 10v2a7 7 0 0 0 12 5M19 10v2m-7 7v3m-4 0h8M3 3l18 18"/>',
    end: '<path d="M3 15v-4c4-5 14-5 18 0v4h-5v-3a11 11 0 0 0-8 0v3H3Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    resume: '<path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke="none"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'; }
  function reduced() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function source() {
    if (!assetPromise) {
      var img = document.querySelector('section[data-track-section="hero"] .hx-visual img');
      if (!img) return Promise.reject(new Error('Hero not ready'));
      assetPromise = fetch(img.src, { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw new Error('Artwork unavailable'); return r.text(); }).catch(function (e) { assetPromise = null; throw e; });
    }
    return assetPromise;
  }
  function svgNode(name, attrs) {
    var node = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }
  function namespace(svg) {
    var ids = {};
    svg.querySelectorAll('[id]').forEach(function (el) { var old = el.id; ids[old] = 'hx-ola-' + old; el.id = ids[old]; });
    svg.querySelectorAll('*').forEach(function (el) {
      Array.from(el.attributes).forEach(function (attr) {
        var value = attr.value.replace(/url\(#([\w-]+)\)/g, function (_, id) { return 'url(#' + (ids[id] || id) + ')'; });
        if (value.charAt(0) === '#' && ids[value.slice(1)]) value = '#' + ids[value.slice(1)];
        if (value !== attr.value) el.setAttribute(attr.name, value);
      });
      if (el.localName === 'style') el.textContent = el.textContent.replace(/#([a-zA-Z][\w-]*)/g, function (match, id) { return ids[id] ? '#' + ids[id] : match; });
    });
  }
  function pose(node) {
    var value = node.getAttribute('transform');
    var t = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(value);
    var r = /rotate\(([-\d.]+)\)/.exec(value);
    return { original: value, x: Number(t[1]), y: Number(t[2]), angle: r ? Number(r[1]) : 0, scale: 1 };
  }
  function transformPose(node, from, to, p) {
    if (!p) { node.setAttribute('transform', from.original); return; }
    function mix(a, b) { return (a + (b - a) * p).toFixed(3); }
    node.setAttribute('transform', 'translate(' + mix(from.x, to.x) + ' ' + mix(from.y, to.y) + ') rotate(' + mix(from.angle, to.angle) + ') scale(' + mix(from.scale, to.scale) + ')');
  }
  function sceneDetails(svg) {
    var group = svgNode('g', { 'class': 'hx-ola-scene-details', opacity: '0' });
    var rings = svgNode('g', { 'class': 'hx-ola-ripples', fill: 'none', stroke: '#fff', 'stroke-width': '1.4' });
    [210, 250, 290, 330].forEach(function (r, i) {
      rings.appendChild(svgNode('circle', { cx: '0', cy: '0', r: r, opacity: String(.52 - i * .08), style: '--ripple-delay:' + (-i * .65) + 's' }));
    });
    group.appendChild(rings);
    var gradient = svgNode('linearGradient', { id: 'hx-ola-side-colors', x1: '-330', y1: '0', x2: '330', y2: '0', gradientUnits: 'userSpaceOnUse' });
    ['#70e8a2', '#89f6bf', '#43cfff'].forEach(function (color, i) { gradient.appendChild(svgNode('stop', { offset: String(i / 2), 'stop-color': color })); });
    svg.querySelector('defs').appendChild(gradient);
    var waves = svgNode('g', { 'class': 'hx-ola-side-waves', fill: 'url(#hx-ola-side-colors)' });
    [5, 10, 18, 29, 42, 56, 40, 28, 18, 10].forEach(function (h, i) {
      [-1, 1].forEach(function (sign) {
        waves.appendChild(svgNode('rect', { x: String(sign * (350 - i * 12) - 3), y: String(-h / 2), width: '6', height: String(h), rx: '3', opacity: String(.55 + Math.min(i, 9 - i) * .09), style: '--wave-delay:' + (-i * .13) + 's' }));
      });
    });
    group.appendChild(waves);
    svg.insertBefore(group, svg.querySelector('.hx-assembly-shadow'));
    return group;
  }
  function panelTint(svg, panel, index) {
    var colors = [['#c9f8ff', '#56c8ff'], ['#b5fff1', '#bcff9a'], ['#99f0d9', '#b1ff79']][index];
    var id = 'hx-ola-pane-tint-' + index;
    var gradient = svgNode('linearGradient', { id: id, x1: '0', y1: '0', x2: '1', y2: '1' });
    colors.forEach(function (color, i) { gradient.appendChild(svgNode('stop', { offset: String(i), 'stop-color': color })); });
    svg.querySelector('defs').appendChild(gradient);
    var base = panel.querySelector('rect'), tint = base.cloneNode(false);
    tint.setAttribute('fill', 'url(#' + id + ')'); tint.setAttribute('opacity', '0');
    panel.insertBefore(tint, base.nextSibling);
    return tint;
  }
  function controls() {
    var region = document.createElement('div');
    region.className = 'hx-ola-controls'; region.id = 'hx-ola-controls'; region.hidden = true;
    region.setAttribute('role', 'group'); region.setAttribute('aria-label', 'Tara agent preview controls');
    region.innerHTML = '<div class="hx-ola-control-row">' +
      '<button type="button" class="hx-ola-control" data-ola-action="mute" aria-pressed="false"><span class="hx-ola-control-icon">' + icon('mute') + '</span><span class="hx-ola-control-label">Mute</span></button>' +
      '<button type="button" class="hx-ola-control hx-ola-end" data-ola-action="end" aria-label="End preview and restore H"><span class="hx-ola-control-icon">' + icon('end') + '</span><span class="hx-ola-control-label">End Call</span></button>' +
      '<button type="button" class="hx-ola-control" data-ola-action="pause" aria-pressed="false"><span class="hx-ola-control-icon">' + icon('pause') + '</span><span class="hx-ola-control-label">Pause</span></button></div>' +
      '<p class="hx-ola-status" role="status" aria-live="polite" aria-atomic="true">Interactive preview</p>';
    return region;
  }
  /* ---------- docked call bar ---------- */
  // While a call preview is running and its controls have scrolled out of view, the agent follows the visitor as a compact call bar in
  // the bottom-right corner (avatar, name, Mute / End / Pause). It drives the same call state as the controls in the hero.
  function dockElement() {
    var bars = [10, 19, 27, 34, 27, 19, 10].map(function (h, i) {
      return '<rect x="' + (1.4 + i * 5.8).toFixed(1) + '" y="' + ((34 - h) / 2) + '" width="3.4" height="' + h + '" rx="1.7" style="animation-delay:' + (i * 90) + 'ms"/>';
    }).join('');
    var el = document.createElement('div');
    el.className = 'hx-ola-dock';
    el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Tara call controls'); el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span class="hx-ola-dock-avatar" aria-hidden="true"><svg viewBox="0 0 41 34" fill="#fff">' + bars + '</svg></span>' +
      '<span class="hx-ola-dock-text"><strong>Tara</strong><span class="hx-ola-dock-sub">AI Voice Agent</span></span>' +
      '<span class="hx-ola-dock-sep" aria-hidden="true"></span>' +
      '<button type="button" class="hx-ola-dock-btn" data-ola-action="mute" aria-pressed="false" aria-label="Mute">' + icon('mute') + '</button>' +
      '<button type="button" class="hx-ola-dock-btn hx-ola-dock-end" data-ola-action="end" aria-label="End call">' + icon('end') + '</button>' +
      '<button type="button" class="hx-ola-dock-btn" data-ola-action="pause" aria-pressed="false" aria-label="Pause">' + icon('pause') + '</button>';
    document.body.appendChild(el);   // on <body>: the hero's layout containment would otherwise pin a fixed element inside the hero
    return el;
  }
  function updateDock(m) {
    var on = m.state === 'active' && m.away;
    m.dock.classList.toggle('is-on', on);
    m.dock.setAttribute('aria-hidden', String(!on));
  }
  function createModel(text, visual) {
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid artwork');
    var svg = document.importNode(doc.documentElement, true);
    namespace(svg);
    svg.classList.add('hx-ola-art'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    var path = svg.querySelector('#hx-ola-h'), wave = svg.querySelector('#hx-ola-hWave');
    if (!path || !wave) throw new Error('Artwork shape unavailable');
    wave.classList.add('hx-ola-wave');
    var host = wave.parentElement.parentElement;
    var hostPose = pose(host), waveTransform = wave.getAttribute('transform');
    var details = sceneDetails(svg);
    var panels = ['left', 'mint', 'top', 'front'].map(function (name, i) {
      var node = svg.querySelector('.hx-pane-' + name + ' > g');
      return { node: node, from: pose(node), tint: i < 3 ? panelTint(svg, node, i) : null };
    });
    var body = host.querySelector('g[filter]');
    var surface = svg.querySelector('.hx-pane-front > g'); surface.classList.add('hx-ola-pane-surface');
    var filter = svgNode('filter', { id: 'hx-ola-liquid-goo', x: '-350', y: '-250', width: '800', height: '850', filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
    filter.appendChild(svgNode('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '6.5', result: 'blur' }));
    filter.appendChild(svgNode('feColorMatrix', { in: 'blur', type: 'matrix', values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7', result: 'goo' }));
    filter.appendChild(svgNode('feComposite', { in: 'SourceGraphic', in2: 'goo', operator: 'atop' }));
    svg.querySelector('defs').appendChild(filter);
    var rim = svgNode('g', { 'class': 'hx-ola-orb-rim', opacity: '0', fill: 'none' });
    rim.appendChild(svgNode('circle', { cx: '-8', cy: '3', r: '132', stroke: '#ffffff', 'stroke-width': '8' }));
    rim.appendChild(svgNode('circle', { cx: '-8', cy: '3', r: '128.5', stroke: '#ddfff1', 'stroke-width': '1.5' }));
    host.insertBefore(rim, body);
    var liquid = svgNode('g', { 'class': 'hx-ola-liquid' });
    body.parentNode.insertBefore(liquid, body); liquid.appendChild(body);
    // The three buttons are made of water that appears RIGHT WHERE THE BUTTONS ARE (not travelling from the orb): one droplet forms in
    // the middle of the row, stretches sideways and splits into the left and right drops, while the middle one swells into the End Call
    // pill. They live in a layer of their own at the root of the artwork, placed in the H's final frame (see layout) so they stay locked
    // to the real buttons however the H is still moving, with their own goo filter so touching drops merge like liquid. Each one takes on
    // its button's colour ("skins") as it swells, so the real button can fade in on top without a visible swap.
    var dropGoo = filter.cloneNode(true); dropGoo.setAttribute('id', 'hx-ola-drop-goo');
    svg.querySelector('defs').appendChild(dropGoo);
    var dropFill = svgNode('linearGradient', { id: 'hx-ola-drop-fill', gradientUnits: 'userSpaceOnUse' });
    [['0', '#0074fb'], ['.42', '#00a3b2'], ['.68', '#00c04c'], ['1', '#e6ed00']].forEach(function (s) {
      dropFill.appendChild(svgNode('stop', { offset: s[0], 'stop-color': s[1] }));
    });
    svg.querySelector('defs').appendChild(dropFill);
    var dropLiquid = svgNode('g', { 'class': 'hx-ola-drops' });
    svg.appendChild(dropLiquid);
    var drops = [0, 1, 2].map(function () {
      var drop = svgNode('path', { fill: 'url(#hx-ola-drop-fill)', opacity: '0' });
      dropLiquid.appendChild(drop); return drop;
    });
    var skins = ['#f6fbff', '#f75a68', '#f6fbff'].map(function (color) {
      var skin = svgNode('path', { fill: color, opacity: '0' });
      dropLiquid.appendChild(skin); return skin;
    });
    var ui = controls(), dock = dockElement();
    visual.appendChild(svg); visual.appendChild(ui);
    visual.querySelector('img').style.display = 'none';
    var original = path.getAttribute('d'), length = path.getTotalLength(), points = [];
    for (var i = 0; i < 160; i++) { var p = path.getPointAtLength(i * length / 160); points.push({ x: p.x, y: p.y }); }
    var area = points.reduce(function (sum, p, i) { var q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
    var m = { visual: visual, svg: svg, path: path, original: original, points: points, direction: area >= 0 ? 1 : -1,
      angle: Math.atan2(points[0].y - 3, points[0].x + 8), host: host, liquid: liquid, drops: drops, skins: skins, dropLiquid: dropLiquid, dropGoo: dropGoo, dropFill: dropFill, ui: ui,
      progress: 0, state: 'idle', radius: 128, targets: [], raf: 0, muted: false, paused: false, trigger: null,
      hostPose: hostPose, wave: wave, waveTransform: waveTransform, panels: panels, details: details, rim: rim,
      diamond: svg.querySelector('.hx-pane-top'), goo: filter, dock: dock, away: false };
    function onControl(e) {
      var button = e.target.closest('[data-ola-action]'); if (!button) return;
      var action = button.getAttribute('data-ola-action');
      if (action === 'end') end(m);
      else if (m.state === 'active') {
        if (action === 'mute') m.muted = !m.muted; else m.paused = !m.paused;
        if (m.voice) { if (action === 'mute') m.voice.mute(m.muted); else m.voice.pause(m.paused); }
        sync(m);
      }
    }
    ui.addEventListener('click', onControl); dock.addEventListener('click', onControl);   // the corner bar works exactly like the hero controls
    if (window.IntersectionObserver) {
      // Dock the agent once its controls are mostly scrolled out of view; bring it back when they return (the gap stops flicker).
      new IntersectionObserver(function (entries) {
        var ratio = entries[entries.length - 1].intersectionRatio;
        if (ratio < .35) m.away = true; else if (ratio > .6) m.away = false;
        updateDock(m);
      }, { threshold: [0, .1, .2, .3, .35, .4, .5, .6, .7, 1] }).observe(ui);
    }
    return m;
  }
  function layout(m) {
    var box = m.svg.getBoundingClientRect(), scale = box.width / 820;
    m.radius = Math.max(128, 56 / Math.max(.2, scale));
    m.sceneScale = m.radius / 128; m.centerX = 410; m.centerY = 260 * m.sceneScale;
    var controlsTop = (m.centerY + 210 * m.sceneScale) * scale;
    if (window.matchMedia('(min-width:901px)').matches) {
      var benefits = m.visual.closest('.hx-wrap').querySelector('.hx-benefits').getBoundingClientRect();
      var maxTop = benefits.top - m.visual.getBoundingClientRect().top - m.ui.offsetHeight - 12;
      var shift = Math.min(0, maxTop - controlsTop);
      controlsTop += shift; m.centerY += shift / scale;
    }
    m.hostTarget = { x: m.centerX + 8, y: m.centerY - 3, angle: 0, scale: 1 };
    var arrangements = [[-16, 7, -6, 1.05], [13, 0, 6, .94], [0, 0, 45, .78], [0, 0, 0, .86]];
    m.panels.forEach(function (panel, i) {
      var a = arrangements[i];
      panel.to = { x: m.centerX + a[0] * m.sceneScale, y: m.centerY + a[1] * m.sceneScale, angle: a[2], scale: a[3] * m.sceneScale };
    });
    m.visual.style.setProperty('--hx-ola-controls-left', (m.centerX * scale) + 'px');
    m.visual.style.setProperty('--hx-ola-controls-top', controlsTop + 'px');
    var rootMatrix = m.svg.getScreenCTM();
    var inverse = new DOMMatrix([rootMatrix.a, rootMatrix.b, rootMatrix.c, rootMatrix.d, rootMatrix.e, rootMatrix.f]).translate(m.hostTarget.x, m.hostTarget.y).inverse();
    // Where each droplet has to end up: the round icon for Mute / Pause, the whole wide pill for End Call (width x height in svg units).
    m.targets = Array.from(m.ui.querySelectorAll('[data-ola-action]'), function (btn) {
      var rect = (btn.classList.contains('hx-ola-end') ? btn : btn.querySelector('.hx-ola-control-icon')).getBoundingClientRect();
      var p = new DOMPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).matrixTransform(inverse);
      return { x: p.x, y: p.y, w: rect.width / scale, h: rect.height / scale };
    });
    // The droplet layer uses the H's final frame, so a point there is exactly where the real buttons were measured above.
    m.dropLiquid.setAttribute('transform', 'translate(' + m.hostTarget.x + ' ' + m.hostTarget.y + ')');
    // Size the transient goo filters: one around the orb, one around the button row (and run the droplets' colours across that row).
    m.goo.setAttribute('x', String(-m.radius - 40)); m.goo.setAttribute('y', String(-m.radius - 40));
    m.goo.setAttribute('width', String(2 * m.radius + 80)); m.goo.setAttribute('height', String(2 * m.radius + 80));
    var rowL = Infinity, rowR = -Infinity, rowT = Infinity, rowB = -Infinity;
    m.targets.forEach(function (p) {
      rowL = Math.min(rowL, p.x - p.w / 2); rowR = Math.max(rowR, p.x + p.w / 2);
      rowT = Math.min(rowT, p.y - p.h / 2); rowB = Math.max(rowB, p.y + p.h / 2);
    });
    m.dropGoo.setAttribute('x', String(rowL - 60)); m.dropGoo.setAttribute('y', String(rowT - 60));
    m.dropGoo.setAttribute('width', String(rowR - rowL + 120)); m.dropGoo.setAttribute('height', String(rowB - rowT + 120));
    m.dropFill.setAttribute('x1', String(rowL)); m.dropFill.setAttribute('x2', String(rowR));
    m.dropFill.setAttribute('y1', String((rowT + rowB) / 2)); m.dropFill.setAttribute('y2', String((rowT + rowB) / 2));
    m.visual.style.setProperty('--hx-ola-active-height', Math.max(box.height, controlsTop + m.ui.offsetHeight + 14) + 'px');
  }
  function circlePath(r) { return 'M' + (-8 - r) + ' 3a' + r + ' ' + r + ' 0 1 0 ' + (2 * r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2 * r) + ' 0Z'; }
  function ease(t) { return t * t * (3 - 2 * t); }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function easeOutBack(t) { var c = 1.1; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  // A rounded bar (stadium) of length w and thickness h, centred on (cx, cy) and turned by ang radians; a circle when w == h.
  function stadium(cx, cy, ang, w, h) {
    var ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux, ht = h / 2, s = Math.max(0, w / 2 - ht);
    function pt(a, b) { return (cx + ux * a + nx * b).toFixed(2) + ' ' + (cy + uy * a + ny * b).toFixed(2); }
    var r = ht.toFixed(2) + ' ' + ht.toFixed(2) + ' 0 0 0 ';
    return 'M' + pt(-s, ht) + 'L' + pt(s, ht) + 'A' + r + pt(s, -ht) + 'L' + pt(-s, -ht) + 'A' + r + pt(-s, ht) + 'Z';
  }
  function paint(m, progress) {
    m.progress = progress;
    transformPose(m.host, m.hostPose, m.hostTarget, progress);
    m.panels.forEach(function (panel) {
      transformPose(panel.node, panel.from, panel.to, progress);
      if (panel.tint) panel.tint.setAttribute('opacity', String(progress * .48));
    });
    // Widen the rounded diamond behind the front pane while preserving the compact hero height.
    if (progress) m.diamond.setAttribute('transform', 'translate(' + m.centerX + ' ' + m.centerY + ') scale(' + (1 + .35 * progress) + ' ' + (1 + .15 * progress) + ') translate(' + (-m.centerX) + ' ' + (-m.centerY) + ')');
    else m.diamond.removeAttribute('transform');
    m.wave.setAttribute('transform', progress ? 'translate(-10 3) scale(' + (.76 + (1.3 * m.sceneScale - .76) * progress).toFixed(3) + ')' : m.waveTransform);
    m.details.setAttribute('transform', 'translate(' + m.centerX + ' ' + m.centerY + ') scale(' + m.sceneScale + ')');
    m.details.setAttribute('opacity', String(ease(progress)));
    m.rim.setAttribute('opacity', String(Math.max(0, (progress - .35) / .65)));
    var rims = m.rim.querySelectorAll('circle');
    rims[0].setAttribute('r', String(m.radius + 4 * m.sceneScale)); rims[0].setAttribute('stroke-width', String(8 * m.sceneScale));
    rims[1].setAttribute('r', String(m.radius + .5 * m.sceneScale)); rims[1].setAttribute('stroke-width', String(1.5 * m.sceneScale));
    if (progress === 0) m.path.setAttribute('d', m.original);
    else if (progress === 1) m.path.setAttribute('d', circlePath(m.radius));
    else {
      var wobble = Math.sin(Math.PI * progress) * Math.sin(progress * Math.PI * 3) * 3;
      var d = m.points.map(function (p, i) {
        var a = m.angle + m.direction * Math.PI * 2 * i / m.points.length;
        var r = m.radius + wobble * Math.sin(a * 3);
        var x = p.x + (-8 + Math.cos(a) * r - p.x) * progress;
        var y = p.y + (3 + Math.sin(a) * r - p.y) * progress;
        return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      }).join('') + 'Z';
      m.path.setAttribute('d', d);
    }
    // The three buttons are made of water that appears in place, in five beats (run backwards, they melt back into one drop and vanish):
    //   1. form    - a single droplet swells up in the middle of the button row, where the End Call button sits;
    //   2. stretch - the left and right parts are drawn out sideways from it, thinning into liquid bridges;
    //   3. pinch   - each bridge lets go of the middle and snaps up into a round drop at its button's spot;
    //   4. swell   - the drops widen into their buttons' shapes (round for Mute / Pause, the middle one into the wide End Call pill);
    //   5. hand-off - the real buttons fade in on top of the identical shapes.
    var born = clamp01((progress - .44) / .10);                 // the first droplet forms
    var u = clamp01((progress - .52) / .26);                    // the side drops are drawn out to their buttons
    var snap = ease(clamp01((u - .55) / .30));                  // pinch-off: each tail snaps up to its head
    var grow = clamp01((progress - .68) / .20);                 // swell into the button shapes
    var fade = clamp01((progress - .88) / .11);                 // real buttons fade in
    var dropAlpha = progress > 0 && progress < 1 ? 1 - clamp01((progress - .985) / .015) : 0;
    var home = m.targets[1];                                    // the middle of the row: the End Call pill
    m.drops.forEach(function (drop, i) {
      var t = m.targets[i]; if (!t || !home) return;
      var dx = t.x - home.x, dy = t.y - home.y, dist = Math.sqrt(dx * dx + dy * dy);
      var ux = dist ? dx / dist : 0, uy = dist ? dy / dist : 0;
      var head = dist * ease(u), tail = head * snap;                                // the tail stays at the middle until the pinch-off
      var len = head - tail;
      var size = Math.max(.01, (34 + (.78 * Math.min(t.w, t.h) - 34) * ease(u)) * easeOutBack(born));   // droplet size, popping into being
      var thick = size / Math.sqrt(1 + len / size);                                 // the further it is stretched, the thinner it gets
      var mid = (head + tail) / 2, g = easeOutBack(grow);
      var w = (len + thick) + (t.w - (len + thick)) * g, h = thick + (t.h - thick) * g;
      var ang = Math.atan2(uy, ux); if (ang > Math.PI / 2) ang -= Math.PI; else if (ang <= -Math.PI / 2) ang += Math.PI;
      var path = stadium(home.x + ux * mid, home.y + uy * mid, ang * (1 - clamp01(grow * 10)), w, h);   // level out as it becomes a button
      drop.setAttribute('d', path); drop.setAttribute('opacity', dropAlpha.toFixed(3));
      var skin = m.skins[i]; skin.setAttribute('d', path); skin.setAttribute('opacity', (dropAlpha * clamp01(grow * 3)).toFixed(3));
    });
    m.ui.style.opacity = String(fade);
    m.ui.style.transform = 'translateX(-50%)';
  }
  function sync(m) {
    m.visual.setAttribute('data-ola-muted', String(m.muted)); m.visual.setAttribute('data-ola-paused', String(m.paused));
    var mute = m.ui.querySelector('[data-ola-action="mute"]'), pause = m.ui.querySelector('[data-ola-action="pause"]');
    mute.setAttribute('aria-pressed', String(m.muted)); pause.setAttribute('aria-pressed', String(m.paused));
    mute.querySelector('.hx-ola-control-icon').innerHTML = icon(m.muted ? 'unmute' : 'mute');
    mute.querySelector('.hx-ola-control-label').textContent = m.muted ? 'Unmute' : 'Mute';
    pause.querySelector('.hx-ola-control-icon').innerHTML = icon(m.paused ? 'resume' : 'pause');
    pause.querySelector('.hx-ola-control-label').textContent = m.paused ? 'Resume' : 'Pause';
    mute.disabled = pause.disabled = m.state !== 'active';
    m.ui.querySelector('.hx-ola-status').textContent = m.state === 'merging' ? 'Restoring H…' : m.state === 'separating' ? 'Opening Tara preview…' : m.paused ? 'Call paused' : m.muted ? 'Microphone muted' : (m.voiceText || 'Connecting…');
    // Keep the corner call bar in step with the same state.
    var dm = m.dock.querySelector('[data-ola-action="mute"]'), dp = m.dock.querySelector('[data-ola-action="pause"]');
    dm.setAttribute('aria-pressed', String(m.muted)); dm.setAttribute('aria-label', m.muted ? 'Unmute' : 'Mute'); dm.innerHTML = icon(m.muted ? 'unmute' : 'mute');
    dp.setAttribute('aria-pressed', String(m.paused)); dp.setAttribute('aria-label', m.paused ? 'Resume' : 'Pause'); dp.innerHTML = icon(m.paused ? 'resume' : 'pause');
    dm.disabled = dp.disabled = m.state !== 'active';
    m.dock.setAttribute('data-ola-muted', String(m.muted)); m.dock.setAttribute('data-ola-paused', String(m.paused));
    m.dock.querySelector('.hx-ola-dock-sub').textContent = m.paused ? 'Paused' : m.muted ? 'Muted' : 'AI Voice Agent';
    updateDock(m);
  }
  function animate(m, target) {
    cancelAnimationFrame(m.raf);
    // Opening takes a little longer so the droplets can be seen stretching out and settling into buttons; closing is quicker.
    var from = m.progress, started = performance.now(), duration = reduced() ? 0 : (target ? 1800 : 1200) * Math.max(.35, Math.abs(target - from));
    if (duration) { m.liquid.setAttribute('filter', 'url(#hx-ola-liquid-goo)'); m.dropLiquid.setAttribute('filter', 'url(#hx-ola-drop-goo)'); }
    function frame(now) {
      if (!m.visual.isConnected) { m.state = 'idle'; updateDock(m); return; }
      var t = duration ? Math.min(1, (now - started) / duration) : 1;
      paint(m, from + (target - from) * ease(t));
      if (t < 1) { m.raf = requestAnimationFrame(frame); return; }
      paint(m, target); m.liquid.removeAttribute('filter'); m.dropLiquid.removeAttribute('filter');
      m.state = target ? 'active' : 'idle';
      if (m.trigger && m.trigger.isConnected) m.trigger.disabled = false;
      if (!target) {
        m.muted = false; m.paused = false;
        m.ui.hidden = true; m.visual.classList.remove('hx-ola-active', 'hx-ola-shifted'); m.visual.setAttribute('aria-hidden', 'true');
        if (m.trigger && m.trigger.isConnected) { m.trigger.setAttribute('aria-expanded', 'false'); m.trigger.querySelector('span').textContent = 'Talk with Tara'; m.trigger.focus({ preventScroll: true }); }
      }
      sync(m);
    }
    frame(started);
  }
  function open(m, trigger) {
    var note = trigger.closest('.hx-copy').querySelector('.hx-ola-error'); if (note) note.remove();
    m.trigger = trigger; m.muted = false; m.paused = false; m.state = 'separating';
    m.visual.removeAttribute('aria-hidden'); m.visual.classList.add('hx-ola-active', 'hx-ola-shifted'); m.ui.hidden = false;
    trigger.disabled = true; trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', m.ui.id); trigger.querySelector('span').textContent = 'End preview';
    layout(m); sync(m); animate(m, 1);
    startVoice(m, trigger);
  }
  // "Talk with Tara" is a real browser voice session with the LIVE-Hi&HelloSales agent (slug "ola" on the server), the same pipeline
  // as Agent Studio > Test Agent > Voice. The animation above is just its face: mute / pause / end drive the live call.
  function showNote(trigger, text) {
    var copy = trigger && trigger.closest && trigger.closest('.hx-copy'); if (!copy) return;
    var note = copy.querySelector('.hx-ola-error');
    if (!note) { note = document.createElement('p'); note.className = 'hx-ola-error'; note.setAttribute('role', 'status'); copy.appendChild(note); }
    note.textContent = text;
  }
  function startVoice(m, trigger) {
    m.voiceText = 'Connecting…';
    if (!window.hhVoice) { showNote(trigger, 'The voice demo is unavailable right now. Please try again later.'); end(m); return; }
    var mine = m.voice = window.hhVoice.start('ola', {
      status: function (text) { if (m.voice === mine) { m.voiceText = text; sync(m); } },
      ended: function () { if (m.voice === mine) { m.voice = null; end(m); } },
      error: function (text) { if (m.voice === mine) { m.voice = null; showNote(trigger, text); end(m); } }
    });
  }
  function end(m) {
    if (!m || m.state === 'idle' || m.state === 'merging') return;
    if (m.voice) { var v = m.voice; m.voice = null; v.end(); }
    m.state = 'merging'; if (m.trigger) m.trigger.disabled = true;
    m.visual.classList.remove('hx-ola-shifted'); // slide back to the resting spot while the H is restored
    sync(m); animate(m, 0);
  }
  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest(BUTTON); if (!button) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (loading) return;
    if (model && model.visual.isConnected && model.state !== 'idle') { end(model); return; }
    var visual = button.closest('.hx-wrap').querySelector('.hx-visual');
    if (model && model.visual === visual) { open(model, button); return; }
    var mine = ++generation; loading = true; button.disabled = true;
    source().then(function (text) {
      if (mine !== generation || !visual.isConnected) return;
      model = createModel(text, visual); open(model, button);
    }).catch(function (error) {
      console.warn('Tara preview could not open:', error);
      if (model && model.visual === visual) {
        cancelAnimationFrame(model.raf);
        if (model.hostTarget) paint(model, 0);
        model.state = 'idle'; model.ui.hidden = true;
        model.visual.classList.remove('hx-ola-active', 'hx-ola-shifted'); model.visual.setAttribute('aria-hidden', 'true');
        button.setAttribute('aria-expanded', 'false'); button.querySelector('span').textContent = 'Talk with Tara';
      }
      var copy = button.closest('.hx-copy');
      if (!copy.querySelector('.hx-ola-error')) { var note = document.createElement('p'); note.className = 'hx-ola-error'; note.setAttribute('role', 'status'); note.textContent = 'The preview is unavailable. Use the phone field to get a call from Tara.'; copy.appendChild(note); }
    }).finally(function () { loading = false; if (!model || model.visual !== visual || model.state === 'idle') button.disabled = false; });
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && model && model.state !== 'idle' && !document.querySelector('.hh-io-backdrop')) { e.preventDefault(); end(model); }
  });
  var resizeFrame = 0;
  window.addEventListener('resize', function () {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(function () { if (model && model.visual.isConnected && model.state !== 'idle') { layout(model); paint(model, model.progress); } });
  }, { passive: true });
  // Warm the already-public SVG only; the voice session (SDK, microphone, token request) starts on the click.
  function prime() {
    if (document.querySelector('section[data-track-section="hero"] .hx-visual img')) { source().catch(function () {}); return; }
    var observer = new MutationObserver(function () {
      if (document.querySelector('section[data-track-section="hero"] .hx-visual img')) { observer.disconnect(); source().catch(function () {}); }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prime); else prime();
})();
