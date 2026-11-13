/* Shared Security page and homepage overview. */
(function () {
  'use strict';
  if (window.__hhSecurity) return;
  window.__hhSecurity = true;

  var PATHS = {
    shield: '<path d="M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7L12 3Z"/><path d="m8 12 3 3 5-6"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    play: '<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none"/><path d="m10 7 7 5-7 5V7Z" fill="#0781f5" stroke="none"/>',
    globe: '<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20M4 6h16M4 18h16"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>';
  }
  function europeStars() {
    var stars = '';
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      stars += '<path d="m0-3 .8 2.1h2.3L1.3.5l.8 2.2L0 1.4l-2.1 1.3.8-2.2-1.8-1.4h2.3Z" transform="translate(' + (24 + 18 * Math.sin(a)).toFixed(2) + ' ' + (24 - 18 * Math.cos(a)).toFixed(2) + ')"/>';
    }
    return '<svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true">' + stars + '</svg>';
  }
  function build() {
    var section = document.createElement('section');
    section.id = 'security'; section.className = 'hh-security';
    section.setAttribute('data-track-view', 'security');
    section.setAttribute('aria-labelledby', 'hh-security-title');
    var features = [
      ['data', 'Data Protection', 'End-to-end encryption<br>and secure access'],
      ['access', 'Access & Permissions', 'Role-based, least-privilege<br>access control'],
      ['governance', 'AI Governance', 'Define policies, oversight<br>and approved actions'],
      ['audit', 'Audit & Traceability', 'Complete logs, transcripts<br>and accountability']
    ];
    section.innerHTML = '<svg class="hh-security-wave" viewBox="0 0 1670 270" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hh-security-wave-fill" x2="1"><stop stop-color="#cce9ff" stop-opacity=".55"/><stop offset=".48" stop-color="#effbff" stop-opacity="0"/><stop offset="1" stop-color="#b4f3dc" stop-opacity=".6"/></linearGradient></defs><path d="M0 55C180-10 225 172 460 124S800 207 1080 137 1440-15 1670 7v263H0Z" fill="url(#hh-security-wave-fill)"/></svg>' +
      '<div class="hh-security-wrap"><div class="hh-security-hero"><div class="hh-security-copy">' +
      '<p class="hh-security-badge">' + icon('shield') + '<span>Trust, Security &amp; Governance</span></p>' +
      '<h2 id="hh-security-title">Investigated before<br><span>it’s a problem.</span></h2>' +
      '<p class="hh-security-lead">Enterprise-grade security and governance<br class="hh-security-desktop-break"> for your AI employees.</p>' +
      '<div class="hh-security-actions"><a class="hh-security-button hh-security-primary" href="#security-controls">' + icon('play') + 'Watch Security Overview</a><a class="hh-security-button hh-security-secondary" href="/contact-sales">Talk to an Expert' + icon('arrow') + '</a></div></div>' +
      '<img class="hh-security-hero-art" src="/assets/security/shield-glass.webp" alt="A blue and green shield on layered glass platforms, surrounded by data security, AI governance, access control and compliance labels" width="1536" height="1024" loading="eager" fetchpriority="high"></div>' +
      '<div class="hh-security-controls" id="security-controls"><div class="hh-security-intro"><h3>Built for the Security<br>that <span>Actually Matters</span></h3><p>Keep your data, operations and AI employees<br class="hh-security-desktop-break"> secure, compliant and under control.</p></div>' +
      '<div class="hh-security-features">' + features.map(function (f) { return '<article class="hh-security-feature">' + '<img class="hh-security-feature-art" src="/assets/security/' + ({data:'data-protection',access:'access-permissions',governance:'ai-governance',audit:'audit-traceability'}[f[0]]) + '.webp" alt="" width="1024" height="1024" loading="lazy">' + '<h4>' + f[1] + '</h4><p>' + f[2] + '</p></article>'; }).join('') + '</div></div>' +
      '<div class="hh-security-standards" aria-label="Global security and privacy standards"><p>Compliant with<br>Global Standards</p><div class="hh-security-standard"><span class="hh-security-iso">' + icon('globe') + '<b>ISO</b></span><span>ISO 27001</span></div><div class="hh-security-standard">' + '<img class="hh-security-emblem" src="/assets/security/india-emblem.svg" width="36" height="50" alt=""><span>DPDP Act</span></div><div class="hh-security-standard">' + europeStars() + '<span>GDPR</span></div></div>' +
      '<div class="hh-security-deploy"><div class="hh-security-deploy-copy"><h3>Deploy Trusted<br><span>AI Employees Securely</span></h3><p>A secure, governed and compliant platform<br class="hh-security-desktop-break"> for your business.</p><a class="hh-security-button hh-security-primary" href="/contact-sales">Talk to an Expert' + icon('arrow') + '</a></div><div class="hh-security-deploy-art">' + '<img class="hh-security-feature-art" src="/assets/security/deploy-lock.webp" alt="" width="1536" height="1024" loading="lazy">' + '</div></div></div>';
    if (document.getElementById('hh-security-page')) {
      var title = section.querySelector('#hh-security-title');
      var h1 = document.createElement('h1'); h1.id = title.id; h1.innerHTML = title.innerHTML; title.replaceWith(h1);
    }
    return section;
  }
  var section = null, attempts = 0, pending = false;
  function place() {
    var page = document.getElementById('hh-security-page');
    if (page) { if (!section) { section = build(); page.appendChild(section); } return true; }
    var contact = document.querySelector('section[data-track-view="bottom_cta"]');
    if (!contact || !contact.parentNode) return false;
    var owned = Object.keys(contact).some(function (key) { return key.indexOf('__react') === 0; });
    if (!owned && attempts < 80) return false;
    if (!section) section = build();
    if (contact.previousElementSibling !== section) contact.parentNode.insertBefore(section, contact);
    return true;
  }
  function schedule() {
    if (pending) return; pending = true;
    requestAnimationFrame(function () { pending = false; place(); });
  }
  function start() {
    if (place()) { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); return; }
    if (++attempts < 200) setTimeout(start, 75);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
