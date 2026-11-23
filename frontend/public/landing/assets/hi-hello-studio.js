/* AI Agent Studio section: the intro (pill, title, lead, button) and four step cards in a 2 x 2 grid, joined by arrows:
   Define Persona > Add Knowledge, then down to Configure Actions > Deploy & Go Live. Static content: nothing is sent or stored.
   Layout, colours and motion are in hi-hello-studio.css. The cards sit on a 940 x 627 grid that scales as one unit, so the
   connector coordinates below must stay in step with the card positions in the CSS (.hhs-step-1 to .hhs-step-4).
   The reveal plays one step at a time, in flow order (card, arrow, card, bend, card, arrow, card); the timings are in the CSS. */
(function () {
  'use strict';
  var section, tries = 0;

  // Stroke icons, 24 x 24 grid (same family as the rest of the page).
  var PATHS = {
    sparkle: '<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z"/><path d="M19 3v3m-1.5-1.5h3"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>'
  };
  function icon(name, width) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (width || 1.6) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + PATHS[name] + '</svg>';
  }

  // Each description line is its own span: stacked in the grid, run together on phones.
  var STEPS = [
    { key: 'persona',   icon: 'user',   title: 'Define Persona',    text: ['Set role, tone and skills'] },
    { key: 'knowledge', icon: 'layers', title: 'Add Knowledge',     text: ['Connect documents,', 'policies and data'] },
    { key: 'actions',   icon: 'zap',    title: 'Configure Actions', text: ['Set up tools, workflows', 'and integrations'] },
    { key: 'deploy',    icon: 'rocket', title: 'Deploy &amp; Go Live', text: ['Test, evaluate and', 'launch your AI employee'] }
  ];
  function lines(list) { return list.map(function (l) { return '<span class="hhs-l">' + l + '</span>'; }).join(' '); }

  // Arrow button between two cards (a straight link): the line it sits on and its centre. `name` picks the timing in the CSS.
  function hop(name, x1, x2, y) {
    var cx = Math.round((x1 + x2) / 2);
    return '<g class="hhs-link hhs-link-' + name + '"><line pathLength="1" x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '"/>' +
      '<circle class="hhs-ping" cx="' + cx + '" cy="' + y + '" r="26"/><circle class="hhs-node" cx="' + cx + '" cy="' + y + '" r="26"/>' +
      '<path class="hhs-go" pathLength="1" d="M' + (cx - 11) + ' ' + y + 'h22m-8-8 8 8-8 8"/></g>';
  }
  function links() {
    return '<svg class="hhs-links" viewBox="0 0 940 627" aria-hidden="true" focusable="false">' +
      hop('a', 429, 498, 143) +
      // Add Knowledge (bottom edge) down, left along the gap, down onto Configure Actions
      '<g class="hhs-link hhs-link-bend"><path class="hhs-bend" pathLength="1" d="M722 272V283Q722 309 696 309H195Q169 309 169 335V347"/><path class="hhs-go" pathLength="1" d="M160 338l9 10 9-10"/></g>' +
      hop('b', 431, 502, 492) + '</svg>';
  }

  function build() {
    section = document.createElement('section');
    section.id = 'ai-agent-studio-preview';
    section.className = 'hhs';
    section.setAttribute('data-track-view', 'agent_studio_preview');
    section.setAttribute('aria-labelledby', 'hhs-title');
    var steps = STEPS.map(function (s, i) {
      return '<li class="hhs-step hhs-step-' + (i + 1) + '" data-step="' + s.key + '"><div class="hhs-card">' +
        '<span class="hhs-ico">' + icon(s.icon, 1.7) + '</span>' +
        '<h3>' + s.title + '</h3><p>' + lines(s.text) + '</p></div></li>';
    }).join('');
    section.innerHTML =
      '<div class="hhs-wrap">' +
        '<div class="hhs-intro">' +
          '<p class="hhs-eyebrow">' + icon('sparkle') + '<span>AI Agent Studio</span></p>' +
          '<h2 id="hhs-title">Design. Train.<br> Deploy. Your<br> <em>AI Workforce.</em></h2>' +
          '<p class="hhs-lead">Define roles, connect enterprise knowledge, configure tools, test conversations and deploy with control.</p>' +
          '<a class="hhs-explore" href="/ai-agent-studio" data-track-item="explore_agent_studio"><span>Explore Agent Studio</span>' + icon('arrow', 2.2) + '</a>' +
        '</div>' +
        '<div class="hhs-art"><div class="hhs-stage"><ol class="hhs-steps" aria-label="How an AI employee goes live">' + steps + '</ol>' + links() + '</div></div>' +
      '</div>';
  }

  // The reveal plays when the section is mostly on screen and plays again each time it comes back into view (it resets while fully off
  // screen, so nothing flashes). Without IntersectionObserver, or with reduced motion, the cards and arrows are simply shown.
  function reveal() {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    section.classList.add('is-motion');
    var io = new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      if (e.intersectionRatio >= 0.45) section.classList.add('is-in');
      else if (e.intersectionRatio === 0) section.classList.remove('is-in');
    }, { threshold: [0, 0.45] });
    io.observe(section.querySelector('.hhs-art'));
  }

  function place() {
    var anchor = document.getElementById('integrations-workflows');
    if (!anchor || !anchor.parentNode) return false;
    if (!section) { build(); reveal(); }
    if (anchor.nextElementSibling !== section) anchor.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    // The page's own code can redraw the area around the section: put it back where it belongs.
    new MutationObserver(function () {
      var anchor = document.getElementById('integrations-workflows');
      if (!section.isConnected || !anchor || anchor.nextElementSibling !== section) place();
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
