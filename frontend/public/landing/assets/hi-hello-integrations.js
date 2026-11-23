/* Enterprise integrations, mounted immediately before the industry showcase. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {
    headset: '<path d="M4 14v-3a8 8 0 0 1 16 0v3M20 19v1a2 2 0 0 1-2 2h-4"/><rect x="2" y="12" width="5" height="8" rx="2"/><rect x="17" y="12" width="5" height="8" rx="2"/>',
    sparkle: '<path d="M8 2c0 5-1 6-6 6 5 0 6 1 6 6 0-5 1-6 6-6-5 0-6-1-6-6Zm9 9c0 4-1 5-5 5 4 0 5 1 5 5 0-4 1-5 5-5-4 0-5-1-5-5ZM18 2v5m-2.5-2.5h5"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    phone: '<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    whatsapp: '<path d="M21 11.5a9 9 0 0 1-13 8L2 22l2-6a9 9 0 1 1 17-4.5Z"/><path d="m9 7-2 1c0 4 3 7 7 8l2-2-3-1-1 1-3-3 1-1-1-3Z"/>',
    chat: '<path d="M21 4H3v14h5l-1 4 6-4h8V4Z"/><path d="M7 10h.01M12 10h.01M17 10h.01" stroke-width="2.7"/>',
    email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7M3 18l6-6m6 0 6 6"/>',
    sms: '<rect x="3" y="3" width="18" height="15" rx="2"/><path d="m7 18-2 4m3-14h8m-8 5h5"/>',
    code: '<path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 2l-4 20"/>',
    voice: '<path d="M2 10v4m4-8v12m4-16v20m4-16v12m4-14v16m4-10v4"/>',
    cloud: '<path d="M7 20a6 6 0 1 1-1-12 7 7 0 0 1 13 1 5.5 5.5 0 0 1-1 11H7Z"/>',
    people: '<circle cx="9" cy="6" r="4"/><path d="M1 22v-3a8 8 0 0 1 16 0v3M17 3a4 4 0 0 1 0 8m2 3a7 7 0 0 1 4 6v2"/>',
    chart: '<path d="M2 22h20M5 18v-6m5 6V8m5 10V4m5 14V1"/>',
    network: '<circle cx="12" cy="4" r="3"/><circle cx="4" cy="20" r="3"/><circle cx="20" cy="20" r="3"/><path d="m10 7-5 10m9-10 5 10"/>',
    shield: '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    cart: '<path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/>',
    box: '<path d="m12 2 10 5v12l-10 5L2 19V7l10-5Zm-10 5 10 5 10-5M12 12v12M7 4l10 5v5"/>',
    file: '<path d="M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8"/>',
    link: '<path d="m9 15 6-6m-8 4-3 3a4 4 0 0 0 6 6l4-4m-4-8 4-4a4 4 0 0 1 6 6l-3 3"/>',
    truck: '<path d="M2 4h12v14H2V4Zm12 5h5l3 5v4h-8"/><circle cx="6" cy="20" r="2"/><circle cx="18" cy="20" r="2"/>',
    bolt: '<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    infinity: '<path d="M12 12C8 3 1 5 1 12s7 9 11 0 11-7 11 0-7 9-11 0Z"/>',
    arrow: '<path d="M3 12h18m-6-6 6 6-6 6"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  var channels = [
    ['phone', 'Voice Calls', 'blue', 'voice'], ['whatsapp', 'WhatsApp', 'green', 'chat'],
    ['chat', 'Web Chat', 'purple', 'chat'], ['email', 'Email', 'amber', 'email'],
    ['sms', 'SMS', 'pink', 'sms'], ['code', 'APIs / Widgets', 'blue', 'layers']
  ];
  var systems = [
    ['sap', 'SAP', 'S/4HANA · ECC · BTP', 'blue'],
    ['layers', 'ERP', 'Oracle · Microsoft · Others', 'purple'],
    ['cloud', 'CRM', 'Salesforce · Dynamics · Zoho', 'cyan'],
    ['people', 'HR &amp; HCM', 'SuccessFactors · Workday · Others', 'green'],
    ['chart', 'Data &amp; Analytics', 'Power BI · Tableau · Data Warehouse', 'blue'],
    ['network', 'Workflow &amp; Automation', 'n8n · Make · Zapier · Custom APIs', 'purple']
  ];
  var workflow = [
    ['cart', 'Customer order', '(Voice / WhatsApp)'], ['box', 'Check inventory /<br>price / credit', ''],
    ['file', 'Create order', '(in SAP / ERP)'], ['link', 'Send confirmation<br>&amp; payment link', '(WhatsApp / SMS)'],
    ['truck', 'Update &amp; notify', '(Order · Dispatch · Delivery)']
  ];
  var benefits = [
    ['infinity', 'Deep System Integration', 'Works with your existing SAP, ERP, CRM and business applications', 'blue'],
    ['bolt', 'Automate Real Work', 'Create, update, approve and sync data across your systems', 'blue'],
    ['shield', 'Secure &amp; Compliant', 'Enterprise-grade security, access control and audit trails', 'green'],
    ['chart', 'Scalable &amp; Flexible', 'From a single workflow to enterprise-wide automation', 'green']
  ];
  function connectors() {
    var lines = '';
    for (var i = 0; i < 6; i++) {
      var y = 33 + i * 76, hubY = 202 + i * 8;
      var left = 'M336 ' + y + 'C410 ' + y + ' 400 ' + hubY + ' 500 ' + hubY;
      var right = 'M700 ' + hubY + 'C800 ' + hubY + ' 790 ' + y + ' 864 ' + y;
      lines += '<path class="hhn-wire" d="' + left + '"/><path class="hhn-wire" d="' + right + '"/>' +
        '<path class="hhn-signal" style="animation-delay:' + (-i * .55) + 's" d="' + left + '"/><path class="hhn-signal" style="animation-delay:' + (-i * .55 - 2) + 's" d="' + right + '"/>' +
        '<circle cx="336" cy="' + y + '" r="4"/><circle cx="864" cy="' + y + '" r="4"/>';
    }
    return '<svg class="hhn-connections" viewBox="0 0 1200 446" preserveAspectRatio="none" fill="none" aria-hidden="true">' + lines + '</svg>';
  }
  function build() {
    section = document.createElement('section');
    section.className = 'hhn'; section.id = 'enterprise-integrations';
    section.setAttribute('data-track-view', 'enterprise_integrations');
    section.setAttribute('aria-labelledby', 'hhn-title');
    section.innerHTML = '<div class="hhn-wrap"><header class="hhn-heading">' +
      '<p class="hhn-eyebrow">' + icon('layers') + '<span>Enterprise Integrations &amp; Automation</span></p>' +
      '<h2 id="hhn-title">Connect Conversations to<br><span>Your Business Systems</span></h2>' +
      '<p class="hhn-lead">Turn every customer conversation into real business action. Hi &amp; Hello<br class="hhn-desktop-break"> integrates with your core systems and automates end-to-end workflows.</p></header>' +
      '<div class="hhn-diagram"><h3 class="hhn-column-label hhn-channel-label">' + icon('headset') + 'Channels</h3><h3 class="hhn-column-label hhn-system-label">' + icon('layers') + 'Business Systems</h3>' + connectors() +
      '<ul class="hhn-channels" aria-label="Customer communication channels">' + channels.map(function (c) {
        return '<li class="hhn-node"><span class="hhn-icon is-' + c[2] + '">' + icon(c[0]) + '</span><strong>' + c[1] + '</strong><span class="hhn-mini">' + icon(c[3]) + '</span></li>';
      }).join('') + '</ul>' +
      '<div class="hhn-center"><div class="hhn-orbit"><div class="hhn-hub"><div class="hhn-symbol"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt=""></div><strong>Hi &amp; Hello<sup>®</sup></strong><span>Interaction OS</span></div></div>' +
      '<p class="hhn-assurance">' + icon('shield') + '<span>Secure · Governed · Real-time</span></p></div>' +
      '<ul class="hhn-systems" aria-label="Connected business systems">' + systems.map(function (s) {
        var art = s[0] === 'sap' ? '<span class="hhn-sap">SAP</span>' : icon(s[0]);
        return '<li class="hhn-node"><span class="hhn-icon is-' + s[3] + '">' + art + '</span><div><strong>' + s[1] + '</strong><small>' + s[2] + '</small></div></li>';
      }).join('') + '</ul></div>' +
      '<div class="hhn-workflow"><div class="hhn-workflow-title">' + icon('sparkle') + '<h3>Example Workflow:</h3><p>Order to Delivery</p></div>' +
      '<ol aria-label="Order to delivery workflow">' + workflow.map(function (step) {
        return '<li>' + icon(step[0]) + '<div><strong>' + step[1] + '</strong>' + (step[2] ? '<small>' + step[2] + '</small>' : '') + '</div><span class="hhn-step-arrow">' + icon('arrow') + '</span></li>';
      }).join('') + '</ol></div>' +
      '<ul class="hhn-benefits" aria-label="Integration benefits">' + benefits.map(function (b) {
        return '<li><span class="hhn-benefit-icon is-' + b[3] + '">' + icon(b[0]) + '</span><div><h3>' + b[1] + '</h3><p>' + b[2] + '</p></div></li>';
      }).join('') + '</ul></div>';
  }
  function place() {
    var industry = document.querySelector('section.hhi');
    if (!industry || !industry.parentNode) return false;
    if (!section) build();
    if (industry.previousElementSibling !== section) industry.insertAdjacentElement('beforebegin', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () {
      var industry = document.querySelector('section.hhi');
      if (!section.isConnected || !industry || industry.previousElementSibling !== section) place();
    }).observe(document.body, { childList: true, subtree: true });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
      section.classList.toggle('is-active', entries[0].isIntersecting);
    }, { threshold: 0 }).observe(section);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
