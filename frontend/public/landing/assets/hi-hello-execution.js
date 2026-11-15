/* Conversation-to-execution showcase. All scenarios are local, illustrative demos. */
(function () {
  'use strict';
  if (window.__hhExecution) return;
  window.__hhExecution = true;
  var paths = {
    box: '<path d="m12 2 10 5v10l-10 5-10-5V7l10-5Zm0 10v10M2 7l10 5 10-5M7 4.5l10 5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/><circle cx="17" cy="18" r="4"/><path d="M17 16v2l1 1"/>',
    people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
    card: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20M6 15h3m4 0h2"/>',
    support: '<path d="M3 13v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-3"/><rect x="2" y="11" width="5" height="7" rx="2"/><rect x="17" y="11" width="5" height="7" rx="2"/><path d="M11 20h3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 5.2 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L9 10.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.8.7a2 2 0 0 1 .8 1.1Z"/>',
    whatsapp: '<path d="m3 21 1.5-5A9 9 0 1 1 8 20l-5 1Z"/><path d="M8 7c0 5 4 9 8 9l1-2-3-1-1 1a9 9 0 0 1-3-3l1-1-1-3H8Z"/>',
    chat: '<path d="M21 15a3 3 0 0 1-3 3H9l-5 4v-4a3 3 0 0 1-2-3V5a3 3 0 0 1 3-3h13a3 3 0 0 1 3 3v10Z"/><path d="M7 9h.01M12 9h.01M17 9h.01" stroke-width="3"/>',
    user: '<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3"/>',
    layers: '<path d="m12 2 10 6-10 6L2 8l10-6ZM2 12l10 6 10-6M2 16l10 6 10-6"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 12h8M8 16h5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
    sparkle: '<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8L12 2Z"/><path d="m21 2 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    play: '<path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke="none"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  function mark(small) {
    return '<span class="hhe-orb' + (small ? ' hhe-orb-small' : '') + '" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M17 14v36M47 14v36M17 32h30" fill="none" stroke="white" stroke-width="11" stroke-linecap="round"/></svg></span>';
  }
  var scenarios = [
    { label: 'Order Taking', icon: 'box', ask: "Hi, I'd like to order 500 units of Product A.", reply: "Sure! I can help with that.<br>I see you’re a returning customer. You’ve ordered this product 3 times before.<br>500 units are in stock, priced at ₹425 per unit, and can be delivered by 18 Nov. Shall I place the order?", agree: 'Yes, please go ahead.', done: 'Done! Your order <strong>PO-78453</strong> has been created.<br>I’ve sent the confirmation and payment link on WhatsApp. Would you like anything else?', summary: 'Order created and customer notified.', steps: [['user', 'Customer Identified', 'Returning customer (3 past orders)'], ['layers', 'Systems Checked', 'Inventory · Pricing · Credit Policy'], ['file', 'Order Created', 'PO-78453 | 500 Units'], ['whatsapp', 'Confirmation & Payment', 'Sent on WhatsApp']] },
    { label: 'Appointment Booking', icon: 'calendar', ask: 'Hi, can I book a consultation for tomorrow morning?', reply: 'Of course! I’ve found your customer record and checked the calendar.<br>There’s an appointment available at 10:30 AM tomorrow. Would that work for you?', agree: 'Yes, 10:30 AM works perfectly.', done: 'You’re booked! Your appointment <strong>AP-2048</strong> is confirmed.<br>I’ve sent the details and a calendar invitation on WhatsApp.', summary: 'Appointment booked and confirmation sent.', steps: [['user', 'Customer Identified', 'Existing customer profile found'], ['calendar', 'Availability Checked', 'Calendar · Service · Time Slot'], ['file', 'Appointment Booked', 'AP-2048 | Tomorrow, 10:30 AM'], ['whatsapp', 'Confirmation Sent', 'Details and calendar invitation']] },
    { label: 'Lead Qualification', icon: 'people', ask: 'We’re looking for an AI solution for our sales team.', reply: 'I’d be happy to help! Could you tell me about your team and what you’d like to automate?<br>I can recommend the right solution and arrange a demonstration.', agree: 'We have 25 people and want to automate lead follow-ups.', done: 'Thank you! I’ve created lead <strong>LD-4092</strong> and shared your requirements with our sales team.<br>You’ll receive the demo booking options on WhatsApp.', summary: 'Lead qualified and assigned to sales.', steps: [['user', 'Lead Identified', 'Contact and business details captured'], ['layers', 'Requirements Understood', '25-person team · Lead Follow-ups'], ['file', 'CRM Record Created', 'LD-4092 | Assigned to Sales'], ['whatsapp', 'Next Steps Shared', 'Demo booking options sent']] },
    { label: 'Payment Follow-up', icon: 'card', ask: 'Hi, could you help me with my pending invoice?', reply: 'Certainly. I’ve found invoice <strong>INV-2078</strong> for ₹21,250 and checked the due date.<br>Would you like me to send you a secure payment link?', agree: 'Yes, please send me the link on WhatsApp.', done: 'Done! I’ve sent the payment link for <strong>INV-2078</strong> on WhatsApp.<br>Your follow-up has been recorded, and I can help if you have any questions.', summary: 'Payment link sent and follow-up recorded.', steps: [['user', 'Customer Identified', 'Billing account matched'], ['layers', 'Invoice Checked', 'INV-2078 · ₹21,250 · Due Date'], ['file', 'Follow-up Recorded', 'Payment link prepared'], ['whatsapp', 'Payment Link Shared', 'Sent securely on WhatsApp']] },
    { label: 'Customer Support', icon: 'support', ask: 'Hi, I need an update on the delivery of my order.', reply: 'I can help with that. I’ve found your order <strong>ORD-5082</strong> and checked the shipment.<br>It’s on the way and expected to arrive tomorrow. Would you like the tracking details?', agree: 'Yes, please share the tracking details.', done: 'I’ve sent the tracking details on WhatsApp and recorded your request as <strong>CS-1062</strong>.<br>Is there anything else I can help you with?', summary: 'Delivery update shared and request resolved.', steps: [['user', 'Customer Identified', 'Customer and order matched'], ['layers', 'Shipment Checked', 'ORD-5082 · In Transit'], ['file', 'Support Request Resolved', 'CS-1062 | Delivery Update'], ['whatsapp', 'Customer Updated', 'Tracking details sent on WhatsApp']] }
  ];
  var channels = [['phone', 'Voice Call'], ['whatsapp', 'WhatsApp'], ['chat', 'Web Chat']];
  var selected = 0, channel = 0, elapsed = 14, playing = true, visible = false, section = null, stackControl = null;
  var waveHeights = [3,5,8,12,20,15,28,36,23,32,18,13,22,37,48,29,36,24,18,29,17,13,20,31,23,34,18,12,20,13,9,16,21,13,8,5,3];
  function wave() {
    return '<span class="hhe-wave" aria-hidden="true">' + waveHeights.map(function (height, i) {
      return '<i style="--h:' + height + 'px;--delay:-' + (i * .13).toFixed(2) + 's;--c:' + (i < 23 ? '#008bff' : '#19d929') + '"></i>';
    }).join('') + '</span>';
  }
  function message(text, agent) {
    return '<div class="hhe-message' + (agent ? ' hhe-agent-message' : '') + '">' + (agent ? mark(true) : '<span class="hhe-customer-mark">' + icon(channels[channel][0]) + '</span>') + '<p>' + text + '</p></div>';
  }
  function render() {
    if (!section) return;
    section.querySelectorAll('.hhe-console').forEach(function (card) {
      var index = Number(card.dataset.hheCard), scenario = scenarios[index];
      card.querySelectorAll('[data-hhe-scenario]').forEach(function (button, i) { button.setAttribute('aria-selected', String(i === index)); button.tabIndex = i === index ? 0 : -1; });
      card.querySelectorAll('[data-hhe-channel]').forEach(function (button, i) { button.setAttribute('aria-selected', String(i === channel)); button.tabIndex = i === channel ? 0 : -1; });
      card.querySelector('.hhe-channel-label').innerHTML = icon(channels[channel][0]) + '<span><strong>' + channels[channel][1] + '</strong> (Live Demo)</span>';
      card.querySelector('.hhe-messages').innerHTML = message(scenario.ask, false) + message(scenario.reply, true) + message(scenario.agree, false) + message(scenario.done, true);
      card.querySelector('.hhe-result-summary').textContent = scenario.summary;
      card.querySelector('.hhe-result-list').innerHTML = scenario.steps.map(function (step) {
        return '<li><span class="hhe-step-icon' + (step[0] === 'whatsapp' ? ' hhe-green' : '') + '">' + icon(step[0]) + '</span><span><strong>' + step[1] + '</strong><small>' + step[2] + '</small></span><span class="hhe-check">' + icon('check') + '</span></li>';
      }).join('');
      card.querySelector('.hhe-demo').setAttribute('aria-labelledby', 'hhe-scenario-' + index + '-' + index);
    });
    clock();
  }
  function tabs(group, attribute, count, choose, vertical) {
    group.addEventListener('click', function (event) { var button = event.target.closest('[' + attribute + ']'); if (button) choose(Number(button.getAttribute(attribute))); });
    group.addEventListener('keydown', function (event) {
      var button = event.target.closest('[' + attribute + ']'); if (!button) return;
      var index = Number(button.getAttribute(attribute)), next = index;
      if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) next = (index + 1) % count;
      else if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) next = (index + count - 1) % count;
      else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = count - 1; else return;
      event.preventDefault();
      if (choose(next, true) !== false) group.querySelector('[' + attribute + '="' + next + '"]').focus({ preventScroll: true });
    });
  }
  function clock() {
    if (section) section.querySelectorAll('.hhe-time').forEach(function (time) { time.textContent = String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0'); });
  }
  function animateStack() {
    var stack = section.querySelector('.hhe-stack'), original = stack.querySelector('.hhe-console');
    var pin = document.createElement('div'), deck = document.createElement('div');
    pin.className = 'hhe-pin'; deck.className = 'hhe-deck';
    stack.appendChild(pin); pin.appendChild(deck); deck.appendChild(original);
    var cards = scenarios.map(function (scenario, index) {
      var card = index === 0 ? original : original.cloneNode(true);
      card.dataset.hheCard = index; card.setAttribute('aria-label', scenario.label + ' workflow');
      card.querySelector('.hhe-demo').id = 'hhe-demo-' + index;
      card.querySelectorAll('[data-hhe-scenario]').forEach(function (button, i) { button.id = 'hhe-scenario-' + index + '-' + i; button.setAttribute('aria-controls', 'hhe-demo-' + index); });
      card.querySelectorAll('[data-hhe-channel]').forEach(function (button) { button.setAttribute('aria-controls', 'hhe-demo-' + index); });
      if (index > 0) deck.appendChild(card);
      return card;
    });
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var mode = 'single', height = 0, step = 600, pinTop = 104, paintFrame = 0, measureFrame = 0, focusGoal = null;
    function current() {
      section.dataset.hheActiveScenario = String(selected);
      cards.forEach(function (card, index) {
        var interactive = mode === 'flow' || index === selected;
        if (!interactive && card.contains(document.activeElement)) document.activeElement.blur();
        card.classList.toggle('is-current', index === selected);
        card.inert = !interactive; card.setAttribute('aria-hidden', String(!interactive));
      });
    }
    function startY() { return stack.getBoundingClientRect().top + window.scrollY - pinTop; }
    function flowY(index) {
      var top = deck.getBoundingClientRect().top + window.scrollY;
      for (var i = 0; i < index; i++) top += cards[i].offsetHeight + 32;
      return top - 96;
    }
    function paint() {
      paintFrame = 0;
      if (mode === 'pinned') {
        var progress = Math.max(0, Math.min(cards.length - 1, (window.scrollY - startY()) / step));
        selected = Math.min(cards.length - 1, Math.round(progress));
        cards.forEach(function (card, index) {
          var distance = index - progress, y, scale, opacity;
          if (distance < 0) {
            var outgoing = -distance;
            y = -outgoing * (height + pinTop + 40); scale = 1 - Math.min(outgoing, 1) * .025;
            opacity = Math.max(0, Math.min(1, (1 - outgoing) / .12));
          } else {
            var depth = Math.min(distance, 2);
            y = depth * 20; scale = 1 - depth * .025; opacity = index <= Math.floor(progress) + 2 ? 1 : 0;
          }
          card.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0) scale(' + scale.toFixed(4) + ')';
          card.style.opacity = String(opacity); card.style.zIndex = String(cards.length - index);
          card.style.pointerEvents = index === selected ? 'auto' : 'none';
        });
        if (focusGoal !== null && Math.abs(progress - focusGoal) < .015) {
          var goal = focusGoal; focusGoal = null;
          current(); cards[goal].querySelector('[data-hhe-scenario="' + goal + '"]').focus({ preventScroll: true });
        }
      } else if (mode === 'flow') {
        selected = 0;
        for (var i = 1; i < cards.length; i++) if (window.scrollY >= flowY(i)) selected = i;
      }
      current();
    }
    function schedulePaint() { if (!paintFrame) paintFrame = requestAnimationFrame(paint); }
    function measure() {
      measureFrame = 0;
      if (!stack.isConnected) return;
      stack.classList.remove('hhe-scroll-stack', 'hhe-flow-stack', 'hhe-single-stack');
      cards.forEach(function (card) { card.style.transform = ''; card.style.opacity = ''; card.style.zIndex = ''; card.style.pointerEvents = ''; });
      height = deck.offsetHeight;
      mode = motion.matches ? 'single' : height + 40 <= window.innerHeight - 128 ? 'pinned' : 'flow';
      stackControl.mode = mode;
      if (mode === 'pinned') {
        pinTop = Math.max(96, Math.min(160, (window.innerHeight - height - 40) / 2));
        step = Math.max(400, Math.min(700, window.innerHeight * .7));
        stack.style.setProperty('--hhe-pin-top', pinTop + 'px');
        stack.style.setProperty('--hhe-scroll-height', (height + 40 + step * (cards.length - 1)) + 'px');
        stack.style.setProperty('--hhe-scroll-step', step + 'px');
        stack.classList.add('hhe-scroll-stack');
      } else if (mode === 'flow') {
        stack.classList.add('hhe-flow-stack');
        cards.forEach(function (card, index) {
          card.style.setProperty('--hhe-flow-top', Math.min(96, window.innerHeight - card.offsetHeight - 24) + 'px');
          card.style.zIndex = String(index + 1);
        });
      } else stack.classList.add('hhe-single-stack');
      paint();
    }
    function scheduleMeasure() { if (!measureFrame) measureFrame = requestAnimationFrame(measure); }
    stackControl = {
      mode: mode,
      go: function (index, keyboard) {
        elapsed = 14; clock();
        if (mode === 'single') {
          selected = index; current(); scheduleMeasure();
          cards[index].querySelector('[data-hhe-scenario="' + index + '"]').focus({ preventScroll: true });
        } else {
          focusGoal = keyboard && mode === 'pinned' ? index : null;
          window.scrollTo({ top: mode === 'pinned' ? startY() + index * step : flowY(index), behavior: 'smooth' });
        }
        return false;
      }
    };
    stack.classList.add('hhe-single-stack'); current();
    window.addEventListener('scroll', schedulePaint, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    if (motion.addEventListener) motion.addEventListener('change', scheduleMeasure);
    if ('ResizeObserver' in window) new ResizeObserver(scheduleMeasure).observe(deck);
    if (document.fonts) document.fonts.ready.then(scheduleMeasure);
    scheduleMeasure();
  }
  function build() {
    section = document.createElement('section'); section.id = 'conversation-to-execution'; section.className = 'hhe is-playing'; section.setAttribute('aria-labelledby', 'hhe-title');
    section.innerHTML = '<div class="hhe-wrap"><header class="hhe-heading"><p class="hhe-badge">' + icon('sparkle') + '<span>Conversation to Execution</span></p><h2 id="hhe-title">From Conversation to <span>Real Execution</span></h2><p>Your AI employees converse naturally, understand context, work with your business systems<br class="hhe-desktop-break"> and get the job done — end to end.</p></header>' +
      '<div class="hhe-stack"><div class="hhe-console"><div class="hhe-workflows" role="tablist" aria-label="Business workflows" aria-orientation="vertical">' + scenarios.map(function (scenario, i) { return '<button id="hhe-scenario-' + i + '" type="button" role="tab" data-hhe-scenario="' + i + '" aria-controls="hhe-demo">' + icon(scenario.icon) + '<span>' + scenario.label + '</span></button>'; }).join('') + '</div>' +
      '<div class="hhe-demo" id="hhe-demo" role="tabpanel" tabindex="0"><div class="hhe-conversation">' + mark(false) + '<div class="hhe-transcript"><p class="hhe-channel-label"></p><div class="hhe-playback">' + wave() + '<span class="hhe-time">00:14</span><button type="button" class="hhe-pause" aria-label="Pause demo animation" aria-pressed="false">' + icon('pause') + '</button></div><div class="hhe-messages"></div></div>' +
      '<div class="hhe-channels" role="tablist" aria-label="Demo communication channel">' + channels.map(function (item, i) { return '<button type="button" role="tab" data-hhe-channel="' + i + '" aria-controls="hhe-demo">' + icon(item[0]) + '<span>' + item[1] + '</span></button>'; }).join('') + '</div></div>' +
      '<aside class="hhe-results" aria-label="Example execution results"><div class="hhe-result-heading"><span class="hhe-complete">' + icon('check') + '</span><div><h3>Execution Completed</h3><p class="hhe-result-summary"></p></div></div><ul class="hhe-result-list"></ul></aside></div></div></div>' +
      '<div class="hhe-principles">' + [ ['chat', 'Converse', 'In your customer’s preferred channel<br>(Voice, WhatsApp or Web Chat)'], ['layers', 'Understand', 'Recognize the customer, intent<br>and business context'], ['bolt', 'Execute', 'Check your systems, apply rules<br>and take the right action'], ['check', 'Confirm', 'Complete the task and keep<br>the customer informed'] ].map(function (item) { return '<div class="hhe-principle"><span class="hhe-principle-icon">' + icon(item[0]) + '</span><div><h3>' + item[1] + '</h3><p>' + item[2] + '</p></div></div>'; }).join('') + '</div></div>' +
      '<svg class="hhe-bottom-waves" viewBox="0 0 1536 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hhe-waves-color"><stop stop-color="#dceeff"/><stop offset=".5" stop-color="#f1fbff"/><stop offset="1" stop-color="#d7fae9"/></linearGradient></defs><path d="M0 15C230 95 360 215 650 200S1120 170 1330 60 1500 20 1536 10V300H0Z" fill="url(#hhe-waves-color)" opacity=".6"/><path d="M0 220C260 235 300 330 600 287S820 220 1040 260 1390 215 1536 210V300H0Z" fill="url(#hhe-waves-color)" opacity=".8"/></svg>';
    animateStack();
    section.querySelectorAll('.hhe-console').forEach(function (card) {
      tabs(card.querySelector('.hhe-workflows'), 'data-hhe-scenario', scenarios.length, function (index, keyboard) { return stackControl.go(index, keyboard); }, true);
      tabs(card.querySelector('.hhe-channels'), 'data-hhe-channel', channels.length, function (index) { channel = index; render(); }, false);
      card.querySelector('.hhe-pause').addEventListener('click', function () {
        playing = !playing; section.classList.toggle('is-playing', playing);
        section.querySelectorAll('.hhe-pause').forEach(function (button) { button.setAttribute('aria-pressed', String(!playing)); button.setAttribute('aria-label', playing ? 'Pause demo animation' : 'Resume demo animation'); button.innerHTML = icon(playing ? 'pause' : 'play'); });
      });
    });
    render();
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; section.classList.toggle('is-inview', visible); }, { threshold: .05 }).observe(section);
    else { visible = true; section.classList.add('is-inview'); }
    setInterval(function () { if (playing && visible && !document.hidden) { elapsed = (elapsed + 1) % 180; clock(); } }, 1000);
    return section;
  }
  var tries = 0;
  function place() {
    var employees = document.getElementById('ai-agents-platform');
    if (!employees || !employees.parentElement) return false;
    if (!section) build();
    if (employees.nextElementSibling !== section) employees.insertAdjacentElement('afterend', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    new MutationObserver(function () { if (!section.isConnected || section.previousElementSibling !== document.getElementById('ai-agents-platform')) place(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
