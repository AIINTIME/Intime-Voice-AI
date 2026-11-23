/* Reference-inspired industry showcase, immediately after conversation to execution. */
(function () {
  'use strict';

  var ICONS = {
    education: '<path d="m2 9 10-5 10 5-10 5-10-5Z"/><path d="M6 11v6c4 3 8 3 12 0v-6M22 9v7"/>',
    manufacturing: '<path d="M3 21h18V3h-4v10l-6-4v5l-8-4v11Z"/><path d="M7 17h1m4 0h1m4 0h1"/>',
    retail: '<path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/>',
    finance: '<ellipse cx="15" cy="5" rx="6" ry="3"/><path d="M9 5v4c0 4 12 4 12 0V5M15 13c4 0 6-1 6-3v5c0 2-2 3-6 3"/><ellipse cx="8" cy="13" rx="6" ry="3"/><path d="M2 13v4c0 4 12 4 12 0v-4M2 17v3c0 4 12 4 12 0v-3"/>',
    healthcare: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"/>',
    government: '<path d="m2 8 10-6 10 6v2H2V8ZM5 13v7m5-7v7m4-7v7m5-7v7M2 23h20"/>',
    realestate: '<path d="M3 22V10l7-3v15M10 22V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v18M1 22h22M6 12v1m0 4v1M14 6v1m3-1v1m-3 4v1m3-1v1m-3 4v1m3-1v1"/>',
    chat: '<path d="M21 11.5a9 9 0 0 1-9 8.5 10 10 0 0 1-4-.8L2 22l2-6a8 8 0 0 1-1-4.5A9 9 0 0 1 12 3a9 9 0 0 1 9 8.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-width="2.5"/>',
    people: '<path d="M3 21v-3a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v3M17 13a5 5 0 0 1 5 5v3"/><circle cx="9.5" cy="6" r="4"/><path d="M17 2a4 4 0 0 1 0 8"/>',
    calendar: '<rect x="3" y="5" width="18" height="17" rx="1.5"/><path d="M3 10h18M7 2v5m10-5v5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 5.2 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.7l.5 2.7a2 2 0 0 1-.6 1.8L8.7 10.5a16 16 0 0 0 4.8 4.8l1.3-1.3a2 2 0 0 1 1.8-.6l2.7.5a2 2 0 0 1 1.7 2Z"/><path d="M16 3a6 6 0 0 1 6 6M16 7a2 2 0 0 1 2 2"/>',
    headset: '<path d="M4 14v-3a8 8 0 0 1 16 0v3M20 19v1a2 2 0 0 1-2 2h-4"/><rect x="2" y="12" width="5" height="8" rx="2"/><rect x="17" y="12" width="5" height="8" rx="2"/>',
    voice: '<path d="M3 10v4M7 6v12M11 3v18M15 7v10M19 5v14M23 10v4"/>',
    stock: '<path d="m12 2 8 4v5l-8 4-8-4V6l8-4ZM4 6l8 4 8-4M12 10v5M4 11l-3 2v6l6 3 5-3 5 3 6-3v-6l-3-2M1 13l6 3 5-3 5 3 6-3M7 16v6m10-6v6m-5-7v4"/>',
    check: '<path d="m7 12 3 3 7-7"/><circle cx="12" cy="12" r="10"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    play: '<path d="m8 4 12 8-12 8V4Z"/>',
    replay: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>'
  };

  var DATA = [
    {
      key: 'healthcare', label: 'Healthcare',
      image: 'healthcare-hospital.jpg',
      description: 'AI for patient support, appointment management, care coordination, and post-treatment follow-ups.',
      alt: 'A modern hospital with an illuminated blue medical cross, warm entrance lighting, and healthcare professionals walking toward the doors.',
      stats: [['calendar', '70%', 'Faster appointment booking'], ['people', '3.2×', 'Higher patient satisfaction'], ['headset', '50%', 'Lower support effort']],
      prompt: 'Appointments, hospital information, or follow-up help?',
      reply: 'Coordinate appointments, answer routine hospital enquiries, and help patients stay connected with the care team.'
    },
    {
      key: 'education', label: 'Education',
      description: 'AI conversations for student engagement, admissions, and support across the entire learning journey.',
      alt: 'Students walking toward a modern university building on a sunny campus.',
      stats: [['chat', '70%', 'Faster query resolution'], ['people', '3×', 'Higher admission conversions'], ['calendar', '24×7', 'Student & parent support']],
      prompt: 'Admissions, fees, or course details?',
      reply: 'We can help with course enquiries, admissions questions, and student support. Book a demo to explore an AI assistant for your institution.'
    },
    {
      key: 'manufacturing', label: 'Manufacturing',
      image: 'manufacturing-robotics.jpg',
      description: 'AI conversations for customer enquiries, order coordination, and support across your manufacturing operations.',
      alt: 'An orange industrial robotic arm working on a metal component along an automated factory assembly line.',
      stats: [['chat', '24×7', 'Customer enquiry support'], ['people', 'Connected', 'Order & invoice context'], ['calendar', 'End to end', 'Coordinated follow-ups']],
      prompt: 'Orders, invoices, or delivery updates?',
      reply: 'Connect your approved order and invoice information to help customers get answers and coordinate follow-ups. Book a demo to explore your manufacturing workflow.'
    },
    {
      key: 'retail', label: 'Retail & FMCG',
      image: 'retail-shopping-cart.jpg',
      description: 'AI voice agents answer customer calls, capture spoken shopping lists item by item, check availability, and prepare the cart.',
      alt: 'A shopping cart filled with fresh groceries, milk, and a baguette in a supermarket aisle with colorful shelves.',
      stats: [['chat', '24×7', 'Product & order enquiries'], ['people', 'Personal', 'Customer conversations'], ['calendar', 'One flow', 'Purchase to aftercare']],
      prompt: 'Products, orders, or delivery help?',
      reply: 'Help shoppers find product information, get order updates, and reach your support team. Book a demo to explore your retail customer experience.'
    },
    {
      key: 'finance', label: 'BFSI',
      image: 'finance-bank-entrance.jpg',
      description: 'AI voice assistants provide 24×7 customer support, guide banking enquiries, and coordinate service requests and follow-ups.',
      alt: 'A businessman approaching a modern glass bank entrance beside a stone facade with a Bank sign and green planters.',
      stats: [['chat', '24×7', 'Routine service enquiries'], ['people', 'Guided', 'Customer onboarding'], ['calendar', 'Connected', 'Service & follow-up']],
      prompt: 'Services, applications, or support?',
      reply: 'Answer routine questions from approved sources, guide service requests, and connect customers with your team. Book a demo to explore your financial services workflow.'
    },
    {
      key: 'government', label: 'Government',
      image: 'government-india-secretariat.jpg',
      description: 'AI conversations for citizen enquiries, public services, and accessible support across government departments.',
      alt: 'An Indian government building with a sandstone dome, the Indian flag, and formal gardens beneath a clear blue sky.',
      stats: [['chat', '24×7', 'Citizen enquiry support'], ['people', 'Accessible', 'Public service guidance'], ['calendar', 'One place', 'Requests & next steps']],
      prompt: 'Services, applications, or appointments?',
      reply: 'Help citizens find approved service information and coordinate requests with the right department. Book a demo to explore a public service assistant.'
    },
    {
      key: 'realestate', label: 'Real Estate',
      image: 'realestate-pool-residences.jpg',
      description: 'AI voice assistance for property inquiries, site visits, bookings, pricing, and post-sales support.',
      alt: 'Modern apartment towers with warm evening lights overlooking a landscaped swimming pool and poolside gardens at dusk.',
      stats: [['chat', '24×7', 'Property enquiry support'], ['people', 'Qualified', 'Buyer preferences'], ['calendar', 'Connected', 'Site visits & follow-ups']],
      prompt: 'Properties, pricing, or a site visit?',
      reply: 'Answer project questions, capture buyer preferences, and coordinate site visits with your sales team. Book a demo to explore your property sales assistant.'
    }
  ];

  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }

  function buildShoppingJourney(host) {
    return window.HiHelloShoppingFilm(host, icon);
  }

  function buildUseCaseList(host, industry) {
    var education = industry === 'education';
    var points = education ? [
      ['Admissions & Enquiries', 'Course details, eligibility, fees & application support'],
      ['Academic Support', 'Class schedules, subjects, assignments & updates'],
      ['Exams & Results', 'Exam dates, hall tickets, results & re-evaluation info'],
      ['Campus Services', 'Hostel, transport, library, facilities & helpdesk'],
      ['Student & Parent Assistance', 'Attendance, progress, dues & important alerts'],
      ['Events & Announcements', 'Workshops, seminars, placements & campus updates']
    ] : [
      ['Shopfloor Support', 'Real-time SOPs, machine help & troubleshooting'],
      ['Maintenance Scheduling', 'Log issues, schedule service & get updates'],
      ['Production & Operations Queries', 'Check production status, plans & line updates'],
      ['Inventory & Material Requests', 'Check stock, raise requests & track availability'],
      ['Safety & Compliance Guidance', 'Get safety instructions, policies & compliance info'],
      ['Workforce & HR Support', 'Shift details, leaves, training & company updates']
    ];
    var card = document.createElement('div');
    card.className = 'hhi-use-cases hhi-' + industry;
    card.hidden = true;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'AI Voice Use Cases for ' + (education ? 'Education' : 'Manufacturing'));
    card.innerHTML = '<ul class="hhi-use-case-points hhi-' + industry + '-points">' + points.map(function (point) {
      return '<li><strong>' + point[0] + '</strong><span>' + point[1] + '</span></li>';
    }).join('') + '</ul>';
    host.appendChild(card);
    return card;
  }

  var section;
  function build() {
    section = document.createElement('section');
    section.id = 'industries';
    section.className = 'hhi';
    section.setAttribute('data-track-view', 'industry_solutions');
    section.setAttribute('aria-labelledby', 'hhi-heading');
    section.innerHTML = '<svg class="hhi-waves" viewBox="0 0 1536 1024" preserveAspectRatio="none" aria-hidden="true"><path d="M820 0h716v50c-220 8-246 146-474 140C944 186 893 148 820 0Z"/><path d="M0 778c180 48 188 150 420 176s325 58 460 70H0Z"/></svg>' +
      '<div class="hhi-wrap"><div class="hhi-heading"><p class="hhi-eyebrow">Industries</p><h2 id="hhi-heading" class="hhi-h">Ready-to-Use AI Employees for Real Industries</h2><p class="hhi-sub">Pre-built, customizable AI employees for your industry\'s real workflows - from healthcare and education to manufacturing, retail and more.</p></div>' +
      '<div class="hhi-panel"><div class="hhi-sidebar"><div class="hhi-intro"><h3 class="hhi-title"></h3><p class="hhi-text"></p></div>' +
      '<div class="hhi-tabs" role="tablist" aria-label="Industries" aria-orientation="vertical">' + DATA.map(function (d, i) {
        return '<button class="hhi-tab" id="hhi-tab-' + d.key + '" type="button" role="tab" aria-selected="' + (i === 0) + '" aria-controls="hhi-detail" tabindex="' + (i === 0 ? '0' : '-1') + '">' + icon(d.key) + '<span>' + d.label + '</span><span class="hhi-tab-arrow">' + icon('arrow') + '</span></button>';
      }).join('') + '</div></div>' +
      '<div class="hhi-visual" id="hhi-detail" role="tabpanel" aria-labelledby="hhi-tab-education" tabindex="0"><div class="hhi-photo-wrap"><img class="hhi-photo" src="/assets/industries/education.jpg" alt="' + DATA[0].alt + '" width="1448" height="1086" loading="lazy" decoding="async"></div><div class="hhi-photo-shade"></div><ul class="hhi-stats" aria-label="Illustrative industry outcomes"></ul>' +
      '<div class="hhi-chat-detail" id="hhi-chat-detail" hidden><div class="hhi-chat-header"><span>Hi &amp; Hello</span><button class="hhi-chat-close" type="button" aria-label="Close industry assistant">' + icon('close') + '</button></div><p class="hhi-chat-reply"></p><a class="hhi-chat-cta" href="/contact-sales">Book a demo ' + icon('arrow') + '</a></div>' +
      '<button class="hhi-chat" type="button" aria-expanded="false" aria-controls="hhi-chat-detail"><span class="hhi-chat-mark" aria-hidden="true">H<span>i</span></span><span class="hhi-chat-copy"><span>Hi! How can I help you today?</span><span class="hhi-chat-prompt"></span></span><span class="hhi-chat-send">' + icon('send') + '</span></button></div></div></div>';

    var current = -1;
    var tabs = section.querySelectorAll('.hhi-tab');
    var photo = section.querySelector('.hhi-photo');
    var visual = section.querySelector('.hhi-visual');
    var chat = section.querySelector('.hhi-chat');
    var chatDetail = section.querySelector('.hhi-chat-detail');
    var shoppingJourney = buildShoppingJourney(visual);
    var bfsiFilm = window.HiHelloBfsiFilm(visual, icon);
    var healthcareFilm = window.HiHelloHealthcareFilm(visual, icon);
    var governmentFilm = window.HiHelloGovernmentFilm(visual, icon);
    var realEstateFilm = window.HiHelloRealEstateFilm(visual, icon);
    var manufacturingList = buildUseCaseList(visual, 'manufacturing');
    var educationList = buildUseCaseList(visual, 'education');
    var tabMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var switchAnimations = [];
    function cancelSwitchAnimations() {
      switchAnimations.forEach(function (animation) { animation.cancel(); });
      switchAnimations = [];
    }
    function animateSwitch() {
      cancelSwitchAnimations();
      if (tabMotion.matches || typeof visual.animate !== 'function') return;
      var content = visual.querySelector('.hhi-film:not([hidden]),.hhi-use-cases:not([hidden])');
      if (content) switchAnimations.push(content.animate([
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' }));
      switchAnimations.push(visual.querySelector('.hhi-photo-wrap').animate([
        { opacity: 0.6, transform: 'scale(1.015)' },
        { opacity: 1, transform: 'scale(1)' }
      ], { duration: 360, easing: 'ease-out' }));
      switchAnimations.push(section.querySelector('.hhi-intro').animate([
        { opacity: 0.4, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 240, easing: 'ease-out' }));
    }
    if (tabMotion.addEventListener) tabMotion.addEventListener('change', function () {
      if (tabMotion.matches) cancelSwitchAnimations();
    });
    function closeChat() {
      chat.setAttribute('aria-expanded', 'false');
      chatDetail.hidden = true;
    }
    function show(index, focus) {
      if (index === current) return;
      var switching = current !== -1;
      current = index;
      var d = DATA[index];
      var isRetail = d.key === 'retail';
      var isFinance = d.key === 'finance';
      var isHealthcare = d.key === 'healthcare';
      var isGovernment = d.key === 'government';
      var isRealEstate = d.key === 'realestate';
      var isManufacturing = d.key === 'manufacturing';
      var isEducation = d.key === 'education';
      section.setAttribute('data-industry', d.key);
      section.querySelector('.hhi-stats').hidden = isRetail || isFinance || isHealthcare || isGovernment || isRealEstate || isManufacturing || isEducation;
      chat.hidden = isRetail || isFinance || isHealthcare || isGovernment || isRealEstate || isManufacturing || isEducation;
      shoppingJourney.setActive(isRetail);
      bfsiFilm.setActive(isFinance);
      healthcareFilm.setActive(isHealthcare);
      governmentFilm.setActive(isGovernment);
      realEstateFilm.setActive(isRealEstate);
      manufacturingList.hidden = !isManufacturing;
      educationList.hidden = !isEducation;
      tabs.forEach(function (tab, i) {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      section.querySelector('.hhi-title').textContent = d.label;
      section.querySelector('.hhi-text').textContent = d.description;
      section.querySelector('.hhi-stats').innerHTML = d.stats.map(function (stat) {
        return '<li class="hhi-stat">' + icon(stat[0]) + '<div><strong>' + stat[1] + '</strong><span>' + stat[2] + '</span></div></li>';
      }).join('');
      section.querySelector('.hhi-chat-prompt').textContent = d.prompt;
      section.querySelector('.hhi-chat-reply').textContent = d.reply;
      visual.setAttribute('aria-labelledby', 'hhi-tab-' + d.key);
      photo.src = '/assets/industries/' + (d.image || d.key + '.jpg');
      photo.alt = d.alt;
      closeChat();
      if (switching) animateSwitch();
      if (focus) tabs[index].focus();
    }
    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () { show(index, false); });
      tab.addEventListener('keydown', function (event) {
        var next;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % DATA.length;
        if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (current + DATA.length - 1) % DATA.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = DATA.length - 1;
        if (next !== undefined) { event.preventDefault(); show(next, true); }
      });
    });
    chat.addEventListener('click', function () {
      var opening = chatDetail.hidden;
      chatDetail.hidden = !opening;
      chat.setAttribute('aria-expanded', String(opening));
      if (opening) section.querySelector('.hhi-chat-close').focus();
    });
    section.querySelector('.hhi-chat-close').addEventListener('click', function () { closeChat(); chat.focus(); });
    section.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !chatDetail.hidden) { closeChat(); chat.focus(); }
    });
    show(0, false);
    return section;
  }

  var tries = 0;
  function place() {
    var anchor = document.querySelector('section[data-track-view="faq"]');
    if (!anchor || !anchor.parentNode) return false;
    if (!section) build();
    if (anchor.previousElementSibling !== section) anchor.insertAdjacentElement('beforebegin', section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries < 240) setTimeout(start, 100); return; }
    // The marketing page hydrates from its original static snapshot; restore our panel if it replaces the DOM.
    new MutationObserver(function () {
      if (!section.isConnected || section.nextElementSibling !== document.querySelector('section[data-track-view="faq"]')) place();
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
