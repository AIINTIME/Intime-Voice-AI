/* Connected execution layer, directly after the unified workspace. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {
    phone: '<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    whatsapp: '<path d="m3 21 1.5-5A9 9 0 1 1 8 20l-5 1Z"/><path d="M8 7c0 5 4 9 8 9l1-2-3-1-1 1a9 9 0 0 1-3-3l1-1-1-3H8Z"/>',
    chat: '<path d="M21 4H3v14h5l-1 4 6-4h8V4Z"/><path d="M7 10h.01M12 10h.01M17 10h.01" stroke-width="2.8"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="4"/><path d="M3 5v7c0 5 18 5 18 0V5M3 12v7c0 5 18 5 18 0v-7"/>',
    workflow: '<circle cx="12" cy="4" r="3"/><circle cx="4" cy="20" r="3"/><circle cx="20" cy="20" r="3"/><path d="M12 7v6m0 0-6 4m6-4 6 4"/>',
    shield: '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    bolt: '<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    people: '<circle cx="9" cy="7" r="4"/><path d="M2 22v-3a7 7 0 0 1 14 0v3M16 3a4 4 0 0 1 0 8m3 4a6 6 0 0 1 3 5v2"/>',
    headset: '<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h4v-7H4Zm16 0h2v7h-4v-7h2Zm0 7c0 3-3 3-6 3"/>',
    payment: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20M6 15h4"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M7 2v5m10-5v5M3 10h18M7 14h10m-10 4h10"/>',
    code: '<path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 2l-4 20"/>',
    sparkle: '<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z"/>',
    cube: '<path d="m12 2 10 5v10l-10 5-10-5V7l10-5Zm0 10L2 7m10 5 10-5m-10 5v10M7 4.5l10 5v5"/>',
    user: '<circle cx="12" cy="6" r="4"/><path d="M3 22v-3a9 9 0 0 1 18 0v3H3Z"/>',
    file: '<path d="M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8"/>',
    lock: '<rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v3"/>',
    globe: '<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>',
    arrow: '<path d="M3 12h18m-6-6 6 6-6 6"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
  }
  function tile(item, index) {
    return '<li class="hho-tile' + (item[2] ? ' is-' + item[2] : '') + '" style="--hho-delay:' + index * .3 + 's">' + icon(item[0]) + '<span>' + item[1] + '</span></li>';
  }
  function lines(kind) {
    var d, arrows;
    if (kind === 'channels') {
      d = 'M177.5 0v16q0 18 20 18h285q18 0 18 18v10M392.5 0v16q0 18 20 18h70q18 0 18 18v10M607.5 0v16q0 18-20 18h-69q-18 0-18 18v10M822.5 0v16q0 18-20 18H518q-18 0-18 18v10';
      arrows = 'm494 55 6 7 6-7';
    } else if (kind === 'branches') {
      d = 'M500 0v10q0 18-20 18H282q-18 0-18 18v8M500 0v10q0 18 20 18h232q18 0 18 18v8';
      arrows = 'M258 47L264 54 270 47M764 47L770 54 776 47';
    } else {
      d = 'M1 62Q1 40 28 40h448q24 0 24-24V4M500 16q0 24 24 24h448q27 0 27 22';
      arrows = 'm492 12 8-8 8 8';
    }
    return '<div class="hho-links hho-links-' + kind + '" aria-hidden="true"><svg viewBox="0 0 1000 64" preserveAspectRatio="none" fill="none"><path d="' + d + '"/><path class="hho-signal" d="' + d + '"/><path d="' + arrows + '"/></svg></div>';
  }
  function build() {
    section = document.createElement('section');
    section.id = 'integrations-workflows'; section.className = 'hho';
    section.setAttribute('data-track-view', 'orchestrated_execution');
    section.setAttribute('aria-labelledby', 'hho-title');
    section.innerHTML = '<div class="hho-wrap"><div class="hho-intro">' +
      '<p class="hho-eyebrow">' + icon('layers') + '<span>Integrations &amp; Workflows</span></p>' +
      '<h2 id="hho-title">Connect Every<br> System.<br><em>Govern Every Action.</em></h2>' +
      '<p class="hho-lead">Bring voice, WhatsApp, web chat and business systems into one orchestrated execution layer — with model flexibility, approvals and enterprise control.</p>' +
      '<ul class="hho-highlights" aria-label="Platform capabilities">' + [
        ['layers', 'Enterprise<br>Integrations'], ['cube', 'Optional<br>Private LLM'], ['shield', 'Security &amp;<br>Governance']
      ].map(tile).join('') + '</ul>' +
      '<a class="hho-cta" href="#enterprise-integrations" data-track-item="explore_integrations" data-track-detail="orchestrated_execution">Explore Integrations ' + icon('arrow') + '</a></div>' +
      '<div class="hho-diagram" role="group" aria-label="Channels connect to a governed execution layer, business systems and AI models">' +
      '<ul class="hho-channels" aria-label="Communication channels">' + [
        ['phone', 'Voice'], ['whatsapp', 'WhatsApp', 'whatsapp'], ['chat', 'Web Chat'], ['mail', 'Email']
      ].map(tile).join('') + '</ul>' + lines('channels') +
      '<div class="hho-engine"><ul aria-label="Execution layer">' + [
        ['layers', 'Conversation<br>Router'], ['database', 'Memory &amp;<br>Context'], ['workflow', 'Workflow<br>Engine'], ['shield', 'Human<br>Approval'], ['bolt', 'Action<br>Executor']
      ].map(tile).join('') + '</ul></div>' + lines('branches') +
      '<div class="hho-branches"><ul class="hho-systems" aria-label="Connected business systems">' + [
        ['grid', 'SAP'], ['database', 'ERP'], ['people', 'CRM'], ['headset', 'Helpdesk'], ['payment', 'Payments'], ['calendar', 'Calendars'], ['code', 'APIs']
      ].map(tile).join('') + '</ul><div class="hho-model-group"><ul class="hho-models" aria-label="AI model flexibility">' + [
        ['sparkle', 'Frontier<br>Models'], ['layers', 'Private<br>LLM', 'private'], ['cube', 'Fine-Tuned<br>Models'], ['database', 'Knowledge<br>Base /<br>RAG', 'private']
      ].map(tile).join('') + '</ul><div class="hho-model-notes"><p>Optional for sensitive<br>deployments</p><p>Grounded on enterprise<br>documents and data</p></div></div></div>' +
      lines('foundation') + '<ul class="hho-controls" aria-label="Enterprise security and governance controls">' + [
        ['user', 'Identity &amp;<br>SSO'], ['layers', 'Role-Based<br>Access'], ['file', 'Audit<br>Trails'], ['lock', 'Encryption'], ['globe', 'Data<br>Residency'], ['shield', 'Policy<br>Controls']
      ].map(tile).join('') + '</ul></div></div>';
  }
  function place() {
    var workspace = document.getElementById('omnichannel-workspace');
    if (!workspace || !workspace.parentNode) return false;
    if (!section) build();
    if (workspace.nextElementSibling !== section) workspace.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () {
      var workspace = document.getElementById('omnichannel-workspace');
      if (!section.isConnected || !workspace || workspace.nextElementSibling !== section) place();
    }).observe(document.body, { childList:true, subtree:true });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
      section.classList.toggle('is-active', entries[0].isIntersecting);
    }, { threshold:0 }).observe(section);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
