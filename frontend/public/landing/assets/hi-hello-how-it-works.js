/* Reference conversation-to-execution overview. Illustrative UI only; never starts a voice session. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {
    bolt: '<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    phone: '<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    circlecheck: '<circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>',
    book: '<path d="M12 5C8 2 4 2 2 3v17c3-1 6-1 10 2 4-3 7-3 10-2V3c-2-1-6-1-10 2Zm0 0v17"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="4"/><path d="M3 5v7c0 5 18 5 18 0V5M3 12v7c0 5 18 5 18 0v-7"/>',
    shield: '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    whatsapp: '<path d="m3 21 1.5-5A9 9 0 1 1 8 20l-5 1Z"/><path d="M8 7c0 5 4 9 8 9l1-2-3-1-1 1a9 9 0 0 1-3-3l1-1-1-3H8Z"/>',
    chat: '<path d="M21 4H3v14h5l-1 4 6-4h8V4Z"/><path d="M7 10h.01M12 10h.01M17 10h.01" stroke-width="2.7"/>',
    cloud: '<path d="M7 20a6 6 0 1 1-1-12 7 7 0 0 1 13 1 5.5 5.5 0 0 1-1 11H7Z"/>',
    code: '<path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 2l-4 20"/>',
    link: '<path d="m9 15 6-6m-8 4-3 3a4 4 0 0 0 6 6l4-4m-4-8 4-4a4 4 0 0 1 6 6l-3 3"/>',
    bell: '<path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4ZM10 21h4M12 1v2"/>',
    file: '<path d="M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8"/>',
    arrow: '<path d="M3 12h18m-6-6 6 6-6 6"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
    play: '<path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke="none"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  function step(number, title, description, name) {
    return '<header class="hhw-step-header"><span class="hhw-step-icon is-' + number + '">' + icon(name) + '</span><div><h3><span class="hhw-number">' + number + '</span><span>' + title + '</span></h3><p>' + description + '</p></div></header>';
  }
  function wave() {
    return '<span class="hhw-wave" aria-hidden="true">' + [8,14,24,18,31,22,38,29,18,24,35,27,17,12,19,9].map(function (h,i) {
      return '<i style="--bar-height:' + h + 'px;--bar-delay:-' + (i*.13).toFixed(2) + 's"></i>';
    }).join('') + '</span>';
  }
  function funnel() {
    return '<svg class="hhw-flow-ribbons" viewBox="0 0 1000 500" preserveAspectRatio="none" fill="none" aria-hidden="true"><defs>' +
      '<linearGradient id="hhw-blue-ribbon" x1="250" y1="250" x2="500" y2="250" gradientUnits="userSpaceOnUse"><stop stop-color="#b3e5fc" stop-opacity=".35"/><stop offset=".48" stop-color="#67d3f8" stop-opacity=".7"/><stop offset="1" stop-color="#00b9ed" stop-opacity=".95"/></linearGradient>' +
      '<linearGradient id="hhw-green-ribbon" x1="500" y1="250" x2="750" y2="250" gradientUnits="userSpaceOnUse"><stop stop-color="#22df83" stop-opacity=".85"/><stop offset=".5" stop-color="#7cebb4" stop-opacity=".75"/><stop offset="1" stop-color="#bef6e5" stop-opacity=".3"/></linearGradient>' +
      '</defs><path class="hhw-funnel-blue" d="M250 0C345 65 345 230 500 230V270C345 270 345 435 250 500V0Z" fill="url(#hhw-blue-ribbon)"/>' +
      '<path class="hhw-funnel-green" d="M500 230C655 230 655 65 750 0V500C655 435 655 270 500 270V230Z" fill="url(#hhw-green-ribbon)"/>' +
      '<path d="M250 22C345 87 345 239 500 239M500 261C655 261 655 413 750 478" stroke="#fff" stroke-opacity=".55" stroke-width="1.4"/>' +
      '<path class="hhw-ribbon-line" d="M280 250H375M610 250H690" stroke="#fff" stroke-opacity=".95" stroke-width="2.4" stroke-dasharray="62 7 4 7"/>' +
      '<path d="M365 237L380 250 365 263M638 231L660 250 638 269" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function build() {
    section = document.createElement('section');
    section.className = 'hhw'; section.id = 'how-hi-hello-works';
    section.setAttribute('data-track-view', 'how_it_works'); section.setAttribute('aria-labelledby', 'hhw-title');
    section.innerHTML = '<div class="hhw-wrap"><div class="hhw-intro">' +
      '<p class="hhw-eyebrow">' + icon('bolt') + '<span>Execution</span></p>' +
      '<h2 id="hhw-title">From<br> Conversation.<br> To <em>Execution.</em></h2>' +
      '<p class="hhw-lead">One intelligent system that understands customer conversations, connects your business systems and takes authorized actions.</p>' +
      '<a class="hhw-cta" href="#enterprise-integrations" data-track-item="explore_workflows" data-track-detail="how_it_works">Explore Workflows ' + icon('arrow') + '</a></div>' +
      '<div class="hhw-stages">' +
      '<div class="hhw-stage hhw-converse">' + step('01', 'Converse', 'Meet and engage customers across channels', 'phone') +
      '<div class="hhw-channel-cards"><div class="hhw-channel hhw-voice"><span class="hhw-channel-icon">' + icon('phone') + '</span><div><h4>Voice Call</h4><div class="hhw-playback">' + wave() + '<span class="hhw-time">00:24</span><button class="hhw-pause" type="button" aria-label="Pause illustrative animation" aria-pressed="false">' + icon('pause') + '</button></div></div></div>' +
      '<div class="hhw-channel hhw-whatsapp"><span class="hhw-channel-icon">' + icon('whatsapp') + '</span><div><h4>WhatsApp</h4><div class="hhw-message"><p>Could you help me<br>with a request?</p><small>10:24 AM <span>✓✓</span></small></div></div></div>' +
      '<div class="hhw-channel hhw-chat"><span class="hhw-channel-icon">' + icon('chat') + '</span><div><h4>Web Chat</h4><span class="hhw-typing" aria-label="Sample customer typing"><i></i><i></i><i></i></span></div></div></div></div>' +
      '<div class="hhw-stage hhw-understand">' + step('02', 'Understand &amp; Connect', 'Make sense of intent, bring context and connect your systems', 'layers') +
      '<div class="hhw-context"><div>' + icon('book') + '<span>Knowledge</span></div><div>' + icon('database') + '<span>Context</span></div><div>' + icon('shield') + '<span>Policy &amp; Rules</span></div></div>' +
      '<div class="hhw-core">' + funnel() + '<svg class="hhw-core-links" viewBox="0 0 360 300" preserveAspectRatio="none" fill="none" aria-hidden="true"><path d="M50 0 180 150 50 300m130-300v300M310 0 180 150l130 150" stroke="#78cafa" stroke-width="1.4" stroke-dasharray="5 5"/></svg><div class="hhw-core-halo"></div><div class="hhw-core-disc"><span class="hhw-brand-symbol"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt="Hi &amp; Hello"></span></div></div>' +
      '<div class="hhw-business"><h4>' + icon('link') + '<span>Your Business Systems <small>(Integrations)</small></span></h4><ul aria-label="Business integrations"><li><span class="hhw-sap">SAP</span></li><li>' + icon('layers') + '<span>ERP</span></li><li>' + icon('cloud') + '<span>CRM</span></li><li>' + icon('code') + '<span>APIs</span></li></ul></div></div>' +
      '<div class="hhw-stage hhw-act">' + step('03', 'Act &amp; Follow Through', 'Execute the right action, update systems and keep customers informed', 'circlecheck') +
      '<div class="hhw-output"><div class="hhw-complete"><span>' + icon('check') + '</span><h4>Request processed</h4></div><ul class="hhw-checkpoints"><li><span>' + icon('check') + '</span>Business record updated</li><li><span>' + icon('check') + '</span>Confirmation sent</li></ul>' +
      '<p class="hhw-audit">' + icon('file') + '<span>Audit reference: DEMO-2048</span></p>' +
      '<div class="hhw-notice"><span class="hhw-notice-icon">' + icon('bell') + '</span><div><h4>Customer notified</h4><p>Your request has been processed.</p></div></div></div></div></div>' +
      '</div>';
    var pause = section.querySelector('.hhw-pause');
    pause.addEventListener('click', function () {
      var paused = section.classList.toggle('is-paused');
      pause.setAttribute('aria-pressed', String(paused));
      pause.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' illustrative animation');
      pause.innerHTML = icon(paused ? 'play' : 'pause');
    });
  }
  function place() {
    var employees = document.getElementById('ai-agents-platform');
    if (!employees || !employees.parentNode) return false;
    if (!section) build();
    if (employees.nextElementSibling !== section) employees.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () {
      var employees = document.getElementById('ai-agents-platform');
      if (!section.isConnected || !employees || employees.nextElementSibling !== section) place();
    }).observe(document.body, { childList:true, subtree:true });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
      section.classList.toggle('is-active', entries[0].isIntersecting);
    }, { threshold:0 }).observe(section);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
