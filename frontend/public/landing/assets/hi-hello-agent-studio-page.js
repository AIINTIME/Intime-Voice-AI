/* AI Agent Studio page (/ai-agent-studio).
   1) Scroll reveal: elements marked data-reveal fade up once, when they first come into view; --d (set inline) staggers them.
      Without IntersectionObserver, or with reduced motion, everything just shows.
   2) The Agent Studio preview window ([data-hhas-win]): a local simulation. Nothing is sent or stored: no request is made, and what
      you type stays in the page. Run Simulation / Test Another play a sample conversation; the stage tabs and the side rail highlight
      the matching panel; the approval switch changes the third evaluation row; Save only changes its own label. */
(function () {
  'use strict';
  var items = document.querySelectorAll('[data-reveal]');
  if (!items.length) return;
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (reduce || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('hhas-motion');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
  Array.prototype.forEach.call(items, function (el) { io.observe(el); });
})();

(function () {
  'use strict';
  var win = document.querySelector('[data-hhas-win]');
  if (!win) return;

  // Sample conversations. Illustrative only: they are not real customer data or real policies.
  var scenarios = [
    { q: 'Where is service request SR-78456?', a: 'I found your request. It is currently in progress. Would you like me to notify you once it is resolved?' },
    { q: 'Can you help me update my delivery address?', a: 'Of course. I can prepare the address update and request approval before making any changes to your order.' },
    { q: 'What is the return policy for my order?', a: 'You can request a return within 30 days of delivery. I can check your order and guide you through the next steps.' }
  ];
  var idx = 0, running = false, timer = 0;

  function $(sel) { return win.querySelector(sel); }
  function all(sel) { return Array.prototype.slice.call(win.querySelectorAll(sel)); }
  var qEl = $('[data-q]'), aEl = $('[data-a]'), live = $('[data-live]'), caption = $('[data-caption]');
  var runBtn = $('[data-run]'), runLabel = runBtn.querySelector('span'), saveBtn = $('[data-save]'), saveLabel = saveBtn.querySelector('span');
  var select = $('[data-scenario]'), approval = $('[data-approval]'), approvalResult = $('[data-approval-result]');
  var CAPTION = caption.textContent;

  function render() { qEl.textContent = scenarios[idx].q; aEl.textContent = scenarios[idx].a; }
  function approvalOn() { return approval.getAttribute('aria-checked') === 'true'; }

  // Highlight a stage: the stage tabs and the side rail follow each other, and the matching panel gets a soft ring.
  function setStage(name, fromUser) {
    all('[data-stage]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-stage') === name)); });
    var cur = $('[data-nav][aria-pressed="true"]');
    if (!cur || cur.getAttribute('data-nav') !== name) {
      var match = $('[data-nav="' + name + '"]');
      all('[data-nav]').forEach(function (n) { n.setAttribute('aria-pressed', String(n === match)); });
    }
    all('[data-panel]').forEach(function (p) { p.classList.toggle('is-focus', !!fromUser && p.getAttribute('data-panel') === name); });
  }
  all('[data-stage]').forEach(function (b) { b.addEventListener('click', function () { setStage(b.getAttribute('data-stage'), true); }); });
  all('[data-nav]').forEach(function (b) {
    b.addEventListener('click', function () {
      setStage(b.getAttribute('data-nav'), true);
      all('[data-nav]').forEach(function (n) { n.setAttribute('aria-pressed', String(n === b)); });
    });
  });

  function finish() {
    running = false; clearTimeout(timer);
    win.classList.remove('is-running', 'is-waiting');
    runBtn.disabled = false; runLabel.textContent = 'Run Simulation';
    caption.textContent = 'Latest run complete';
    live.textContent = 'Simulation complete. Intent matched, answer grounded. Human approval ' + (approvalOn() ? 'enabled' : 'disabled') + ' for sensitive actions.';
  }
  function run() {
    if (running) return;
    running = true; render(); setStage('simulation', true);
    win.classList.add('is-running', 'is-waiting');
    runBtn.disabled = true; runLabel.textContent = 'Simulating…';
    caption.textContent = 'Testing conversation…';
    live.textContent = 'Running a sample conversation.';
    timer = setTimeout(function () { win.classList.remove('is-waiting'); timer = setTimeout(finish, 1000); }, 850);
  }

  runBtn.addEventListener('click', run);
  $('[data-again]').addEventListener('click', function () {
    if (running) return;
    idx = (idx + 1) % scenarios.length; select.value = String(idx); run();
  });
  select.addEventListener('change', function () {
    clearTimeout(timer); if (running) finish();
    idx = Number(select.value) || 0; render(); caption.textContent = 'Ready to simulate';
  });
  approval.addEventListener('click', function () {
    var on = !approvalOn();
    approval.setAttribute('aria-checked', String(on));
    approvalResult.textContent = on ? 'Yes' : 'No';
    live.textContent = 'Human approval ' + (on ? 'enabled' : 'disabled') + ' for sensitive actions.';
  });
  saveBtn.addEventListener('click', function () { saveLabel.textContent = 'Saved'; live.textContent = 'Draft saved in this preview only.'; });
  win.addEventListener('input', function (e) { if (e.target.closest('.hhas-pp')) saveLabel.textContent = 'Save'; });
  all('.hhas-fb button[aria-pressed]').forEach(function (b) {
    b.addEventListener('click', function () {
      var on = b.getAttribute('aria-pressed') !== 'true';
      all('.hhas-fb button[aria-pressed]').forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
      b.setAttribute('aria-pressed', String(on));
    });
  });
  render(); caption.textContent = CAPTION;
})();
