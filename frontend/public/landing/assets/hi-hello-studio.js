/* Agent Studio marketing preview. Simulations run locally without starting a call. */
(function () {
  'use strict';
  var section, tries = 0, running = false, timer, scenario = 0;
  var scenarios = [
    { question:'Where is service request SR-78456?', answer:'I found your request. It is currently in progress. Would you like me to notify you once it is resolved?' },
    { question:'Can you help me update my delivery address?', answer:'Of course. I can prepare the address update and request approval before making any changes to your order.' },
    { question:'What is the return policy for my order?', answer:'You can request a return within 30 days of delivery. I can check your order and guide you through the next steps.' }
  ];
  var paths = {
    layers:'<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    user:'<circle cx="12" cy="6" r="4"/><path d="M3 22v-3a9 9 0 0 1 18 0v3H3Z"/>',
    people:'<circle cx="9" cy="7" r="4"/><path d="M2 22v-3a7 7 0 0 1 14 0v3M16 3a4 4 0 0 1 0 8m3 4a6 6 0 0 1 3 5v2"/>',
    book:'<path d="M12 5C8 2 4 2 2 3v17c3-1 6-1 10 2 4-3 7-3 10-2V3c-2-1-6-1-10 2Zm0 0v17"/>',
    plug:'<path d="M8 2v5m8-5v5M5 7h14v4a7 7 0 0 1-14 0V7Zm7 11v4"/>',
    play:'<circle cx="12" cy="12" r="10"/><path d="m10 7 6 5-6 5V7Z"/>',
    rocket:'<path d="M14 4c3-2 6-2 8-2 0 3 0 6-2 8l-8 8-6-6 8-8Zm-8 8H2l3-5h6m1 11v4l5-3v-6M4 16l4 4m-5-1-1 3 3-1"/><circle cx="16" cy="8" r="2"/>',
    file:'<path d="M14 2H4v20h16V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8"/>',
    tools:'<path d="m3 3 5 5m-3-6 4 1 1 4-3 3-4-1-1-4m12 9 7 7m-2-19a5 5 0 0 0-6 6L3 18a2 2 0 0 0 3 3L16 11a5 5 0 0 0 6-6l-4 4-3-3 4-4Z"/>',
    database:'<ellipse cx="12" cy="5" rx="9" ry="4"/><path d="M3 5v7c0 5 18 5 18 0V5M3 12v7c0 5 18 5 18 0v-7"/>',
    ticket:'<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm4 4h6m-6 6h10"/>',
    shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    workflow:'<circle cx="12" cy="4" r="3"/><circle cx="4" cy="20" r="3"/><circle cx="20" cy="20" r="3"/><path d="M12 7v6m0 0-6 4m6-4 6 4"/>',
    chat:'<path d="M21 4H3v14h5l-1 4 6-4h8V4Z"/><path d="M7 10h.01M12 10h.01M17 10h.01" stroke-width="2.8"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    phone:'<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    whatsapp:'<path d="m3 21 1.5-5A9 9 0 1 1 8 20l-5 1Z"/><path d="M8 7c0 5 4 9 8 9l1-2-3-1-1 1a9 9 0 0 1-3-3l1-1-1-3H8Z"/>',
    save:'<path d="M3 3h15l3 3v15H3V3Zm4 0v7h10V3M7 21v-7h10v7M14 5v3"/>',
    arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
    chevron:'<path d="m8 4 8 8-8 8"/>',
    edit:'<path d="m16 3 5 5-12 12-6 1 1-6L16 3ZM13 6l5 5"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
    sparkle:'<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z"/>',
    refresh:'<path d="M21 7V2l-4 4a9 9 0 1 0 3 12M21 2h-5"/>',
    thumb:'<path d="M7 10v11H3V10h4Zm0 0 5-8 3 1v7h5a2 2 0 0 1 2 2l-2 9H7"/>',
    chart:'<path d="M2 22h20M4 18v-5m5 5V8m5 10V3m5 15V6"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 9-9m-5 0h5v5"/>',
    bolt:'<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  function tick() { return '<span class="hhs-tick">' + icon('check') + '</span>'; }
  function head(name, title, link) { return '<header class="hhs-panel-head">' + icon(name) + '<h4>' + title + '</h4>' + (link || '') + '</header>'; }
  function setStage(value) {
    section.querySelectorAll('[data-hhs-stage]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hhs-stage') === value)); });
    section.querySelectorAll('[data-hhs-panel]').forEach(function (p) { p.classList.toggle('is-focused', p.getAttribute('data-hhs-panel') === value); });
  }
  function renderScenario() {
    section.querySelector('.hhs-question').textContent = scenarios[scenario].question;
    section.querySelector('.hhs-answer').textContent = scenarios[scenario].answer;
  }
  function finishSimulation() {
    running = false;
    section.classList.remove('is-running', 'is-waiting');
    section.classList.add('is-complete');
    var button = section.querySelector('[data-hhs-run]');
    button.disabled = false; button.innerHTML = icon('play') + 'Run Simulation';
    section.querySelector('[data-hhs-results]').setAttribute('aria-busy', 'false');
    var approval = section.querySelector('[data-hhs-approval]').getAttribute('aria-checked') === 'true';
    section.querySelector('[data-hhs-live]').textContent = 'Simulation complete. Intent matched, answer grounded. Human approval ' + (approval ? 'enabled' : 'disabled') + ' for sensitive actions.';
    section.querySelector('.hhs-run-caption').textContent = 'Latest run complete';
  }
  function runSimulation() {
    if (running) return;
    running = true; clearTimeout(timer); renderScenario(); setStage('simulation');
    section.classList.remove('is-complete'); section.classList.add('is-running', 'is-waiting');
    var button = section.querySelector('[data-hhs-run]');
    button.disabled = true; button.innerHTML = icon('play') + 'Simulating…';
    section.querySelector('[data-hhs-results]').setAttribute('aria-busy', 'true');
    section.querySelector('[data-hhs-live]').textContent = 'Running a sample conversation.';
    section.querySelector('.hhs-run-caption').textContent = 'Testing conversation…';
    timer = setTimeout(function () { section.classList.remove('is-waiting'); timer = setTimeout(finishSimulation, 1000); }, 850);
  }
  function build() {
    section = document.createElement('section'); section.id = 'ai-agent-studio-preview'; section.className = 'hhs is-complete';
    section.setAttribute('data-track-view', 'agent_studio_preview'); section.setAttribute('aria-labelledby', 'hhs-title');
    section.innerHTML = '<div class="hhs-wrap"><div class="hhs-intro"><p class="hhs-eyebrow">' + icon('layers') + '<span>AI Agent Studio</span></p>' +
      '<h2 id="hhs-title">Design. Train.<br> Deploy. Your<br> <em>AI Workforce.</em></h2><p class="hhs-lead">Define roles, connect enterprise knowledge, configure tools, test conversations and deploy with control.</p>' +
      '<a class="hhs-cta" href="/agent-studio/agents/new" data-track-item="explore_agent_studio">Explore Agent Studio ' + icon('arrow') + '</a></div>' +
      '<div class="hhs-preview-wrap"><div class="hhs-shell" role="group" aria-label="Interactive Agent Studio preview">' +
      '<aside class="hhs-rail" aria-label="Agent Studio preview navigation"><span class="hhs-logo"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt="Hi &amp; Hello"></span><ul>' + [
        ['grid','Overview','overview'],['people','Agents','persona'],['book','Knowledge','knowledge'],['plug','Tools','actions'],['play','Simulation','simulation'],['rocket','Deployments','deployment']
      ].map(function (n,i) { return '<li><button type="button" data-hhs-nav="' + n[2] + '" aria-pressed="' + (i===0) + '">' + icon(n[0]) + '<span>' + n[1] + '</span></button></li>'; }).join('') + '</ul></aside>' +
      '<header class="hhs-appbar"><h3>Agent Studio / <strong>Create AI Employee</strong></h3><p><span class="hhs-draft">Draft</span><span class="hhs-version">· Customer Support Agent v1</span></p><div><button type="button" class="hhs-save" data-hhs-save>' + icon('save') + '<span>Save</span></button><button type="button" class="hhs-run" data-hhs-run>' + icon('play') + 'Run Simulation</button></div></header>' +
      '<div class="hhs-steps" role="group" aria-label="Agent setup stages">' + [
        ['01','Define Persona','Role, tone, language','persona'],['02','Connect Knowledge','Documents, policies, data','knowledge'],['03','Configure Actions','Tools, workflows, approvals','actions'],['04','Simulate &amp; Deploy','Test, evaluate and go live','simulation']
      ].map(function (s,i) { return '<button type="button" data-hhs-stage="' + s[3] + '" aria-pressed="' + (i===0) + '"><span class="hhs-step-number">' + s[0] + '</span><span><strong>' + s[1] + '</strong><small>' + s[2] + '</small></span>' + (i<3 ? '<i>' + icon('arrow') + '</i>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="hhs-panels"><div class="hhs-persona hhs-panel" data-hhs-panel="persona" tabindex="-1">' + head('user','Customer Support Executive','<span class="hhs-edit">' + icon('edit') + '</span>') +
      '<h5>Role &amp; Persona</h5><label class="hhs-field">Role / Job Title <b>*</b><input name="studio-role" value="Customer Support Executive" maxlength="80"></label>' +
      '<label class="hhs-field">Purpose <b>*</b><textarea name="studio-purpose" rows="3" maxlength="400">Handle customer queries, check request status, provide updates and create or escalate service requests when needed.</textarea></label>' +
      '<label class="hhs-field">Tone &amp; Style <span class="hhs-info">' + icon('info') + '</span><select name="studio-tone"><option>Friendly, professional and helpful</option><option>Warm, concise and conversational</option><option>Formal, precise and reassuring</option></select></label>' +
      '<fieldset class="hhs-languages"><legend>Languages <small>(Multi-select)</small></legend><div>' + ['English','Hindi','Bengali'].map(function (l) { return '<label><input type="checkbox" name="studio-language" value="' + l + '" checked><span>' + l + ' ×</span></label>'; }).join('') + '</div></fieldset>' +
      '<fieldset class="hhs-channels"><legend>Channels <small>(Where this agent works)</small></legend><div>' + [['phone','Voice'],['whatsapp','WhatsApp'],['chat','Web Chat']].map(function (c) { return '<label><input type="checkbox" name="studio-channel" value="' + c[1] + '" checked>' + icon(c[0]) + '<span>' + c[1] + '</span></label>'; }).join('') + '</div></fieldset></div>' +
      '<div class="hhs-middle"><div class="hhs-panel hhs-knowledge" data-hhs-panel="knowledge" tabindex="-1">' + head('book','Knowledge (RAG)','<a href="/agent-studio/knowledge-base">+ Add</a>') +
      '<ul>' + [['FAQ.pdf','48 pages · Indexed','pdf'],['Return_Policy.docx','12 pages · Indexed','doc']].map(function (f) { return '<li><span class="hhs-doc is-' + f[2] + '">' + icon('file') + '</span><div><strong>' + f[0] + '</strong><small>' + f[1] + '</small></div>' + tick() + '<span class="hhs-dots" aria-hidden="true">⋮</span></li>'; }).join('') + '</ul></div>' +
      '<div class="hhs-panel hhs-tools" data-hhs-panel="actions" tabindex="-1">' + head('tools','Tools &amp; Actions <small>(Enterprise Integration)</small>','<a href="/agent-studio/agents/new">+ Configure</a>') +
      '<ul>' + [['database','CRM Lookup','Get customer, service request, history','READ'],['sap','SAP/ERP Order Status','Check order / service status','READ'],['ticket','Ticket Creation','Create / update service request','WRITE']].map(function (t) { return '<li><span class="hhs-tool-icon">' + (t[0]==='sap'?'<b class="hhs-sap">SAP</b>':icon(t[0])) + '</span><div><strong>' + t[1] + '</strong><small>' + t[2] + '</small></div><span class="hhs-permission is-' + t[3].toLowerCase() + '">' + t[3] + '</span><span class="hhs-dots" aria-hidden="true">⋮</span></li>'; }).join('') + '</ul></div>' +
      '<div class="hhs-panel hhs-approval">' + icon('shield') + '<div><h5>Human approval for sensitive actions</h5><p>Require confirmation for WRITE actions<br>(e.g. create/update/delete in CRM/ERP).</p></div><button class="hhs-switch" type="button" role="switch" aria-checked="true" aria-label="Require human approval for sensitive actions" data-hhs-approval><span></span></button></div>' +
      '<div class="hhs-panel hhs-workflow">' + head('workflow','Workflow Preview','<a href="#integrations-workflows">View Details</a>') + '<ol>' + [['chat','Understand<br>Intent'],['search','Retrieve<br>Knowledge (RAG)'],['bolt','Execute<br>Action (CRM/ERP)'],['check','Respond<br>&amp; Update']].map(function (w) { return '<li>' + icon(w[0]) + '<span>' + w[1] + '</span></li>'; }).join('') + '</ol></div></div>' +
      '<div class="hhs-test-column"><div class="hhs-panel hhs-test" data-hhs-panel="simulation" tabindex="-1">' + head('play','Test &amp; Evaluate','<label class="hhs-scenario"><span class="hhs-sr-only">Test scenario</span><select data-hhs-scenario><option value="0">Test Scenarios</option><option value="1">Address update</option><option value="2">Return policy</option></select></label>') +
      '<div class="hhs-test-chat"><div class="hhs-test-message"><span class="hhs-avatar">C</span><div><header><strong>Customer</strong><time>10:24 AM</time></header><p class="hhs-question"></p></div></div><div class="hhs-test-message is-agent"><span class="hhs-agent-avatar">' + icon('sparkle') + '</span><div><header><strong>AI Agent</strong><time>10:24 AM</time></header><p class="hhs-answer"></p><span class="hhs-thinking" aria-hidden="true"><i></i><i></i><i></i></span></div></div></div>' +
      '<div class="hhs-feedback"><span>' + icon('thumb') + '</span><span class="hhs-thumb-down">' + icon('thumb') + '</span><button type="button" data-hhs-another>' + icon('refresh') + 'Test Another</button></div>' +
      '<div class="hhs-evaluation"><h5>Evaluation <small>(Simulated)</small></h5><ul><li>' + tick() + '<span>Intent matched</span>' + icon('info') + '<b>Yes</b></li><li>' + tick() + '<span>Grounded answer <small>(from knowledge)</small></span>' + icon('info') + '<b>Yes</b></li><li><span class="hhs-warning">!</span><span>Action requires approval</span>' + icon('info') + '<b class="is-warning" data-hhs-approval-result>Yes</b></li></ul></div></div>' +
      '<div class="hhs-panel hhs-deployment" data-hhs-panel="deployment" tabindex="-1">' + icon('rocket') + '<strong>Deployment:</strong><label><span class="hhs-sr-only">Deployment environment</span><select name="studio-environment"><option>Sandbox</option><option>Testing</option></select></label><span class="hhs-unpublished">· Not published</span></div></div></div>' +
      '<div class="hhs-results" data-hhs-results aria-busy="false"><div class="hhs-result-intro">' + icon('chart') + '<p><strong>Simulation Results <small>(Latest Run)</small></strong><span class="hhs-run-caption">Conversation &amp; action performance</span></p></div>' +
      [['target','Groundedness','High'],['bolt','Latency <small>(avg)</small>','~ 1.2 s'],['workflow','Escalations','Low']].map(function (r) { return '<div class="hhs-result">' + icon(r[0]) + '<p><strong>' + r[1] + ' <span class="hhs-info">' + icon('info') + '</span></strong><b>' + r[2] + '</b></p></div>'; }).join('') +
      '<a class="hhs-governance" href="/security">' + icon('shield') + '<p><strong>Governance &amp; Control</strong><span>RBAC · Audit Logs · Data Policy · Consent</span></p>' + icon('chevron') + '</a></div>' +
      '<span class="hhs-sr-only" role="status" aria-live="polite" data-hhs-live></span></div></div></div>';
    renderScenario();
    section.addEventListener('click', function (event) {
      var b = event.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-hhs-run')) runSimulation();
      else if (b.hasAttribute('data-hhs-another')) {
        if (running) return; scenario = (scenario + 1) % scenarios.length;
        section.querySelector('[data-hhs-scenario]').value = String(scenario); runSimulation();
      } else if (b.hasAttribute('data-hhs-save')) {
        b.querySelector('span').textContent = 'Saved'; section.querySelector('[data-hhs-live]').textContent = 'Draft saved in this preview.';
      } else if (b.hasAttribute('data-hhs-approval')) {
        var enabled = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(enabled));
        section.querySelector('[data-hhs-approval-result]').textContent = enabled ? 'Yes' : 'No';
      } else if (b.hasAttribute('data-hhs-stage') || b.hasAttribute('data-hhs-nav')) {
        var value = b.getAttribute('data-hhs-stage') || b.getAttribute('data-hhs-nav');
        setStage(value === 'overview' ? 'persona' : value);
        section.querySelectorAll('[data-hhs-nav]').forEach(function (n) { n.setAttribute('aria-pressed', String(n.getAttribute('data-hhs-nav') === value)); });
        var panel = section.querySelector('[data-hhs-panel="' + value + '"]'); if (panel) panel.focus({preventScroll:true});
      }
    });
    section.querySelector('[data-hhs-scenario]').addEventListener('change', function (event) {
      clearTimeout(timer); if (running) finishSimulation();
      scenario = Number(event.target.value); renderScenario();
      section.querySelector('.hhs-run-caption').textContent = 'Ready to simulate';
    });
    section.querySelector('.hhs-persona').addEventListener('input', function () {
      section.querySelector('[data-hhs-save] span').textContent = 'Save';
    });
  }
  function place() {
    var anchor = document.getElementById('integrations-workflows');
    if (!anchor || !anchor.parentNode) return false;
    if (!section) build();
    if (anchor.nextElementSibling !== section) anchor.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () {
      var anchor = document.getElementById('integrations-workflows');
      if (!section.isConnected || !anchor || anchor.nextElementSibling !== section) place();
    }).observe(document.body, { childList:true, subtree:true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
