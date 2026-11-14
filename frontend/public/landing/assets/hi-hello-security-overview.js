/* Home security overview. The full framework remains on /security. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {
    shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    lock:'<rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v3"/>',
    database:'<ellipse cx="12" cy="5" rx="9" ry="4"/><path d="M3 5v7c0 5 18 5 18 0V5M3 12v7c0 5 18 5 18 0v-7"/>',
    layers:'<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    book:'<path d="M12 5C8 2 4 2 2 3v17c3-1 6-1 10 2 4-3 7-3 10-2V3c-2-1-6-1-10 2Zm0 0v17"/>',
    file:'<path d="M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8"/>',
    cloud:'<path d="M7 20a6 6 0 1 1-1-12 7 7 0 0 1 13 1 5.5 5.5 0 0 1-1 11H7Z"/>',
    globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20M4 6h16M4 18h16"/>',
    people:'<circle cx="12" cy="6" r="4"/><path d="M5 22v-3a7 7 0 0 1 14 0v3M4 5a3 3 0 0 0 0 6m16-6a3 3 0 0 1 0 6M1 21v-3a6 6 0 0 1 3-5m19 8v-3a6 6 0 0 0-3-5"/>',
    bolt:'<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
    check:'<path d="m5 12 4 4L19 6"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  function privacyStars() {
    var marks = '';
    for (var i=0;i<12;i++) {
      var a=i*Math.PI/6-Math.PI/2, x=32+24*Math.cos(a), y=32+24*Math.sin(a);
      marks += '<path d="m0-4 1.2 2.6 2.8.4-2 2 .5 2.8L0 2.5l-2.5 1.3.5-2.8-2-2 2.8-.4L0-4Z" transform="translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')"/>';
    }
    return '<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">' + marks + '</svg>';
  }
  function build() {
    section=document.createElement('section'); section.id='security-governance'; section.className='hhr';
    section.setAttribute('aria-labelledby','hhr-title'); section.setAttribute('data-track-view','security_governance_overview');
    section.innerHTML='<div class="hhr-wrap"><div class="hhr-hero"><div class="hhr-intro"><p class="hhr-eyebrow">' + icon('shield') + '<span>Security &amp; Governance</span></p>' +
      '<h2 id="hhr-title">Enterprise-grade<br> Security for Human-AI<br> <em>Interactions.</em></h2><p class="hhr-lead">A secure, compliant and governed foundation to deploy AI employees, handle customer conversations and connect with your business systems — with trust, control and full visibility.</p>' +
      '<a class="hhr-cta" href="/security" data-track-item="explore_security_framework">Explore Our Security Framework ' + icon('arrow') + '</a></div>' +
      '<div class="hhr-art"><div class="hhr-shield-frame"><img class="hhr-shield-art" src="/assets/security/home-shield-reference.webp?v=1" alt="Faceted cobalt and navy glass security shield with silver edges, a luminous orbit and a blue pedestal" width="1254" height="1254" loading="lazy" decoding="async"><span class="hhr-brand-mark"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt="Hi &amp; Hello H logo"></span></div></div>' +
      '<ul class="hhr-assurances" aria-label="Security and governance safeguards">' + [
        'Secure by design','Privacy &amp; data protection built-in','Role-based access &amp; human oversight','Full audit trail &amp; traceability','Enterprise-ready deployment (cloud or private)'
      ].map(function (t) { return '<li><span>' + icon('check') + '</span><strong>' + t + '</strong></li>'; }).join('') + '</ul></div>' +
      '<ul class="hhr-features" aria-label="Security capabilities">' + [
        ['lock','Identity &amp; Access','SSO, role-based access (RBAC) and least privilege.'],
        ['database','Data Protection','Encryption (in transit &amp; at rest) and retention policies.'],
        ['layers','AI Model Governance','Choose hosted, private/VPC or approved models with policy controls.'],
        ['book','Enterprise Knowledge (RAG)','Use your business data securely with access controls.'],
        ['file','Audit &amp; Traceability','Complete logs of conversations, decisions and system actions.'],
        ['shield','Human in the Loop','Approvals and oversight for high-impact or sensitive actions.']
      ].map(function (f,i) { return '<li style="--hhr-delay:' + i*45 + 'ms">' + icon(f[0]) + '<div><h3>' + f[1] + '</h3><p>' + f[2] + '</p></div></li>'; }).join('') + '</ul>' +
      '<div class="hhr-compliance" role="group" aria-label="Compliance and assurance"><h3>Compliance &amp;<br>Assurance</h3>' +
      '<div class="hhr-standard"><span class="hhr-iso">' + icon('globe') + '<b>ISO</b></span><div><h4>ISO 27001</h4><p>Information Security<br>Management</p></div></div>' +
      '<div class="hhr-standard"><img class="hhr-emblem" src="/assets/security/india-emblem.svg" width="44" height="62" alt=""><div><h4>India DPDP Act</h4><p>Data protection controls<br>(implementation ready)</p></div></div>' +
      '<div class="hhr-standard"><span class="hhr-gdpr">' + privacyStars() + '</span><div><h4>GDPR</h4><p>Global privacy standards<br>(where applicable)</p></div></div>' +
      '<div class="hhr-standard"><span class="hhr-cloud">' + icon('cloud') + '</span><div><h4>Enterprise Ready</h4><p>Deploy on our secure cloud<br>or within your approved private/VPC.</p></div></div></div>' +
      '<ul class="hhr-benefits" aria-label="Enterprise security benefits">' + [
        ['shield','Continuous Protection','Industry best practices, monitoring and regular security reviews.'],
        ['layers','Configurable &amp; Flexible','Aligns with your security, data and governance policies.'],
        ['bolt','Secure Integrations','Connects with SAP, ERP, CRM and other enterprise systems with controlled access.'],
        ['people','Built for Enterprises','A trusted, scalable and responsible AI foundation for your organization.']
      ].map(function (b) { return '<li><span class="hhr-benefit-icon">' + icon(b[0]) + '</span><div><h3>' + b[1] + '</h3><p>' + b[2] + '</p></div></li>'; }).join('') + '</ul></div>';
  }
  function place() {
    var anchor=document.getElementById('implementation-support');
    if (!anchor||!anchor.parentNode) return false;
    if (!section) build();
    if (anchor.nextElementSibling!==section) anchor.insertAdjacentElement('afterend',section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries<240) setTimeout(start,100); return; }
    new MutationObserver(function () { var anchor=document.getElementById('implementation-support'); if (!section.isConnected||!anchor||anchor.nextElementSibling!==section) place(); }).observe(document.body,{childList:true,subtree:true});
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { section.classList.toggle('is-visible',entries[0].isIntersecting); },{threshold:0}).observe(section);
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
