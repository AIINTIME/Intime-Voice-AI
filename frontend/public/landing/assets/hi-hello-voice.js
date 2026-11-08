/* "Bringing Technology to Life" voice-platform section: replaces the "Best brands win with Hi & Hello" logo strip
   (hidden by hi-hello-voice.css). Built here and inserted where that strip was. */
(function () {
  if (window.__hhVoice) return;
  window.__hhVoice = true;

  // the agent cards come from "Mockup Data/landing/voice-agents.json" (served at /mockup-data/voice-agents)
  var AGENTS = [], START = 1;

  var I = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>'
  };

  // Compact audio waves frame the introduction above the agent cards.
  function introWave() {
    var heights = [5, 9, 18, 28, 22, 40, 21, 28, 12, 5, 3];
    var opacities = [0.3, 0.55, 0.85, 1, 0.8, 1, 0.8, 0.65, 0.5, 0.28, 0.16];
    return '<svg class="hhv-intro-wave" viewBox="0 0 110 44" aria-hidden="true" focusable="false">' + heights.map(function (h, i) {
      var x = 5 + i * 10;
      if (h <= 5) return '<circle cx="' + x + '" cy="22" r="' + (h / 2) + '" fill="currentColor" opacity="' + opacities[i] + '"/>';
      return '<rect x="' + (x - 2.5) + '" y="' + (22 - h / 2) + '" width="5" height="' + h + '" rx="2.5" fill="currentColor" opacity="' + opacities[i] + '"/>';
    }).join('') + '</svg>';
  }

  // soft flowing waves behind each card (tinted by the card's colour via CSS)
  var CARD_WAVES = '<svg class="hhv-cw" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="M0 190 C 70 150, 130 215, 210 175 C 290 135, 340 150, 400 100 L400 300 L0 300 Z" class="w1"/>' +
    '<path d="M0 230 C 80 200, 150 260, 230 225 C 310 190, 360 215, 400 180 L400 300 L0 300 Z" class="w2"/></svg>';

  function build() {
    var sec = document.createElement('section');
    sec.className = 'hhv';
    sec.setAttribute('data-hhv', '');
    sec.setAttribute('aria-labelledby', 'hhv-title');

    var cards = '', dots = '';
    AGENTS.forEach(function (a, i) {
      cards += '<div class="hhv-card ' + a.tone + '" data-i="' + i + '">' + CARD_WAVES +
        '<h3>' + a.name + '</h3>' +
        '<div class="hhv-info"><p>' + a.text + '</p>' +
        '<button type="button" class="hhv-play" data-slug="' + (a.slug || '') + '" data-name="' + a.name.replace(/"/g, '&quot;') + '" title="Talk to ' + a.name.replace(/"/g, '&quot;') + '" aria-label="Talk to ' + a.name.replace(/"/g, '&quot;') + ' (live voice demo)">' + I.play + '</button></div>' +
        '</div>';
      dots += '<button type="button" class="hhv-dot" data-i="' + i + '" aria-label="Show ' + a.name + '"></button>';
    });

    sec.innerHTML =
      '<div class="hhv-wrap">' +
      '<div class="hhv-top">' +
      '<div class="hhv-copy">' +
      '<p class="hhv-badge"><span class="hhv-badge-orb" aria-hidden="true"></span>Try Our AI Agents</p>' +
      '<h2 class="hhv-h" id="hhv-title">Turn Conversations<br/>Into <span class="hhv-accent">Real Outcomes<svg viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true"><path d="M2 11 C 80 2, 190 2, 298 6" fill="none" stroke="#4189f5" stroke-width="4" stroke-linecap="round"/></svg></span></h2>' +
      '</div>' +
      '<div class="hhv-side">' +
      '<p class="hhv-p">Build and deploy human-like AI voice agents for<br class="hhv-br"/> customer support, lead generation, bookings, and more \u2014<br class="hhv-br"/> with the power of <b class="hhv-blue">Hi &amp; Hello</b>.</p>' +
      '<div class="hhv-cta">' +
      '<a class="hhv-btn hhv-blue-btn" href="/contact-sales" data-hhv="contact">Talk to an Expert</a>' +
      '</div>' +
      '</div>' +
      '</div>' +

      '<p class="hhv-agents-intro">' + introWave() + '<span>Explore Ready-to-Use <strong>Voice Agents</strong> for Your Key Business Needs.</span>' + introWave() + '</p>' +
      '<div class="hhv-stage" tabindex="0" role="group" aria-roledescription="carousel" aria-label="Voice agents">' +
      '<button type="button" class="hhv-arrow hhv-prev" aria-label="Previous agent">' + I.left + '</button>' +
      cards +
      '<button type="button" class="hhv-arrow hhv-next" aria-label="Next agent">' + I.right + '</button>' +
      '</div>' +
      '<div class="hhv-foot">' +
      '<div class="hhv-dots" role="group" aria-label="Choose an agent">' + dots + '</div>' +
      '</div>' +
      '</div>';

    wire(sec);
    return sec;
  }

  /* ElevenLabs-style card backgrounds: a small WebGL shader per card. Domain-warped noise swirls five colours (the
     card's --b0..--b4 from the CSS) into each other, endlessly. Without WebGL the CSS blobs on the card stay in place. */
  var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
    'uniform vec2 r;uniform float t;uniform vec3 c0,c1,c2,c3,c4;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=p*1.9+vec2(5.2,1.3);a*=.5;}return v;}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;vec2 p=(uv-.5)*vec2(r.x/r.y,1.)*1.6;float s=t*.14;',
    ' vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));',
    ' vec2 w=vec2(fbm(p+2.*q+vec2(1.7,9.2)+s*1.3),fbm(p+2.*q+vec2(8.3,2.8)-s));',
    ' float f=fbm(p+2.2*w);',
    ' vec3 col=mix(c0,c1,smoothstep(.2,.8,f));',
    ' col=mix(col,c2,smoothstep(.35,.85,w.x)*.9);',
    ' col=mix(col,c3,smoothstep(.4,.9,q.y)*.8);',
    ' col=mix(col,c4,smoothstep(.55,1.,length(q))*.4);',
    ' gl_FragColor=vec4(col,1.);}'
  ].join('\n');

  function hexRgb(v) {
    v = String(v || '').trim().replace('#', '');
    if (v.length === 3) v = v.replace(/(.)/g, '$1$1');
    if (!/^[0-9a-f]{6}$/i.test(v)) return [.8, .8, .9];
    return [parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255];
  }
  function makeGL(card, seed) {
    var cv = document.createElement('canvas'); cv.className = 'hhv-gl'; cv.setAttribute('aria-hidden', 'true');
    var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    function sh(type, src) { var o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; }
    var vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG); if (!vs || !fs) return null;
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't');
    var w = 0, h = 0, coloured = false;
    // the card isn't in the page yet when this runs, so its colours are read on the first frame it is
    function colours() {
      var cs = getComputedStyle(card);
      ['--b0', '--b1', '--b2', '--b3', '--b4'].forEach(function (k, i) { var c = hexRgb(cs.getPropertyValue(k)); gl.uniform3f(gl.getUniformLocation(pr, 'c' + i), c[0], c[1], c[2]); });
      coloured = true;
    }
    card.insertBefore(cv, card.firstChild); card.classList.add('hhv-glon');
    return {
      card: card,
      draw: function (t) {
        if (!card.isConnected || !card.clientWidth) return;
        if (!coloured) colours();
        var cw = Math.max(2, Math.round(card.clientWidth / 2)), ch = Math.max(2, Math.round(card.clientHeight / 2)); // half-res: it is all soft colour anyway
        if (cw !== w || ch !== h) { w = cv.width = cw; h = cv.height = ch; gl.viewport(0, 0, w, h); }
        gl.uniform2f(uR, w, h); gl.uniform1f(uT, t + seed);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }
  function startGL(sec, cards) {
    var list = [];
    cards.forEach(function (c, i) { var g = makeGL(c, i * 7.3); if (g) list.push(g); });
    if (!list.length) return;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var t0 = performance.now(), raf = 0, on = true;
    function frame(now) {
      var t = (now - t0) / 1000;
      list.forEach(function (g) { if (/\bp[01]\b/.test(g.card.className)) g.draw(t); }); // only the cards you can see
      if (on && !reduce) raf = requestAnimationFrame(frame);
    }
    frame(performance.now());
    function sync(visible) { on = visible && !document.hidden; cancelAnimationFrame(raf); if (on && !reduce) raf = requestAnimationFrame(frame); }
    var vis = true;
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; sync(vis); }).observe(sec);
    document.addEventListener('visibilitychange', function () { sync(vis); });
    // a card that has just rotated in needs one frame straight away (when the loop is idle)
    sec.addEventListener('click', function () { if (reduce) setTimeout(function () { frame(performance.now()); }, 60); });
  }

  function wire(sec) {
    var cards = Array.prototype.slice.call(sec.querySelectorAll('.hhv-card'));
    var dots = Array.prototype.slice.call(sec.querySelectorAll('.hhv-dot'));
    var stage = sec.querySelector('.hhv-stage');
    var n = cards.length, active = START;

    function layout() {
      cards.forEach(function (c, i) {
        var off = ((i - active + 2 + n * 4) % n) - 2; // -2..2, circular
        var abs = Math.abs(off);
        c.className = 'hhv-card ' + AGENTS[i].tone + ' ' + (abs === 0 ? 'p0' : abs === 1 ? 'p1' : abs === 2 ? 'p2' : 'pn');
        c.style.setProperty('--sg', off === 0 ? 0 : off < 0 ? -1 : 1);
        c.setAttribute('aria-hidden', abs > 1 ? 'true' : 'false');
        c.setAttribute('aria-current', abs === 0 ? 'true' : 'false');
        if (abs === 0) { c.removeAttribute('role'); c.removeAttribute('tabindex'); c.removeAttribute('aria-label'); }
        else { c.setAttribute('role', 'button'); c.setAttribute('tabindex', abs > 1 ? '-1' : '0'); c.setAttribute('aria-label', 'Show ' + AGENTS[i].name); }
      });
      dots.forEach(function (d, i) { d.classList.toggle('is-on', i === active); d.setAttribute('aria-current', i === active ? 'true' : 'false'); });
    }
    function go(i) { active = ((i % n) + n) % n; layout(); }

    dots.forEach(function (d, i) { d.addEventListener('click', function () { go(i); }); });
    cards.forEach(function (c, i) {
      c.addEventListener('click', function (e) { if (e.target.closest('.hhv-play')) return; if (i !== active) go(i); });
      c.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && i !== active) { e.preventDefault(); go(i); } });
    });
    stage.addEventListener('keydown', function (e) {
      if (e.target !== stage) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(active - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(active + 1); }
    });
    // swipe
    var sx = null;
    stage.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') sx = e.clientX; });
    stage.addEventListener('pointerup', function (e) {
      if (sx === null) return; var dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 40) go(active + (dx < 0 ? 1 : -1));
    });
    stage.addEventListener('pointercancel', function () { sx = null; });
    layout();

    startGL(sec, cards);
    sec.querySelector('.hhv-prev').addEventListener('click', function () { go(active - 1); });
    sec.querySelector('.hhv-next').addEventListener('click', function () { go(active + 1); });
  }

  // place it right after the (hidden) logo strip, and put it back if the page's own code re-renders around it
  var sec = null, tries = 0;
  function owned(el) { return Object.keys(el).some(function (k) { return k.indexOf('__react') === 0; }); }
  function place() {
    var strip = document.querySelector('section[data-track-view="logo_strip"]');
    if (!strip || !strip.parentNode) return false;
    if (!sec && !owned(strip) && tries < 80) return false; // wait until the page's own code has started up
    if (!sec) sec = build();
    if (sec.parentNode !== strip.parentNode || sec.previousElementSibling !== strip) strip.parentNode.insertBefore(sec, strip.nextSibling);
    return true;
  }
  function keep() {
    var pend = false;
    new MutationObserver(function () {
      if (pend) return; pend = true;
      requestAnimationFrame(function () { pend = false; place(); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  function poll() {
    if (place()) { keep(); return; }
    if (++tries < 300) setTimeout(poll, 100);
  }
  function start() { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll(); }
  fetch('/mockup-data/voice-agents', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { AGENTS = d.agents; START = d.start || 0; start(); })
    .catch(function () { document.documentElement.classList.add('hhv-failed'); }); // data unavailable: leave the original strip visible
})();
