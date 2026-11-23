/* Reference layout for the homepage integrations section. Icons: Lucide / Simple Icons;
   licenses are included in omnichannel-brand-icons-LICENSE.txt. */
(function () {
  'use strict';
  var section, tries = 0;
  var paths = {"layers":"<path fill=\"none\" d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path fill=\"none\" d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path fill=\"none\" d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>","cube":"<path fill=\"none\" d=\"M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z\"/><path fill=\"none\" d=\"m3.3 7 8.7 5 8.7-5\"/><path fill=\"none\" d=\"M12 22V12\"/>","shield":"<path fill=\"none\" d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path fill=\"none\" d=\"m9 12 2 2 4-4\"/>","arrow":"<path fill=\"none\" d=\"M5 12h14\"/><path fill=\"none\" d=\"m12 5 7 7-7 7\"/>","calendar":"<path fill=\"none\" d=\"M8 2v4\"/><path fill=\"none\" d=\"M16 2v4\"/><rect fill=\"none\" width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path fill=\"none\" d=\"M3 10h18\"/><path fill=\"none\" d=\"M8 14h.01\"/><path fill=\"none\" d=\"M12 14h.01\"/><path fill=\"none\" d=\"M16 14h.01\"/><path fill=\"none\" d=\"M8 18h.01\"/><path fill=\"none\" d=\"M12 18h.01\"/><path fill=\"none\" d=\"M16 18h.01\"/>","phone":"<path fill=\"none\" d=\"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384\"/>","chat":"<path fill=\"none\" d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\"/><path fill=\"none\" d=\"M8 12h.01\"/><path fill=\"none\" d=\"M12 12h.01\"/><path fill=\"none\" d=\"M16 12h.01\"/>","cloud":"<path fill=\"none\" d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z\"/>","ticket":"<path fill=\"none\" d=\"M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z\"/><path fill=\"none\" d=\"M13 5v2\"/><path fill=\"none\" d=\"M13 17v2\"/><path fill=\"none\" d=\"M13 11v2\"/>","home":"<path fill=\"none\" d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path fill=\"none\" d=\"M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>","bolt":"<path fill=\"none\" d=\"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z\"/>","approval":"<path fill=\"none\" d=\"M2 21a8 8 0 0 1 13.292-6\"/><circle fill=\"none\" cx=\"10\" cy=\"8\" r=\"5\"/><path fill=\"none\" d=\"m16 19 2 2 4-4\"/>","action":"<path fill=\"none\" d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>","sparkle":"<path fill=\"none\" d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path fill=\"none\" d=\"M20 2v4\"/><path fill=\"none\" d=\"M22 4h-4\"/><circle fill=\"none\" cx=\"4\" cy=\"20\" r=\"2\"/>","down":"<path fill=\"none\" d=\"M12 5v14\"/><path fill=\"none\" d=\"m19 12-7 7-7-7\"/>","check":"<path fill=\"none\" d=\"M20 6 9 17l-5-5\"/>","more":"<circle fill=\"none\" cx=\"12\" cy=\"12\" r=\"1\"/><circle fill=\"none\" cx=\"12\" cy=\"5\" r=\"1\"/><circle fill=\"none\" cx=\"12\" cy=\"19\" r=\"1\"/>","whatsapp":"<path fill=\"currentColor\" stroke=\"none\" d=\"M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z\"/>","sap":"<path fill=\"currentColor\" stroke=\"none\" d=\"M0 6.064v11.872h12.13L24 6.064zm3.264 2.208h.005c.863.001 1.915.245 2.676.633l-.82 1.43c-.835-.404-1.255-.442-1.73-.467-.708-.038-1.064.215-1.069.488-.007.332.669.633 1.305.838.964.306 2.19.715 2.377 1.9L7.77 8.437h2.046l2.064 5.576-.007-5.575h2.37c2.257 0 3.318.764 3.318 2.519 0 1.575-1.09 2.514-2.936 2.514h-.763l-.01 2.094-3.588-.003-.25-.908c-.37.122-.787.189-1.23.189-.456 0-.885-.071-1.263-.2l-.358.919-2 .006.09-.462c-.029.025-.057.05-.087.074-.535.43-1.208.629-2.037.644l-.213.002a5.075 5.075 0 0 1-2.581-.675l.73-1.448c.79.467 1.286.572 1.956.558.347-.007.598-.07.761-.239a.557.557 0 0 0 .156-.369c.007-.376-.53-.553-1.185-.756-.531-.164-1.135-.389-1.606-.735-.559-.41-.825-.924-.812-1.65a1.99 1.99 0 0 1 .566-1.377c.519-.537 1.357-.863 2.363-.863zm10.597 1.67v1.904h.521c.694 0 1.247-.23 1.248-.964 0-.709-.554-.94-1.248-.94zm-5.087.767l-.748 2.362c.223.085.481.133.757.133.268 0 .52-.047.742-.126l-.736-2.37z\"/>"};
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + paths[name] + '</svg>';
  }
  function node(name, label, tone) {
    return '<div class="hho-node is-' + tone + '">' + icon(name) + '<strong>' + label + '</strong></div>';
  }
  function step(name, title, detail, tone) {
    return '<li class="hho-step is-' + tone + '"><span class="hho-step-icon">' + icon(name) + '</span><div><strong>' + title + '</strong><p>' + detail + '</p></div><span class="hho-complete">' + icon('check') + '</span></li>';
  }
  function build() {
    section = document.createElement('section');
    section.id = 'integrations-workflows';
    section.className = 'hho';
    section.setAttribute('data-track-view', 'orchestrated_execution');
    section.setAttribute('aria-labelledby', 'hho-title');
    section.innerHTML = '<div class="hho-wrap"><div class="hho-intro">' +
      '<p class="hho-eyebrow">' + icon('layers') + '<span>Integrations &amp; Workflows</span></p>' +
      '<h2 id="hho-title">Connect Every System.<br><em>Govern Every Action.</em></h2>' +
      '<p class="hho-lead">Bring voice, WhatsApp, web chat and business systems into one orchestrated execution layer — with model flexibility, approvals and enterprise control.</p>' +
      '<ul class="hho-highlights" aria-label="Platform capabilities">' +
        [['layers','Enterprise<br>Integrations'],['cube','Optional<br>Private LLM'],['shield','Security &amp;<br>Governance']].map(function (item) { return '<li>' + icon(item[0]) + '<span>' + item[1] + '</span></li>'; }).join('') + '</ul>' +
      '<div class="hho-actions"><a class="hho-explore" href="/integrations-workflows" data-track-item="explore_integrations">Explore Integrations ' + icon('arrow') + '</a>' +
      '</div></div>' +
      '<figure class="hho-visual" aria-label="Illustrative integration workflow connecting customer channels and business systems through approvals and AI models">' +
      '<div class="hho-diagram">' +
        '<svg class="hho-wires" viewBox="0 0 760 520" fill="none" aria-hidden="true" focusable="false"><g stroke="#6f97ae" stroke-width="1.4"><path d="M122 88C175 88 145 167 183 167"/><path d="M122 224C165 224 152 242 183 242"/><path d="M122 359C175 359 145 315 183 315"/><path d="M638 88C583 88 619 167 585 167"/><path d="M638 224C595 224 615 242 585 242"/><path d="M638 359C587 359 622 315 585 315"/></g><path d="M384 384V437" stroke="#24c957" stroke-width="1.5"/><g fill="#13c44b" stroke="#fff" stroke-width="1.5"><circle cx="122" cy="88" r="5"/><circle cx="122" cy="224" r="5"/><circle cx="122" cy="359" r="5"/><circle cx="638" cy="88" r="5"/><circle cx="638" cy="224" r="5"/><circle cx="638" cy="359" r="5"/><circle cx="384" cy="384" r="5"/></g></svg>' +
        '<div class="hho-endpoints is-input" aria-label="Customer channels and CRM">' + node('cloud','CRM','crm') + node('whatsapp','WhatsApp','whatsapp') + node('phone','Voice','voice') + '</div>' +
        '<div class="hho-flow"><div class="hho-flow-head"><span class="hho-flow-mark">' + icon('home') + '</span><strong>Integrations &amp; Workflows</strong><span class="hho-active">Active</span>' + icon('more') + '</div>' +
        '<ol class="hho-steps">' + step('bolt','Trigger','New enquiry from any channel','trigger') + step('approval','Approval','Route to the right team / manager','approval') + step('action','Action','Update CRM, create ticket &amp; notify','action') + '</ol></div>' +
        '<div class="hho-endpoints is-output" aria-label="Business systems and web chat">' + node('sap','ERP','erp') + node('ticket','Ticketing','ticket') + node('chat','Web Chat','chat') + '</div>' +
        '<div class="hho-model"><span class="hho-step-icon">' + icon('sparkle') + '</span><div><strong>AI / LLM</strong><p>Model flexibility (Public / Private)</p></div><span class="hho-complete">' + icon('check') + '</span></div>' +
      '</div><figcaption>Illustrative workflow · connections depend on your setup</figcaption></figure></div>';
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
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
