/* Implementation & Support: a five-stage glass journey. Lucide icons (ISC);
   attribution is included in omnichannel-brand-icons-LICENSE.txt. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {"headset":"<path fill=\"none\" d=\"M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z\"/><path fill=\"none\" d=\"M21 16v2a4 4 0 0 1-4 4h-5\"/>","search":"<path fill=\"none\" d=\"m21 21-4.34-4.34\"/><circle fill=\"none\" cx=\"11\" cy=\"11\" r=\"8\"/>","layers":"<path fill=\"none\" d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path fill=\"none\" d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path fill=\"none\" d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>","code":"<path fill=\"none\" d=\"m18 16 4-4-4-4\"/><path fill=\"none\" d=\"m6 8-4 4 4 4\"/><path fill=\"none\" d=\"m14.5 4-5 16\"/>","rocket":"<path fill=\"none\" d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z\"/><path fill=\"none\" d=\"m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z\"/><path fill=\"none\" d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0\"/><path fill=\"none\" d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/>","cloud":"<path fill=\"none\" d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z\"/>","shield":"<path fill=\"none\" d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path fill=\"none\" d=\"m9 12 2 2 4-4\"/>","calendar":"<path fill=\"none\" d=\"M8 2v4\"/><path fill=\"none\" d=\"M16 2v4\"/><rect fill=\"none\" width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path fill=\"none\" d=\"M3 10h18\"/><path fill=\"none\" d=\"M8 14h.01\"/><path fill=\"none\" d=\"M12 14h.01\"/><path fill=\"none\" d=\"M16 14h.01\"/><path fill=\"none\" d=\"M8 18h.01\"/><path fill=\"none\" d=\"M12 18h.01\"/><path fill=\"none\" d=\"M16 18h.01\"/>","arrow":"<path fill=\"none\" d=\"M5 12h14\"/><path fill=\"none\" d=\"m12 5 7 7-7 7\"/>"};
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + paths[name] + '</svg>';
  }
  function build() {
    section = document.createElement('section');
    section.id = 'implementation-support';
    section.className = 'hhj';
    section.setAttribute('aria-labelledby', 'hhj-title');
    section.setAttribute('data-track-view', 'implementation_support');
    section.innerHTML = '<div class="hhj-wrap"><div class="hhj-intro">' +
      '<p class="hhj-eyebrow">' + icon('headset') + '<span>Implementation &amp; Support</span></p>' +
      '<h2 id="hhj-title">From Implementation<br>to Impact. Supported at<br><em>Every Stage.</em></h2>' +
      '<p class="hhj-lead">We design around your business, data and processes — then build, deploy, support and continuously improve your AI operations.</p>' +
      '<div class="hhj-actions"><a class="hhj-cta" href="/contact-sales" data-track-item="talk_implementation_team">Talk to Our Implementation Team ' + icon('arrow') + '</a>' +
      '<a class="hhj-cta hhj-cta-secondary" href="/contact-sales" data-track-item="schedule_discovery_call">' + icon('calendar') + 'Schedule a Discovery Call</a></div></div>' +
      '<div class="hhj-visual" role="group" aria-label="Implementation journey from discovery and design through integration, launch and ongoing support">' +
      '<svg class="hhj-journey-curve" viewBox="0 0 720 470" fill="none" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="hhj-journey-gradient" x1="48" y1="413" x2="672" y2="160" gradientUnits="userSpaceOnUse"><stop stop-color="#54ddf7"/><stop offset=".28" stop-color="#abaaff"/><stop offset=".56" stop-color="#4ab8ff"/><stop offset=".78" stop-color="#78e5d5"/><stop offset="1" stop-color="#90efa9"/></linearGradient>' +
      '<filter id="hhj-node-shadow" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#208bc4" flood-opacity=".2"/></filter></defs>' +
      '<path d="M12 413C105 433 140 389 216 351S308 315 360 300 457 276 504 228 607 199 648 160" stroke="url(#hhj-journey-gradient)" stroke-width="6" stroke-linecap="round"/>' +
      '<g stroke="#fff" stroke-width="4" filter="url(#hhj-node-shadow)"><circle cx="72" cy="416" r="11" fill="#4bd8f1"/><circle cx="216" cy="351" r="11" fill="#9399fa"/><circle cx="360" cy="300" r="11" fill="#3f9df4"/><circle cx="504" cy="228" r="11" fill="#44d3ee"/><circle cx="648" cy="160" r="11" fill="#09cf69"/></g></svg>' +
      '<ol class="hhj-journey" aria-label="Five stages of implementation">' + [
        ['search','Discover','discover','58%'],['layers','Design','design','44%'],['code','Build &amp;<br>Integrate','build','33%'],['rocket','Go Live','launch','18%'],['headset','Support &amp;<br>Optimise','support','4%']
      ].map(function(stage,index){return '<li class="hhj-stage is-' + stage[2] + '" style="--stage-x:' + (2 + index * 20) + '%;--stage-y:' + stage[3] + '">' + icon(stage[0]) + '<strong>' + stage[1] + '</strong></li>';}).join('') + '</ol></div>' +
      '<ul class="hhj-benefits" aria-label="Implementation capabilities">' +
        '<li>' + icon('layers') + '<div><strong>Forward Deployed<br>Engineering</strong></div></li>' +
        '<li>' + icon('cloud') + '<div><strong>Flexible Deployment</strong><p>Cloud · Private · On-premise · Hybrid</p></div></li>' +
        '<li>' + icon('shield') + '<div><strong>Enterprise-Grade<br>Governance</strong></div></li>' +
      '</ul></div>';
  }
  function place() {
    var anchor = document.getElementById('campaigns-simulation-analytics');
    if (!anchor || !anchor.parentNode) return false;
    if (!section) build();
    if (anchor.nextElementSibling !== section) anchor.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () {
      var anchor = document.getElementById('campaigns-simulation-analytics');
      if (!section.isConnected || !anchor || anchor.nextElementSibling !== section) place();
    }).observe(document.body, { childList:true, subtree:true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
