/* Additional platform showcase. Keeps the existing Try Our AI Agents section and its demo handlers intact. */
(function () {
  'use strict';
  if (window.__hhAgentsPlatform) return;
  window.__hhAgentsPlatform = true;

  var ICONS = {
    play: '<path d="m9 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',
    sales: '<path d="M13 17V9"/><path d="M18 17V5"/><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-3"/>',
    receptionist: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    order: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
    support: '<path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/>',
    collections: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    box: '<path d="m12 2 10 5v10l-10 5-10-5V7l10-5Zm0 10v10M2 7l10 5 10-5M7 4.5l10 5V14"/>',
    chat: '<path d="M21 11.5a9 9 0 0 1-9 9 11 11 0 0 1-4-.8L3 21l1.3-5a9 9 0 1 1 16.7-4.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01" stroke-width="3"/>',
    assistant: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/><path d="m20 2 .6 1.4L22 4l-1.4.6L20 6l-.6-1.4L18 4l1.4-.6L20 2Z"/>',
    interviewer: '<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h3m2 3 2 2 4-4"/>',
    safety: '<path d="M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7l-9-4Z"/><path d="m8 12 3 3 5-6"/>',
    healthcare: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M12 9v6m-3-3h6"/>',
    realestate: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z"/><path d="M9 21v-8h6v8"/>',
    cars: '<path d="m5 7 2-4h10l2 4 2 3v8H3v-8l2-3Zm0 0h14M3 12h18M6 18v3m12-3v3M6 15h1m10 0h1"/>',
    government: '<path d="m2 9 10-6 10 6H2Zm2 12h16M6 9v9m6-9v9m6-9v9M3 18h18"/>',
    // "By Industry" cards: one icon per industry, named by the "icon" field in agents-platform.json
    education: '<path d="M21.42 10.92a1 1 0 0 0-.02-1.84l-8.57-3.9a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
    retail: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    banking: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    logistics: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    hospitality: '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/>',
    agriculture: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    // "By Industry" tab: a tall office block with a lower building on each side
    building: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/>',
    // "By Language": the translate symbol (a character on one side, a letter A on the other)
    language: '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
    // call controls (the same shapes as the controls in the top hero)
    unmute: '<path d="M9 5v7a3 3 0 0 0 5 2M15 9V5a3 3 0 0 0-5-2M5 10v2a7 7 0 0 0 12 5M19 10v2m-7 7v3m-4 0h8M3 3l18 18"/>',
    end: '<path d="M3 15v-4c4-5 14-5 18 0v4h-5v-3a11 11 0 0 0-8 0v3H3Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    resume: '<path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke="none"/>',
    more: '<circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.box) + '</svg>';
  }
  function esc(value) {
    return String(value || '').replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function wave(large) {
    var heights = [3,4,5,9,16,11,25,38,21,34,52,28,39,23,16,24,13,9,12,6,4,3];
    return '<svg class="hha-wave' + (large ? ' hha-wave-large' : '') + '" viewBox="0 0 220 64" fill="currentColor" aria-hidden="true">' + heights.map(function (h, i) {
      return '<rect style="--i:' + i + '" x="' + (i * 10 + 2) + '" y="' + (32 - h / 2) + '" width="5" height="' + h + '" rx="2.5" opacity="' + (Math.min(1, .24 + Math.min(i, 21 - i) * .1)) + '"/>';
    }).join('') + '</svg>';
  }
  function voiceIcon() {
    return '<svg class="hha-wave" viewBox="0 0 38 34" fill="currentColor" aria-hidden="true">' + [6, 16, 26, 17, 32, 15, 6].map(function (h, i) {
      return '<rect x="' + (i * 5 + 2) + '" y="' + ((34 - h) / 2) + '" width="3" height="' + h + '" rx="1.5"/>';
    }).join('') + '</svg>';
  }
  // Only the introduction orb has a waveform; card orbs stay clear like the reference.
  function orb(inner) {
    return '<span class="hha-orb" aria-hidden="true">' + (inner === undefined ? orbWave() : inner) + '</span>';
  }
  function orbWave() {
    return '<svg class="hha-orb-wave" viewBox="0 0 100 90" fill="currentColor">' + [14, 30, 48, 76, 48, 30, 14].map(function (h, i) {
      return '<rect x="' + (i * 13 + 7) + '" y="' + ((90 - h) / 2) + '" width="8" height="' + h + '" rx="4"/>';
    }).join('') + '</svg>';
  }
  function orbGlyph(char, lang) {
    return '<svg class="hha-orb-glyph" viewBox="0 0 100 100"><text x="50" y="50" text-anchor="middle" dominant-baseline="central"' + (lang ? ' lang="' + esc(lang) + '"' : '') + '>' + esc(char) + '</text></svg>';
  }
  // Tab chrome lives here; the cards under each tab come from "Mockup Data/landing/agents-platform.json"
  // (served at /mockup-data/agents-platform), keyed by the same names.
  var categories = [
    { key: 'popular', label: 'Popular', icon: 'mic' },
    { key: 'industry', label: 'By Industry', icon: 'building' },
    { key: 'language', label: 'By Language', icon: 'language' }
  ];
  // The six agent colour sets (.hha-orbtone-* in the CSS: the orb, plus the card's tint, waveform and play button).
  // Each agent retains its assigned palette when the catalog is reordered.
  var ORBS = ['sunrise', 'forest', 'aurora', 'ember', 'garnet', 'meadow'];
  var catalog = { popular: [], industry: [], language: [] };
  // Desktop shows entries 1, 2 and 3 left to right; phones start with entry 1.
  function firstActive() { return window.matchMedia('(min-width:901px)').matches ? 1 : 0; }
  var section = null, tab = 0, active = firstActive(), failed = false;
  function live() { return '<span class="hha-live"><span aria-hidden="true"></span>Live</span>'; }
  function build() {
    var sec = document.createElement('section');
    sec.className = 'hha'; sec.id = 'ai-agents-platform';
    sec.setAttribute('aria-labelledby', 'hha-title');
    sec.innerHTML = '<span class="hha-join-wave" aria-hidden="true"></span><div class="hha-wrap">' +
      '<div class="hha-top"><div class="hha-copy">' +
      '<p class="hha-badge"><span class="hha-badge-orb" aria-hidden="true"></span><span>Try Our AI Employees</span></p>' +
      '<h2 id="hha-title">Talk to Your<br><span>Future Employee</span></h2>' +
      '<p class="hha-lead">Meet a team of AI employees that converse, understand,<br class="hha-desktop-break"> and execute real business tasks for you.</p>' +
      '<div class="hha-actions"><a class="hha-button hha-primary" href="/contact-sales">' + icon('support') + '<span class="hha-cta-copy"><span>Want to try such employees for your organization?</span><strong>Talk to an Expert ' + icon('arrow') + '</strong></span></a></div></div>' +
      '<div class="hha-portrait-stage"><div class="hha-portrait">' +
      idleOrbitHtml() + fxHtml() + '<div class="hha-hero-stage" aria-hidden="true"></div>' + callHtml() + '</div></div></div>' +
      '<p class="hha-agents-intro">' + wave(true) + '<span>Try Our Ready-to-Use <strong>Live Voice Agents</strong> for Your Business</span>' + wave(true) + '</p>' +
      '<div class="hha-category-line"><div class="hha-tabs" role="tablist" aria-label="Agent categories"><span class="hha-tab-pill" aria-hidden="true"></span>' + categories.map(function (c, i) {
        return '<button type="button" role="tab" id="hha-tab-' + c.key + '" aria-controls="hha-panel" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? '0' : '-1') + '" data-hha-tab="' + i + '">' + (i === 0 ? voiceIcon() : icon(c.icon)) + '<span>' + c.label + '</span></button>';
      }).join('') + '</div></div>' +
      '<div class="hha-catalog" id="hha-catalog"><button type="button" class="hha-carousel-arrow hha-prev" data-hha-step="-1" aria-label="Previous agents">' + icon('left') + '</button>' +
      '<div id="hha-panel" class="hha-cards" role="tabpanel" aria-labelledby="hha-tab-popular" tabindex="0"></div>' +
      '<button type="button" class="hha-carousel-arrow hha-next" data-hha-step="1" aria-label="Next agents">' + icon('right') + '</button></div>' +
      '<div class="hha-pagination" role="group" aria-label="Agent pages"></div><p class="hha-status" role="status" aria-live="polite" aria-atomic="true"></p></div>';
    wire(sec);
    return sec;
  }
  function orbName(a) { return ORBS.indexOf(a.orbTone) < 0 ? ORBS[0] : a.orbTone; }
  // The orb in the introduction shows the agent that is selected in the cards below: its colours and its icon (or, for a
  // language, its letter). When the selection changes, the new orb fades in over the old one.
  function orbIcon(name) { return icon(name).replace('<svg ', '<svg class="hha-orb-icon" '); }
  function heroOrb(a) {
    return '<span class="hha-hero-orb hha-orbtone-' + orbName(a) + '">' + orb(a.glyph ? orbGlyph(a.glyph, a.lang) : orbIcon(a.icon || 'mic')) + '</span>';
  }
  var heroKey = '';
  function syncHero() {
    var stage = section.querySelector('.hha-hero-stage'), a = callAgent || ring()[active], key = a && (a.name + '|' + a.orbTone);
    if (!stage || !a || key === heroKey) return;
    heroKey = key;
    // Share the agent card's palette with every part of the playing orb's effects.
    section.querySelector('.hha-fx').setAttribute('class', 'hha-fx hha-orbtone-' + orbName(a));
    section.querySelector('.hha-idle-orbit').setAttribute('class', 'hha-idle-orbit hha-orbtone-' + orbName(a));
    var holder = document.createElement('div'), old = Array.prototype.slice.call(stage.children), next;
    holder.innerHTML = heroOrb(a); next = holder.firstChild;
    if (reduceMotion()) { stage.innerHTML = ''; stage.appendChild(next); return; }
    next.classList.add('is-in'); stage.appendChild(next);
    void next.offsetWidth; // settle the starting state, then release it so the orb fades in
    next.classList.remove('is-in');
    old.forEach(function (o) { o.classList.add('is-out'); setTimeout(function () { o.remove(); }, 700); });
  }
  // Only if the agent list could not be loaded: the original orb with the voice wave.
  function defaultHero() {
    var stage = section && section.querySelector('.hha-hero-stage');
    if (stage && !stage.children.length) stage.innerHTML = '<span class="hha-hero-orb hha-orbtone-default">' + orb() + '</span>';
  }
  function cardHtml(cat, a) {
    var name = esc(a.name);
    return '<article class="hha-card hha-orbtone-' + orbName(a) + '">' +
      '<span class="hha-card-mark" aria-hidden="true">' + (a.glyph ? orbGlyph(a.glyph, a.lang) : icon(a.icon || 'mic')) + '</span><div class="hha-card-top">' +
      '<span class="hha-avatar">' + orb('') + '</span>' +
      '<div class="hha-card-copy">' + (cat.key === 'popular' ? live() : '') +
      '<h3>' + name + '</h3><p>' + esc(a.text) + '</p></div></div><div class="hha-card-bottom">' + wave(false) +
      '<button type="button" class="hha-card-play" data-hha-demo aria-label="Try ' + name + ' live demo"><span class="hha-demo-label">Try Live</span><span class="hha-card-play-icon" aria-hidden="true">' + icon('play') + '</span></button></div></article>';
  }
  // Every card is as tall as the tallest card in any tab (long names wrap to two lines), so the tabs, cards and dots
  // never jump about while the ring turns. The cards are measured in a hidden copy, at the live card width.
  function lockCardHeight() {
    if (!section || !catalog.popular.length) return;
    var host = section.querySelector('.hha-catalog'), probe = document.createElement('div'), tallest = 0;
    probe.className = 'hha-cards hha-probe'; probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;top:0;left:0;right:0;visibility:hidden;pointer-events:none;--hha-card-height:0px;--hha-card-lock:0px';
    probe.innerHTML = categories.map(function (c) { return catalog[c.key].map(function (a) { return cardHtml(c, a); }).join(''); }).join('');
    host.appendChild(probe);
    Array.prototype.forEach.call(probe.children, function (el) { tallest = Math.max(tallest, el.offsetHeight); });
    probe.remove();
    section.style.setProperty('--hha-card-lock', tallest + 'px');
  }
  function reduceMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function ring() { return catalog[categories[tab].key]; }
  // Put every card in its slot, counting the short way round the ring from the active card: 0 is the middle, +-1 are
  // beside it, +-2 and further are parked behind (hidden). The CSS glides each card to its new slot.
  function layout() {
    var cards = section.querySelectorAll('.hha-cards > .hha-card'), n = cards.length;
    Array.prototype.forEach.call(cards, function (c, i) {
      var d = (((i - active) % n) + n) % n, off = d > n / 2 ? d - n : d, abs = Math.abs(off);
      c.classList.remove('p0', 'p1', 'p2', 'pn');
      c.classList.add(abs === 0 ? 'p0' : abs === 1 ? 'p1' : abs === 2 ? 'p2' : 'pn');
      c.style.setProperty('--sg', off === 0 ? 0 : off < 0 ? -1 : 1);
      c.setAttribute('aria-hidden', abs > 1 ? 'true' : 'false');
      c.setAttribute('aria-current', abs === 0 ? 'true' : 'false');
    });
  }
  // The sliding highlight behind the selected tab. Until it has been measured the selected tab draws its own highlight.
  function movePill(animate) {
    var tabs = section.querySelector('.hha-tabs'), pill = tabs.querySelector('.hha-tab-pill'), on = tabs.querySelector('[aria-selected="true"]');
    if (!on || !on.offsetWidth) return; // not laid out yet (the section is detached or hidden)
    if (!animate) pill.style.transition = 'none';
    pill.style.width = on.offsetWidth + 'px'; pill.style.height = on.offsetHeight + 'px';
    pill.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    tabs.classList.add('has-pill');
    if (!animate) { pill.getBoundingClientRect(); pill.style.transition = ''; } // flush, so the jump isn't animated
  }
  function renderTabs(animate) {
    section.querySelectorAll('[data-hha-tab]').forEach(function (el, i) {
      el.setAttribute('aria-selected', String(tab === i)); el.tabIndex = tab === i ? 0 : -1;
    });
    movePill(animate);
    section.querySelectorAll('[data-hha-step]').forEach(function (el) { el.hidden = ring().length < 2; });
  }
  // One dot per card. They are only rebuilt if the number of cards changes, so they can ease between states.
  function renderDots() {
    var items = ring(), dots = section.querySelector('.hha-pagination');
    dots.hidden = items.length < 2;
    if (dots.children.length !== items.length) {
      dots.innerHTML = items.map(function (_, i) { return '<button type="button" class="hha-page" data-hha-page="' + i + '"></button>'; }).join('');
    }
    Array.prototype.forEach.call(dots.children, function (d, i) {
      d.classList.toggle('is-current', i === active); d.setAttribute('aria-current', i === active ? 'true' : 'false');
      d.setAttribute('aria-label', 'Show ' + items[i].name);
    });
  }
  function setStatus() {
    var items = ring();
    section.querySelector('.hha-status').textContent = items.length ? categories[tab].label + ': ' + items[active].name + ', ' + (active + 1) + ' of ' + items.length : '';
  }
  // Create the cards of the current tab.
  function showCards() {
    var cat = categories[tab], panel = section.querySelector('.hha-cards');
    panel.setAttribute('aria-labelledby', 'hha-tab-' + cat.key);
    panel.innerHTML = ring().map(function (a) { return cardHtml(cat, a); }).join('');
    layout(); setStatus(); markCalling();
  }
  // The card whose call preview is running gets .is-calling: its waveform moves (see the CSS).
  function markCalling() {
    if (!section) return;
    var items = ring();
    Array.prototype.forEach.call(section.querySelectorAll('.hha-cards > .hha-card'), function (c, i) { c.classList.toggle('is-calling', !!callAgent && items[i] === callAgent); });
  }
  var swapTimer = 0;
  function render() { // everything at once, without animation
    if (!section) return;
    clearTimeout(swapTimer); swapTimer = 0;
    section.querySelector('.hha-cards').classList.remove('is-collapsed');
    if (ring().length) active = Math.min(active, ring().length - 1);
    renderTabs(false); renderDots(); showCards(); syncHero();
  }
  function goTo(i) {
    var n = ring().length;
    if (!n) return;
    active = ((i % n) + n) % n;
    if (!section) return;
    layout(); renderDots(); setStatus(); syncHero();
  }
  function step(by) { goTo(active + by); }
  // Switching tab: the highlight slides to the new tab, the cards gather into the middle and fade, then the new tab's
  // cards are made there and fan out to their places. Tabs clicked meanwhile just change which cards get made.
  function chooseTab(index, focus) {
    var next = (index + categories.length) % categories.length;
    if (next !== tab) {
      tab = next; active = firstActive();
      if (reduceMotion()) render();
      else {
        var panel = section.querySelector('.hha-cards');
        renderTabs(true); renderDots(); syncHero();
        if (!swapTimer) {
          panel.classList.add('is-collapsed');
          swapTimer = setTimeout(function () {
            swapTimer = 0;
            showCards(); // made while still gathered in the middle...
            void panel.offsetWidth; // ...settled there for one frame...
            panel.classList.remove('is-collapsed'); // ...then released, so they glide out to their places
          }, 300);
        }
      }
    }
    if (focus) section.querySelector('[data-hha-tab="' + next + '"]').focus();
  }
  function idleOrbitHtml() {
    var dots = '';
    [115, 295].forEach(function (start) {
      for (var row = 0; row < 3; row++) for (var i = 0; i < 9; i++) {
        var a = (start + i * 4.5) * Math.PI / 180, r = 145 + row * 9;
        dots += '<circle cx="' + (r * Math.cos(a)).toFixed(2) + '" cy="' + (r * Math.sin(a)).toFixed(2) + '" r="1" opacity="' + (.65 - row * .16) + '"/>';
      }
    });
    return '<svg class="hha-idle-orbit" viewBox="-180 -180 360 360" fill="none" aria-hidden="true"><g stroke="#fff" stroke-width=".8"><circle r="109"/><circle r="128" opacity=".9"/><circle r="147" opacity=".7"/></g><g fill="currentColor">' + dots + '</g></svg>';
  }

  /* ---------- the effect around the orb while a preview runs ---------- */
  /* One SVG, drawn in orb radii (the orb is the circle of radius 100 at the middle), so it scales with the orb: a soft halo, a faint
     ring, gradient arcs, and an audio equalizer on each side, all in the agent's colour. It is hidden until a call preview
     is open (.is-demo), then eases in and moves; Pause holds it and Mute dims the bars. */
  function fxHtml() {
    var n = 0, defs = '';
    function arc(r, a1, a2, w, delay) {
      function pt(a) { var t = a * Math.PI / 180; return [(r * Math.cos(t)).toFixed(1), (r * Math.sin(t)).toFixed(1)]; }
      var p = pt(a1), q = pt(a2), id = 'hha-fx-g' + (n++);
      defs += '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + p[0] + '" y1="' + p[1] + '" x2="' + q[0] + '" y2="' + q[1] + '">' +
        '<stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset=".3" stop-color="currentColor"/><stop offset=".7" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>';
      // the invisible circle makes the group as big as the whole circle, so it turns and breathes around the orb's middle
      return '<g class="hha-fx-arc" style="animation-delay:' + delay + 's"><circle r="' + r + '" fill="none"/>' +
        '<path d="M' + p[0] + ' ' + p[1] + 'A' + r + ' ' + r + ' 0 0 1 ' + q[0] + ' ' + q[1] + '" fill="none" stroke="url(#' + id + ')" stroke-width="' + w + '" stroke-linecap="round"/></g>';
    }
    // bars, from the orb outwards: [height, opacity]; the third from the orb is the tallest, then they taper to dots
    function bars(dir, list) {
      // Straddle radius 100 so the first bar emerges from behind the orb's edge.
      var pos = 101;
      return list.map(function (b, k) {
        if (k) pos += k > 7 ? 12.5 : 15.5;
        var w = Math.min(4.4, b[0]);
        return '<rect data-k="' + k + '" style="--i:' + k + '" x="' + (dir * pos - w / 2).toFixed(1) + '" y="' + (-b[0] / 2) + '" width="' + w + '" height="' + b[0] + '" rx="' + (w / 2) + '" opacity="' + b[1] + '"/>';
      }).join('');
    }
    var arcs = arc(150, 198, 249, 2.2, 0) + arc(128, 206, 258, 1.4, -1.2) +
      arc(136, 300, 341, 2.2, -.6) + arc(124, 296, 338, 1.2, -1.8) +
      arc(133, 117, 158, 2.2, -2.4) + arc(150, 22, 72, 2.2, -1.5) + arc(130, 38, 78, 1.2, -.9);
    return '<svg class="hha-fx" viewBox="-340 -170 680 340" aria-hidden="true" focusable="false"><defs>' +
      '<radialGradient id="hha-fx-halo"><stop offset="0" stop-color="currentColor" stop-opacity=".55"/><stop offset=".7" stop-color="currentColor" stop-opacity=".55"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>' + defs + '</defs>' +
      '<circle class="hha-fx-halo" r="140" fill="url(#hha-fx-halo)"/><circle r="107" fill="none" stroke="currentColor" stroke-opacity=".3" stroke-width="1.2"/>' +
      '<g class="hha-fx-arcs">' + arcs + '</g>' +
      '<g class="hha-fx-bars hha-fx-l">' + bars(-1, [[11, .45], [18, .8], [30, .95], [52, 1], [28, 1], [11, .9], [14, .85], [9, .8], [4, .7], [3.5, .6]]) + '</g>' +
      '<g class="hha-fx-bars hha-fx-r">' + bars(1, [[11, .45], [17, .8], [30, .95], [52, 1], [28, 1], [11, .9], [13, .85], [9, .8], [5, .7], [4, .6], [3.5, .5]]) + '</g></svg>';
  }

  /* ---------- the call preview: controls in the hero ---------- */
  /* Pressing "Try live" opens a call preview right here, with no popup. This is front end only: nothing is sent anywhere, no
     microphone is used and no backend is involved, so it works on every card. The orb in the hero becomes the agent shown on the
     card, the audio waves and circles come in around it, and under it come Mute, End Call and Pause with a timer. The buttons arise
     the way the controls in the top hero do (hi-hello-ola.js): a droplet swells where End Call will be, is drawn out sideways, splits
     in three, and the drops swell into the buttons. The droplet maths is that file's, minus the H that turns into the orb. */
  var CALL_S = .55;     // CSS pixels per drawing unit: the scale the droplet numbers were written for
  var CALL_MAX = 180;   // the preview runs for up to 3 minutes, like the live demos do
  var call = { el: null, ctl: null, open: false, u: 0, raf: 0, live: false, muted: false, paused: false, trigger: null };
  var callAgent = null; // while a preview is open, the orb in the hero shows this agent, whichever card is selected

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function ease(t) { return t * t * (3 - 2 * t); }
  function easeOutBack(t) { var c = 1.1; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  // A rounded bar (stadium) of length w and thickness h, centred on (cx, cy) and turned by ang radians; a circle when w == h.
  function stadium(cx, cy, ang, w, h) {
    var ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux, ht = h / 2, s = Math.max(0, w / 2 - ht);
    function pt(a, b) { return (cx + ux * a + nx * b).toFixed(2) + ' ' + (cy + uy * a + ny * b).toFixed(2); }
    var r = ht.toFixed(2) + ' ' + ht.toFixed(2) + ' 0 0 0 ';
    return 'M' + pt(-s, ht) + 'L' + pt(s, ht) + 'A' + r + pt(s, -ht) + 'L' + pt(-s, -ht) + 'A' + r + pt(-s, ht) + 'Z';
  }
  function fmtClock(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function callHtml() {
    function btn(action, cls, name, label, extra) {
      return '<button type="button" class="hha-call-btn' + cls + '" data-call="' + action + '"' + extra + '><span class="hha-call-icon">' + icon(name) + '</span><span class="hha-call-label">' + label + '</span></button>';
    }
    var stops = [['0', '#0074fb'], ['.42', '#00a3b2'], ['.68', '#00c04c'], ['1', '#e6ed00']].map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('');
    return '<div class="hha-call" hidden>' +
      '<svg class="hha-call-drops" aria-hidden="true" focusable="false"><defs>' +
      '<filter id="hha-call-goo" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur"/><feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" result="goo"/><feComposite in="SourceGraphic" in2="goo" operator="atop"/></filter>' +
      '<linearGradient id="hha-call-fill" gradientUnits="userSpaceOnUse">' + stops + '</linearGradient></defs>' +
      '<g class="hha-call-liquid"><path fill="url(#hha-call-fill)" opacity="0"/><path fill="url(#hha-call-fill)" opacity="0"/><path fill="url(#hha-call-fill)" opacity="0"/>' +
      '<path fill="#f6fbff" opacity="0"/><path fill="#f75a68" opacity="0"/><path fill="#f6fbff" opacity="0"/></g></svg>' +
      '<div class="hha-call-ui" role="group" aria-label="Call preview controls">' +
      '<div class="hha-call-row">' + btn('mute', '', 'mic', 'Mute', ' aria-pressed="false" disabled') + btn('end', ' hha-call-end', 'end', 'End Call', '') + btn('pause', '', 'pause', 'Pause', ' aria-pressed="false" disabled') + '</div>' +
      '<p class="hha-call-time" aria-hidden="true"></p></div></div>' +
      '<p class="hha-call-sr" role="status" aria-live="polite" aria-atomic="true"></p>';
  }
  function callEls() {
    if (call.el) return call.el;
    var root = section && section.querySelector('.hha-call');
    if (!root) return null;
    var paths = root.querySelectorAll('.hha-call-liquid path');
    call.el = {
      root: root, ui: root.querySelector('.hha-call-ui'), svg: root.querySelector('.hha-call-drops'), liquid: root.querySelector('.hha-call-liquid'),
      goo: root.querySelector('#hha-call-goo'), fill: root.querySelector('#hha-call-fill'), drops: [paths[0], paths[1], paths[2]], skins: [paths[3], paths[4], paths[5]],
      time: root.querySelector('.hha-call-time'), mute: root.querySelector('[data-call="mute"]'), pause: root.querySelector('[data-call="pause"]'), end: root.querySelector('[data-call="end"]'),
      sr: section.querySelector('.hha-call-sr'), targets: []
    };
    return call.el;
  }
  // Where each drop has to end up: the round icon for Mute and Pause, the whole wide pill for End Call (in drawing units).
  function layoutCall(e) {
    var box = e.svg.getBoundingClientRect();
    if (!box.width) return;
    e.svg.setAttribute('viewBox', '0 0 ' + (box.width / CALL_S).toFixed(2) + ' ' + (box.height / CALL_S).toFixed(2));
    var L = Infinity, R = -Infinity, T = Infinity, B = -Infinity;
    e.targets = Array.prototype.map.call(e.ui.querySelectorAll('.hha-call-btn'), function (b) {
      var r = (b.classList.contains('hha-call-end') ? b : b.querySelector('.hha-call-icon')).getBoundingClientRect();
      var t = { x: (r.left - box.left + r.width / 2) / CALL_S, y: (r.top - box.top + r.height / 2) / CALL_S, w: r.width / CALL_S, h: r.height / CALL_S };
      L = Math.min(L, t.x - t.w / 2); R = Math.max(R, t.x + t.w / 2); T = Math.min(T, t.y - t.h / 2); B = Math.max(B, t.y + t.h / 2);
      return t;
    });
    // the goo filter and the colour run (blue, teal, green, yellow) both span the button row
    e.goo.setAttribute('x', String(L - 60)); e.goo.setAttribute('y', String(T - 60));
    e.goo.setAttribute('width', String(R - L + 120)); e.goo.setAttribute('height', String(B - T + 120));
    e.fill.setAttribute('x1', String(L)); e.fill.setAttribute('x2', String(R));
    e.fill.setAttribute('y1', String((T + B) / 2)); e.fill.setAttribute('y2', String((T + B) / 2));
  }
  // The three buttons are made of water that appears in place, in five beats (run backwards, they melt back into one drop and vanish):
  //   1. form    - a single droplet swells up in the middle of the button row, where End Call sits;
  //   2. stretch - the left and right parts are drawn out sideways from it, thinning into liquid bridges;
  //   3. pinch   - each bridge lets go of the middle and snaps up into a round drop at its button's spot;
  //   4. swell   - the drops widen into their buttons' shapes (round for Mute / Pause, the middle one into the wide End Call pill);
  //   5. hand-off - the real buttons fade in on top of the identical shapes.
  // `u` is how far open the controls are (0 closed, 1 open); `progress` is the top hero's own scale, where these beats happen from .44 on.
  function paintCall(e) {
    var progress = .44 + .56 * call.u;
    var born = clamp01((progress - .44) / .10);                 // the first droplet forms
    var u = clamp01((progress - .52) / .26);                    // the side drops are drawn out to their buttons
    var snap = ease(clamp01((u - .55) / .30));                  // pinch-off: each tail snaps up to its head
    var grow = clamp01((progress - .68) / .20);                 // swell into the button shapes
    var fade = clamp01((progress - .88) / .11);                 // real buttons fade in
    var dropAlpha = call.u > 0 && progress < 1 ? 1 - clamp01((progress - .985) / .015) : 0;
    var home = e.targets[1];                                    // the middle of the row: the End Call pill
    e.drops.forEach(function (drop, i) {
      var t = e.targets[i]; if (!t || !home) return;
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
      e.drops[i].setAttribute('d', path); e.drops[i].setAttribute('opacity', dropAlpha.toFixed(3));
      e.skins[i].setAttribute('d', path); e.skins[i].setAttribute('opacity', (dropAlpha * clamp01(grow * 3)).toFixed(3));
    });
    e.ui.style.opacity = String(call.u > 0 ? fade : 0);
  }
  // The top hero's opening curve, over the part of it where the drops can be seen.
  function openCurve(t) { return (ease(.46 + .54 * t) - .44) / .56; }
  function animateCall(e, target) {
    cancelAnimationFrame(call.raf);
    var from = call.u, started = performance.now();
    // Opening takes a little longer so the droplets can be seen stretching out and settling into buttons; closing is quicker.
    var duration = reduceMotion() ? 0 : (target ? 1000 : 700) * Math.max(.35, Math.abs(target - from));
    if (duration) e.liquid.setAttribute('filter', 'url(#hha-call-goo)');
    function frame(now) {
      var t = duration ? Math.min(1, (now - started) / duration) : 1;
      call.u = target ? from + (1 - from) * openCurve(t) : from * (1 - ease(t));
      paintCall(e);
      if (t < 1) { call.raf = requestAnimationFrame(frame); return; }
      call.u = target; paintCall(e); e.liquid.removeAttribute('filter');
      if (!target) e.root.hidden = true;
      else if (call.trigger && document.activeElement === call.trigger) e.end.focus({ preventScroll: true }); // a keyboard user lands on the controls
    }
    frame(started);
  }

  function announce(text) { var e = callEls(); if (e) e.sr.textContent = text; }
  function setClock(text) { var e = callEls(); if (e) e.time.textContent = text; }
  function syncCall() {
    var e = callEls(); if (!e) return;
    e.mute.setAttribute('aria-pressed', String(call.muted)); e.pause.setAttribute('aria-pressed', String(call.paused));
    e.mute.querySelector('.hha-call-icon').innerHTML = icon(call.muted ? 'unmute' : 'mic');
    e.mute.querySelector('.hha-call-label').textContent = call.muted ? 'Unmute' : 'Mute';
    e.pause.querySelector('.hha-call-icon').innerHTML = icon(call.paused ? 'resume' : 'pause');
    e.pause.querySelector('.hha-call-label').textContent = call.paused ? 'Resume' : 'Pause';
    e.mute.disabled = e.pause.disabled = !call.live; // nothing to mute or pause until the call is up
    section.classList.toggle('is-muted', call.muted); section.classList.toggle('is-paused', call.paused);
  }
  // While a preview is open the effect around the orb shows (see .is-demo in the CSS); it goes again when the preview ends.
  function setDemo(on) { if (section) section.classList.toggle('is-demo', on); }
  // The pretend call: "connecting" while the buttons arise, then a timer that counts up to CALL_MAX. Pausing stops the timer.
  // Reports to `h` (status, live, tick, ended) and returns { end(message), pause(on) }.
  function previewSession(h) {
    var sec = 0, paused = false, connecting = 0, ticker = 0;
    function stop() { clearTimeout(connecting); clearInterval(ticker); }
    h.status('Connecting…');
    connecting = setTimeout(function () {
      h.status('Call connected.'); h.live(); h.tick(0, CALL_MAX);
      ticker = setInterval(function () {
        if (paused) return;
        sec++; h.tick(sec, CALL_MAX);
        if (sec >= CALL_MAX) { stop(); h.ended('The preview is over. Thanks for trying it!'); }
      }, 1000);
    }, 1000);
    return {
      end: function (text) { stop(); h.ended(text || 'Call ended.'); },
      pause: function (on) { paused = !!on; }
    };
  }

  // A card whose agent exists on the server (it has a "slug" in agents-platform.json) starts a REAL browser voice session with that
  // agent (hi-hello-voice-session.js, the same pipeline as Agent Studio > Test Agent). Cards without a slug keep the pretend preview.
  // Same shape as previewSession: reports to `h`, returns { end(message), pause(on), mute(on) }.
  function liveSession(slug, h) {
    var v = window.hhVoice.start(slug, {
      status: h.status, live: h.live, tick: h.tick, ended: h.ended,
      error: function (text) { (h.error || h.ended)(text); }
    });
    return {
      end: function (text) { v.end(); h.ended(text || 'Call ended.'); },
      pause: function (on) { v.pause(on); },
      mute: function (on) { v.mute(on); }
    };
  }
  // Errors (agent not available, limit reached, microphone refused) must be seen, not just announced to screen readers.
  function notice(text) {
    var old = document.getElementById('hha-notice'); if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'hha-notice'; m.className = 'hh-io-backdrop'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = '<div class="hh-io-card"><h2>Live demo</h2><p></p><button type="button" class="hh-io-btn">Got it</button></div>';
    m.querySelector('p').textContent = text;
    function close() { m.remove(); document.removeEventListener('keydown', onKey, true); }
    function onKey(ev) { if (ev.key === 'Escape') close(); }
    m.addEventListener('click', function (ev) { if (ev.target === m || ev.target.classList.contains('hh-io-btn')) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(m);
    m.querySelector('.hh-io-btn').focus();
  }

  function closeCall() {
    var e = callEls(); if (!e) return;
    call.ctl = null; call.open = false; call.live = call.muted = call.paused = false;
    setDemo(false); syncCall();
    callAgent = null; markCalling(); if (section.isConnected) syncHero(); // the orb goes back to the selected card
    if (call.trigger && call.trigger.isConnected && e.root.contains(document.activeElement)) call.trigger.focus({ preventScroll: true });
    animateCall(e, 0); // the buttons melt back; the controls hide themselves when that is done
  }
  function startCall(agent, trigger) {
    var e = callEls(); if (!e) return;
    callAgent = agent; markCalling(); syncHero(); // the orb up top is the agent shown on the card, and its card's waveform starts to move
    var old = call.ctl; call.ctl = null; if (old) old.end('Call ended.'); // pressing Try live on another agent while a preview runs simply switches over
    call.trigger = trigger; call.muted = call.paused = call.live = false;
    e.ui.setAttribute('aria-label', 'Call preview controls for ' + agent.name);
    setClock('Connecting…');
    if (!call.open) { call.open = true; e.root.hidden = false; layoutCall(e); animateCall(e, 1); }
    // Keep the visitor's scroll position, even when the orb is outside the viewport.
    syncCall(); setDemo(true);
    var handlers = {
      status: function (text) { announce(agent.name + ': ' + text); },
      live: function () { call.live = true; syncCall(); },
      tick: function (s, max) { setClock(max ? fmtClock(s) + ' / ' + fmtClock(max) : fmtClock(s)); }, // max 0 = a live call, which has no limit
      ended: function (text) { if (call.ctl === mine) { announce(text); closeCall(); } },
      error: function (text) { if (call.ctl === mine) { announce(text); closeCall(); notice(text); } }
    };
    var mine = call.ctl = (agent.slug && window.hhVoice ? liveSession(agent.slug, handlers) : previewSession(handlers));
  }
  function callAction(action) {
    if (action === 'end') { if (call.ctl) call.ctl.end('Call ended.'); else closeCall(); return; }
    if (!call.live || !call.ctl) return;
    if (action === 'mute') { call.muted = !call.muted; if (call.ctl.mute) call.ctl.mute(call.muted); }
    else { call.paused = !call.paused; call.ctl.pause(call.paused); }
    syncCall();
  }
  function callInit() {
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && call.open) { ev.preventDefault(); callAction('end'); } });
  }
  function wire(sec) {
    var stage = sec.querySelector('.hha-cards');
    sec.addEventListener('click', function (e) {
      // a card beside the active one brings itself to the middle (its own button or link still does its own thing)
      var card = e.target.closest('.hha-card');
      if (card && card.classList.contains('p1') && !e.target.closest('a, button')) { goTo(Array.prototype.indexOf.call(stage.children, card)); return; }
      var control = e.target.closest('button');
      if (!control) return;
      if (control.hasAttribute('data-hha-tab')) chooseTab(Number(control.getAttribute('data-hha-tab')), false);
      else if (control.hasAttribute('data-hha-step')) step(Number(control.getAttribute('data-hha-step')));
      else if (control.hasAttribute('data-hha-page')) goTo(Number(control.getAttribute('data-hha-page')));
      else if (control.hasAttribute('data-hha-demo')) {
        var i = Array.prototype.indexOf.call(stage.children, card), agent = ring()[i];
        if (agent) { goTo(i); startCall(agent, control); } // the card being called comes to the middle
      } else if (control.hasAttribute('data-call')) callAction(control.getAttribute('data-call'));
    });
    sec.querySelector('.hha-tabs').addEventListener('keydown', function (e) {
      var current = e.target.closest('[data-hha-tab]'); if (!current) return;
      var i = Number(current.getAttribute('data-hha-tab'));
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault(); chooseTab(e.key === 'Home' ? 0 : e.key === 'End' ? categories.length - 1 : i + (e.key === 'ArrowRight' ? 1 : -1), true);
      }
    });
    sec.querySelector('.hha-catalog').addEventListener('keydown', function (e) {
      if (e.target !== stage) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
    });
    // swipe (touch and pen)
    var startX = null;
    stage.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') startX = e.clientX; });
    stage.addEventListener('pointerup', function (e) {
      if (startX === null) return;
      var dx = e.clientX - startX; startX = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    });
    stage.addEventListener('pointercancel', function () { startX = null; });
  }
  /* The orbs move like the card backgrounds in the section below: the colours drift and swirl into one another, slowly and
     endlessly. One small WebGL renderer is shared by every orb on screen (the cards in view and the introduction orb). It warps
     each orb's colour texture with moving noise (the same noise as those cards use) and copies the picture into a canvas
     inside that orb. Without WebGL, or with reduced motion, the still texture simply stays as it is. */
  var ORB_PX = 160, orbFx = null, orbRaf = 0, orbLast = 0, orbOn = true;
  var ORB_VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var ORB_FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
    'uniform sampler2D tex;uniform vec2 r;uniform float t;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=p*1.9+vec2(5.2,1.3);a*=.5;}return v;}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;vec2 p=(uv-.5)*1.7;float s=t*.14;',
    ' vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));',
    ' vec2 w=vec2(fbm(p+2.*q+vec2(1.7,9.2)+s*1.3),fbm(p+2.*q+vec2(8.3,2.8)-s));',
    ' float a=.3*sin(t*.17);vec2 c=uv-.5;c=mat2(cos(a),-sin(a),sin(a),cos(a))*c;',
    ' vec2 suv=c*.9+.5+(w-.5)*.42+(q-.5)*.18;',
    ' gl_FragColor=vec4(texture2D(tex,clamp(suv,0.,1.)).rgb,1.);}'
  ].join('\n');
  function orbFxStart() {
    if (orbFx !== null || reduceMotion()) return;
    orbFx = false; // tried once; becomes the renderer if everything below works
    var cv = document.createElement('canvas'); cv.width = cv.height = ORB_PX;
    var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return;
    function shader(type, src) { var o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; }
    var vs = shader(gl.VERTEX_SHADER, ORB_VERT), fs = shader(gl.FRAGMENT_SHADER, ORB_FRAG);
    if (!vs || !fs) return;
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, ORB_PX, ORB_PX);
    gl.uniform2f(gl.getUniformLocation(pr, 'r'), ORB_PX, ORB_PX); gl.uniform1i(gl.getUniformLocation(pr, 'tex'), 0);
    var fx = { cv: cv, gl: gl, uT: gl.getUniformLocation(pr, 't'), tex: {} };
    ORBS.forEach(function (name) { // each colour texture is picked up as soon as it has loaded
      var img = new Image();
      img.onload = function () {
        var tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        fx.tex[name] = tx;
      };
      img.src = '/assets/agents/orb-' + name + '.webp';
    });
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cancelAnimationFrame(orbRaf); }); // the last picture stays
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { orbOn = es[0].isIntersecting; }).observe(section);
    orbFx = fx;
    orbRaf = requestAnimationFrame(orbFrame);
  }
  function orbFrame(now) {
    orbRaf = requestAnimationFrame(orbFrame);
    if (now - orbLast < 32 || !orbOn || document.hidden || !section || !section.isConnected) return; // about 30 frames a second is plenty for a slow drift
    orbLast = now;
    var gl = orbFx.gl, t = now / 1000;
    // only the orbs that can be seen: the three cards in view, and the introduction orb
    Array.prototype.forEach.call(section.querySelectorAll('.hha-card.p0 .hha-orb, .hha-card.p1 .hha-orb, .hha-hero-orb .hha-orb'), function (o) {
      var host = o.closest('[class*="hha-orbtone-"]'), m = host && /hha-orbtone-(\w+)/.exec(host.className), name = m && m[1], tx = name && orbFx.tex[name];
      if (!tx) return;
      if (!o.__live) {
        var c = document.createElement('canvas'); c.className = 'hha-orb-live'; c.width = c.height = ORB_PX; c.setAttribute('aria-hidden', 'true');
        o.insertBefore(c, o.firstChild); o.__live = c.getContext('2d');
      }
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.uniform1f(orbFx.uT, t + ORBS.indexOf(name) * 7.3); // an orb in a card and the same orb in the introduction move together
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      o.__live.drawImage(orbFx.cv, 0, 0);
    });
  }
  var attempts = 0, pending = false;
  // Read the hero size without changing it. On phones, keep its background surface
  // but replace the reflected blue wave with a curve that continues downward.
  function syncJoin(hero) {
    if (!section || !hero) return;
    var background = getComputedStyle(hero, '::before');
    section.style.setProperty('--hha-hero-background', background.background.replace(/url\("[^"]*hero-bg-m-bottom\.svg[^"]*"\)/g, 'none'));
    section.style.setProperty('--hha-hero-background-height', background.height);
  }
  function place() {
    var hero = document.querySelector('section[data-track-section="hero"]');
    if (!hero || !hero.parentNode || !hero.querySelector('.hx-wrap')) return false;
    if (!section) { section = build(); render(); lockCardHeight(); orbFxStart(); callInit(); if (failed) { section.classList.add('hha-failed'); defaultHero(); } }
    if (hero.nextElementSibling !== section) { hero.parentNode.insertBefore(section, hero.nextSibling); movePill(false); } // measurable only once attached
    syncJoin(hero);
    return true;
  }
  function schedulePlace() {
    if (pending) return; pending = true;
    requestAnimationFrame(function () { pending = false; place(); });
  }
  function start() {
    if (place()) {
      new MutationObserver(schedulePlace).observe(document.body, { childList: true, subtree: true });
    } else if (++attempts < 200) setTimeout(start, 75);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // Card data: "Mockup Data/landing/agents-platform.json". Cards missing a name or text are skipped.
  fetch('/mockup-data/agents-platform', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('agents'); return r.json(); }).then(function (data) {
    categories.forEach(function (c) {
      catalog[c.key] = (Array.isArray(data[c.key]) ? data[c.key] : []).filter(function (a) {
        return a && typeof a.name === 'string' && typeof a.text === 'string';
      });
    });
    lockCardHeight(); render();
  }).catch(function () { failed = true; if (section) { section.classList.add('hha-failed'); defaultHero(); } }); // no data: the CSS hides the empty card area
  // Re-measure when the column width changes or the web fonts arrive (both change where titles wrap and how wide the tabs are).
  var lockTimer;
  function relock() { clearTimeout(lockTimer); lockTimer = setTimeout(function () { lockCardHeight(); if (section) { movePill(false); syncJoin(document.querySelector('section[data-track-section="hero"]')); } if (call.el && call.open) { layoutCall(call.el); paintCall(call.el); } }, 120); }
  window.addEventListener('resize', relock);
  if (document.fonts) { document.fonts.addEventListener('loadingdone', relock); document.fonts.ready.then(relock); }
})();
