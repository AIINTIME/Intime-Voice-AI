/* Local interactions for /omnichannel. No messages, assignments or bookings leave the browser. */
(function () {
  'use strict';
  var root = document.querySelector('.hhom-main');
  if (!root) return;
  var tabs = Array.from(root.querySelectorAll('[data-omni-tab]'));
  function selectTab(button, focus) {
    tabs.forEach(function (tab) {
      var selected = tab === button;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    });
    if (focus) button.focus();
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () { selectTab(tab, false); });
    tab.addEventListener('keydown', function (event) {
      var next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      selectTab(tabs[next], true);
    });
  });

  var touchpoints = {
    chat: { title: 'The first enquiry is captured', summary: 'Swapnil asks about cardiology services on the website. The request and preferred callback details become the starting point for the next interaction.', tag: 'Intent captured' },
    voice: { title: 'The team has more to work with', summary: 'The voice conversation adds the preferred specialist and day. Those details stay alongside the earlier web enquiry, ready for the next touchpoint.', tag: 'Preferences added' },
    whatsapp: { title: 'Appointment confirmed', summary: 'Swapnil selected the 11:30 AM slot. The appointment outcome and confirmation are now part of the same customer story.', tag: 'Outcome recorded' }
  };
  var touchButtons = Array.from(root.querySelectorAll('[data-omni-touch]'));
  touchButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var point = touchpoints[button.getAttribute('data-omni-touch')];
      touchButtons.forEach(function (item) { item.setAttribute('aria-pressed', String(item === button)); });
      root.querySelector('[data-touch-title]').textContent = point.title;
      root.querySelector('[data-touch-summary]').textContent = point.summary;
      root.querySelector('[data-touch-tag]').textContent = point.tag;
    });
  });

  var handoff = root.querySelector('[data-omni-handoff]');
  var originalButton = handoff.innerHTML;
  handoff.addEventListener('click', function () {
    var assigned = handoff.getAttribute('aria-pressed') !== 'true';
    handoff.setAttribute('aria-pressed', String(assigned));
    root.querySelector('[data-handoff-owner]').textContent = assigned ? 'Moumita · Support team' : 'AI employee';
    root.querySelector('[data-handoff-state]').textContent = assigned ? 'Assigned to a person' : 'Handling enquiry';
    root.querySelector('[data-handoff-result]').textContent = assigned ? 'Preview: the support team receives the conversation, customer request and actions taken. No live assignment was made.' : 'Try the preview to see the assignment change.';
    if (assigned) handoff.textContent = 'Reset handoff preview';
    else handoff.innerHTML = originalButton;
  });
})();
