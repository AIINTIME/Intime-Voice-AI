/* Additional platform showcase. Keeps the existing Try Our AI Agents section and its demo handlers intact. */
(function () {
  'use strict';
  if (window.__hhAgentsPlatform) return;
  window.__hhAgentsPlatform = true;

  var ASSETS = '/assets/agents/';
  var ICONS = {
    play: '<path d="m9 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',
    box: '<path d="m12 2 10 5v10l-10 5-10-5V7l10-5Zm0 10v10M2 7l10 5 10-5M7 4.5l10 5V14"/>',
    chat: '<path d="M21 11.5a9 9 0 0 1-9 9 11 11 0 0 1-4-.8L3 21l1.3-5a9 9 0 1 1 16.7-4.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01" stroke-width="3"/>',
    task: '<path d="m14 2-10 12h7l-1 8 10-12h-7l1-8Z"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 11 10 5 10-5M2 18l10 5 10-5"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
    phone: '<path d="M3 15v-4c4-5 14-5 18 0v4h-5v-3a11 11 0 0 0-8 0v3H3Z" fill="currentColor" stroke="none"/>',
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
      return '<rect x="' + (i * 10 + 2) + '" y="' + (32 - h / 2) + '" width="5" height="' + h + '" rx="2.5" opacity="' + (Math.min(1, .24 + Math.min(i, 21 - i) * .1)) + '"/>';
    }).join('') + '</svg>';
  }
  function voiceIcon() {
    return '<svg class="hha-wave" viewBox="0 0 38 34" fill="currentColor" aria-hidden="true">' + [6, 16, 26, 17, 32, 15, 6].map(function (h, i) {
      return '<rect x="' + (i * 5 + 2) + '" y="' + ((34 - h) / 2) + '" width="3" height="' + h + '" rx="1.5"/>';
    }).join('') + '</svg>';
  }
  var portraits = ['order-agent.webp', 'admission-advisor.webp', 'property-agent.webp'];
  var voiceAgents = [
    { name: 'Order Tracking Agent', slug: 'order-tracking', text: 'Track orders, share delivery status, and resolve queries 24/7.' },
    { name: 'Admission Advisor', slug: 'admissions', text: 'Guide applicants, answer questions, and simplify the admission journey.' },
    { name: 'Real Estate Agent', slug: 'real-estate', text: 'Capture leads, share property details, and schedule site visits.' },
    { name: 'Receptionist for Hotels', slug: 'hotel-receptionist', text: 'Handle reservations, guest requests, and front-desk calls.' },
    { name: 'Citizen Helpline', slug: 'citizen-helpline', text: 'Answer citizens’ queries and route service requests, 24/7.' },
    { name: 'Sahos – Women’s Safety Agent', slug: 'sahosh', text: 'Offer instant safety support, practical guidance, and quick escalation to help.' }
  ];
  var categories = [
    { key: 'voice', label: 'Voice Agents', icon: 'mic' },
    { key: 'chat', label: 'Chat Agents', icon: 'chat', items: [
      { name: 'Customer Support', text: 'Explore answers and assistance across your customer conversations.', icon: 'chat' },
      { name: 'Lead Qualification', text: 'Explore conversational journeys that understand customer needs.', icon: 'layers' },
      { name: 'Booking Assistant', text: 'Discuss a chat experience for appointments and enquiries.', icon: 'box' }
    ] },
    { key: 'task', label: 'Task Agents', icon: 'task', items: [
      { name: 'Order Workflows', text: 'Connect conversations with order updates and service requests.', icon: 'box' },
      { name: 'Appointment Scheduling', text: 'Discuss workflows for bookings, reminders, and follow-ups.', icon: 'task' },
      { name: 'Lead Follow-up', text: 'Explore connected workflows for your sales and customer teams.', icon: 'layers' }
    ] },
    { key: 'custom', label: 'Custom Agents', icon: 'layers', items: [
      { name: 'Your Voice Agent', text: 'Configure your agent’s voice, instructions, and knowledge.', icon: 'mic', build: true },
      { name: 'Your Business Knowledge', text: 'Build around the information and processes your team uses.', icon: 'layers', build: true },
      { name: 'Your Connected Workflow', text: 'Discuss an agent tailored to your systems and business needs.', icon: 'box' }
    ] }
  ];
  var section = null, tab = 0, page = 0, selectedSlug = 'admissions';
  function portrait(agent) {
    var index = voiceAgents.indexOf(agent);
    return ASSETS + portraits[index < 3 ? Math.max(index, 0) : index === 4 ? 0 : 1];
  }
  function live() { return '<span class="hha-live"><span aria-hidden="true"></span>Live</span>'; }
  function build() {
    var sec = document.createElement('section');
    sec.className = 'hha'; sec.id = 'ai-agents-platform';
    sec.setAttribute('aria-labelledby', 'hha-title');
    sec.innerHTML = '<div class="hha-soundscape" aria-hidden="true"></div><div class="hha-wrap">' +
      '<div class="hha-top"><div class="hha-copy">' +
      '<p class="hha-badge">' + voiceIcon() + '<span>AI Agents Platform</span></p>' +
      '<h2 id="hha-title">Production-Ready<br>AI Agents for <span>Real Business</span></h2>' +
      '<p class="hha-lead">Deploy human-like voice and chat agents that work alongside<br class="hha-desktop-break"> your team — 24/7, at scale.</p>' +
      '<div class="hha-actions"><button type="button" class="hha-button hha-primary" data-hha-explore>' + icon('play') + 'Explore Agents</button>' +
      '<a class="hha-button hha-secondary" href="/agent-studio/agents/new">' + icon('box') + 'Build Your Own</a></div></div>' +
      '<div class="hha-portrait-stage"><div class="hha-portrait" role="group" aria-label="Admission Advisor voice demo">' +
      '<img class="hha-portrait-image" src="' + ASSETS + 'admission-advisor.webp" alt="AI advisor wearing a headset" width="640" height="640" loading="lazy" decoding="async">' +
      '<div class="hha-portrait-top">' + live() + '<span class="hha-preview-label">Voice demo</span></div>' +
      '<div class="hha-portrait-bottom">' + wave(true) +
      '<div class="hha-portrait-controls"><span class="hha-control-decoration" aria-hidden="true">' + icon('mic') + '</span>' +
      '<button type="button" class="hha-main-play" data-hha-featured aria-label="Try Admission Advisor live voice demo">' + icon('play') + '</button>' +
      '<span class="hha-control-decoration hha-hangup" aria-hidden="true">' + icon('phone') + '</span></div></div></div></div></div>' +
      '<div class="hha-category-line"><div class="hha-tabs" role="tablist" aria-label="Agent categories">' + categories.map(function (c, i) {
        return '<button type="button" role="tab" id="hha-tab-' + c.key + '" aria-controls="hha-panel" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? '0' : '-1') + '" data-hha-tab="' + i + '">' + (i === 0 ? voiceIcon() : icon(c.icon)) + '<span>' + c.label + '</span></button>';
      }).join('') + '</div></div>' +
      '<div class="hha-catalog" id="hha-catalog"><button type="button" class="hha-carousel-arrow hha-prev" data-hha-step="-1" aria-label="Previous agents">' + icon('left') + '</button>' +
      '<div id="hha-panel" class="hha-cards" role="tabpanel" aria-labelledby="hha-tab-voice" tabindex="0"></div>' +
      '<button type="button" class="hha-carousel-arrow hha-next" data-hha-step="1" aria-label="Next agents">' + icon('right') + '</button></div>' +
      '<div class="hha-pagination" role="group" aria-label="Agent pages"></div><p class="hha-status" role="status" aria-live="polite" aria-atomic="true"></p></div>';
    wire(sec);
    return sec;
  }
  function render() {
    if (!section) return;
    var voice = tab === 0, items = voice ? voiceAgents : categories[tab].items;
    var pages = voice ? Math.ceil(items.length / 2) : 1;
    page = ((page % pages) + pages) % pages;
    var shown = voice ? [0, 1, 2].map(function (offset) { return items[(page * 2 + offset) % items.length]; }) : items;
    section.querySelectorAll('[data-hha-tab]').forEach(function (el, i) {
      el.setAttribute('aria-selected', String(tab === i)); el.tabIndex = tab === i ? 0 : -1;
    });
    var panel = section.querySelector('.hha-cards');
    panel.setAttribute('aria-labelledby', 'hha-tab-' + categories[tab].key);
    panel.innerHTML = shown.map(function (a, i) {
      var selected = voice ? a.slug === selectedSlug : i === 1;
      return '<article class="hha-card' + (selected ? ' is-selected' : '') + '"><div class="hha-card-top">' +
        (voice ? '<img class="hha-avatar" src="' + portrait(a) + '" alt="" width="120" height="120" loading="lazy">' : '<span class="hha-agent-icon" aria-hidden="true">' + icon(a.icon) + '</span>') +
        '<div class="hha-card-copy">' + (voice ? live() : '<span class="hha-type">' + esc(categories[tab].label) + '</span>') +
        '<h3>' + esc(a.name) + '</h3><p>' + esc(a.text) + '</p></div></div><div class="hha-card-bottom">' +
        (voice ? wave(false) + '<span class="hha-demo-label">Try live</span><button type="button" class="hha-card-play" data-hha-demo="' + esc(a.slug) + '" aria-label="Try ' + esc(a.name) + ' live voice demo">' + icon('play') + '</button>' :
        '<a class="hha-card-link" href="' + (a.build ? '/agent-studio/agents/new' : '/contact-sales') + '">' + (a.build ? 'Build your agent' : 'Talk to our team') + icon('arrow') + '</a>') + '</div></article>';
    }).join('');
    section.querySelectorAll('[data-hha-step]').forEach(function (el) { el.hidden = pages === 1; });
    section.querySelector('.hha-pagination').innerHTML = Array.from({ length: pages }, function (_, i) {
      return '<button type="button" class="hha-page' + (i === page ? ' is-current' : '') + '" data-hha-page="' + i + '" aria-label="Show agent page ' + (i + 1) + '" aria-current="' + (i === page ? 'true' : 'false') + '"></button>';
    }).join('');
    section.querySelector('.hha-status').textContent = categories[tab].label + ', page ' + (page + 1) + ' of ' + pages + ': ' + shown.map(function (a) { return a.name; }).join(', ');
  }
  // Delegate to the existing voice-demo UI. Opening it never starts a call automatically.
  function openDemo(slug) {
    var agent = voiceAgents.find(function (a) { return a.slug === slug; });
    if (!agent) return;
    selectedSlug = slug;
    var original = document.querySelector('.hhv-play[data-slug="' + slug + '"]');
    if (original) original.click();
    else {
      var trigger = document.createElement('button');
      trigger.type = 'button'; trigger.className = 'hhv-play'; trigger.hidden = true;
      trigger.setAttribute('data-slug', slug); trigger.setAttribute('data-name', agent.name);
      document.body.appendChild(trigger); trigger.click(); trigger.remove();
    }
    if (tab === 0) render();
  }
  function chooseTab(index, focus) {
    tab = (index + categories.length) % categories.length; page = 0; render();
    if (focus) section.querySelector('[data-hha-tab="' + tab + '"]').focus();
  }
  function wire(sec) {
    sec.addEventListener('click', function (e) {
      var control = e.target.closest('button');
      if (!control) return;
      if (control.hasAttribute('data-hha-tab')) chooseTab(Number(control.getAttribute('data-hha-tab')), false);
      else if (control.hasAttribute('data-hha-step')) { page += Number(control.getAttribute('data-hha-step')); render(); }
      else if (control.hasAttribute('data-hha-page')) { page = Number(control.getAttribute('data-hha-page')); render(); }
      else if (control.hasAttribute('data-hha-demo')) openDemo(control.getAttribute('data-hha-demo'));
      else if (control.hasAttribute('data-hha-featured')) openDemo('admissions');
      else if (control.hasAttribute('data-hha-explore')) {
        chooseTab(0, false);
        sec.querySelector('.hha-category-line').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        sec.querySelector('[data-hha-tab="0"]').focus({ preventScroll: true });
      }
    });
    sec.querySelector('.hha-tabs').addEventListener('keydown', function (e) {
      var current = e.target.closest('[data-hha-tab]'); if (!current) return;
      var i = Number(current.getAttribute('data-hha-tab'));
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault(); chooseTab(e.key === 'Home' ? 0 : e.key === 'End' ? categories.length - 1 : i + (e.key === 'ArrowRight' ? 1 : -1), true);
      }
    });
    sec.querySelector('.hha-catalog').addEventListener('keydown', function (e) {
      if (tab !== 0 || e.target !== sec.querySelector('.hha-cards')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); page += e.key === 'ArrowRight' ? 1 : -1; render(); }
    });
  }
  var attempts = 0, pending = false;
  function place() {
    var hero = document.querySelector('section[data-track-section="hero"]');
    if (!hero || !hero.parentNode || !hero.querySelector('.hx-wrap')) return false;
    if (!section) { section = build(); render(); }
    if (hero.nextElementSibling !== section) hero.parentNode.insertBefore(section, hero.nextSibling);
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
  fetch('/mockup-data/voice-agents', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('agents'); return r.json(); }).then(function (data) {
    if (!Array.isArray(data.agents)) return;
    var agents = data.agents.filter(function (a) { return a && typeof a.slug === 'string' && /^[a-z0-9-]+$/.test(a.slug) && typeof a.name === 'string' && typeof a.text === 'string'; });
    if (agents.length >= 3) { voiceAgents = agents; render(); }
  }).catch(function () { /* The matching local catalog remains available. */ });
})();
