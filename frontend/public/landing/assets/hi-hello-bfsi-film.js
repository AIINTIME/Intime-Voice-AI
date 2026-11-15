/* Silent, automatically looping service cards over photography. */
(function () {
  'use strict';
  function serviceFilm(host, icon, kind) {
    var healthcare = kind === 'healthcare';
    var government = kind === 'government';
    var realestate = kind === 'realestate';
    var withBenefits = government || realestate;
    var label = healthcare ? 'Healthcare' : government ? 'Government' : realestate ? 'Real Estate' : 'BFSI';
    var scenarios = realestate ? [
      { key: 'property', board: 'Property enquiries', icon: 'realestate', description: 'Project details, amenities, pricing & offers',
        request: 'Find a home that fits', context: 'Property preferences and project information',
        activity: ['Understanding property preferences…', 'Finding matching projects and amenities…', 'Project details, pricing and offers shared'],
        update: 'Property recommendations shared', result: 'The right property, easier to find', detail: 'Personalized project information helps buyers explore their options.' },
      { key: 'sitevisit', board: 'Site visit scheduling', icon: 'calendar', description: 'Book, reschedule or get visit directions',
        request: 'Visit a preferred property', context: 'Preferred visit time · Tomorrow morning',
        activity: ['Site visit request received', 'Checking available visit times…', 'Site visit confirmed · Directions shared'],
        update: 'Visit details sent to the buyer', result: 'A visit, ready to go', detail: 'Book or reschedule a site visit and share directions in one interaction.' },
      { key: 'booking', board: 'Booking & payments', icon: 'stock', description: 'Guide through booking process & payment options',
        request: 'Help with a property booking', context: 'Booking requirements and payment information',
        activity: ['Booking enquiry received', 'Explaining the process and payment options…', 'Booking guidance and payment options shared'],
        update: 'Booking information delivered', result: 'Clear guidance for every booking', detail: 'Help buyers understand the booking process and available payment options.' },
      { key: 'financehelp', board: 'Loan & finance assistance', icon: 'finance', description: 'EMI details, eligibility & partner banks',
        request: 'Explore home finance options', context: 'Loan information and partner-bank assistance',
        activity: ['Finance enquiry received', 'Preparing EMI and eligibility information…', 'Finance information and partner-bank details shared'],
        update: 'Finance guidance shared', result: 'Finance options made clearer', detail: 'Guide buyers through EMI information, eligibility requirements and partner banks.' },
      { key: 'aftersales', board: 'Post-sales support', icon: 'people', description: 'Possession updates, documentation & service requests',
        request: 'Support after a property booking', context: 'Possession information and document assistance',
        activity: ['Post-sales request received', 'Checking possession and documentation updates…', 'Latest update shared · Service request recorded'],
        update: 'Post-sales follow-up arranged', result: 'Support beyond the booking', detail: 'Keep buyers informed about possession, documents and service requests.' },
      { key: 'alerts', board: 'Updates & alerts', icon: 'chat', description: 'Construction progress, offers & new launches',
        request: 'Stay updated on a project', context: 'Construction progress and property announcements',
        activity: ['Understanding update preferences…', 'Preparing the latest project information…', 'Construction updates, offers and new launches shared'],
        update: 'Project update delivered', result: 'Buyers stay connected', detail: 'Keep interested buyers informed with relevant project updates and alerts.' }
    ] : government ? [
      { key: 'citizen', board: '24×7 citizen enquiry support', icon: 'headset', description: 'Answer common questions anytime',
        request: 'Citizen information helpline', context: 'An enquiry received after office hours',
        activity: ['Enquiry received · 11:42 PM', 'Finding public service information…', 'Information shared · Available 24×7'],
        update: 'Citizen enquiry answered', result: 'Support, around the clock', detail: 'Common questions answered whenever citizens need help.' },
      { key: 'schemes', board: 'Government schemes & benefits', icon: 'government', description: 'Provide scheme details, eligibility & application help',
        request: 'Scheme information enquiry', context: 'Find details and understand how to apply',
        activity: ['Understanding the enquiry…', 'Preparing scheme and eligibility guidance…', 'Scheme details and application guidance shared'],
        update: 'Application help shared', result: 'The next action is clear', detail: 'Citizens can understand the scheme and its application requirements.' },
      { key: 'applications', board: 'Service requests & applications', icon: 'calendar', description: 'Guide and track applications (e.g., permits, certificates)',
        request: 'Certificate application', context: 'Help with a public service request',
        activity: ['Service request received', 'Explaining the application process…', 'Application guidance shared · Tracking ready'],
        update: 'Service request recorded', result: 'Guidance from start to finish', detail: 'Help citizens apply and keep track of their service requests.' },
      { key: 'documents', board: 'Document & status updates', icon: 'stock', description: 'Check application status, downloads & renewals',
        request: 'Application status enquiry', context: 'Document and renewal information',
        activity: ['Application enquiry received', 'Checking the latest status…', 'Status and document information shared'],
        update: 'Status update delivered', result: 'Citizens stay informed', detail: 'Application progress, document downloads and renewal guidance.' },
      { key: 'departments', board: 'Department & office information', icon: 'government', description: 'Find the right department, services & locations',
        request: 'Find the right office', context: 'Department and service information',
        activity: ['Understanding the service needed…', 'Finding the relevant department…', 'Department, services and location shared'],
        update: 'Office information shared', result: 'Connected to the right service', detail: 'Clear information helps citizens find the department they need.' },
      { key: 'accessible', board: 'Inclusive & accessible services', icon: 'people', description: 'Multilingual, voice-first support for all citizens',
        request: 'Support in a preferred language', context: 'Accessible public service information',
        activity: ['Understanding the preferred language…', 'Preparing a clear, accessible response…', 'Service guidance shared in the preferred language'],
        update: 'Multilingual support provided', result: 'Public services, within reach', detail: 'Help more citizens access information in a language they understand.' }
    ] : healthcare ? [
      { key: 'careconnect', board: 'CareConnect', icon: 'headset', description: 'Patient Assistance & Queries',
        useCases: ['Patient query & information helpline', 'Multilingual patient support (e.g., English, Bengali, Hindi, Arabic and more)'],
        result: 'Patient supported', detail: 'Information shared in the patient’s preferred language.' },
      { key: 'nursemate', board: 'NurseMate', icon: 'healthcare', description: 'Nursing Workflow Support',
        useCases: ['Nursing task reminders & handovers'],
        result: 'Handover shared', detail: 'The care team is updated for the next shift.' },
      { key: 'appointment', board: 'Appointment AI', icon: 'calendar', description: 'Booking, Reminders & Follow-ups',
        useCases: ['Appointment booking & rescheduling', 'Follow-up calls & care coordination'],
        result: 'Appointment confirmed', detail: 'Follow-up calls & care coordination' },
      { key: 'wellness', board: 'Wellness AI', icon: 'people', description: 'Post-care & Home Monitoring',
        useCases: ['Discharge guidance & patient education'],
        result: 'Follow-up arranged', detail: 'Home check-in scheduled and the care team updated.' }
    ] : [
      { key: 'support', title: '24×7 customer support', board: 'Always here to help', icon: 'headset',
        states: ['Customer connected at 11:42 PM', 'Finding the right service information', 'Enquiry answered · Anytime support'],
        result: 'Customer supported', detail: 'Routine questions, answered around the clock.' },
      { key: 'guidance', title: 'Guide every customer', board: 'Guidance made simple', icon: 'people',
        states: ['Application enquiry received', 'Preparing clear application guidance', 'Guidance shared · Next action clear'],
        result: 'Next step made clear', detail: 'Clear explanations, with help when customers need it.' },
      { key: 'followup', title: 'Service & follow-ups', board: 'Keep the conversation going', icon: 'calendar',
        states: ['Service request received', 'Scheduling the callback and update', 'Callback scheduled · Update sent'],
        result: 'Follow-up arranged', detail: 'Service requests stay connected to the next action.' }
    ];
    if (healthcare) scenarios.forEach(function (scenario) {
      scenario.title = 'AI Employees for Healthcare';
      scenario.states = [scenario.description, scenario.description, scenario.description];
    });
    if (withBenefits) scenarios.forEach(function (scenario) {
      scenario.title = 'AI Voice Use Cases for ' + label;
      scenario.states = [scenario.description, scenario.description, scenario.description];
    });
    var frameLengths = withBenefits ? [1100, 1700, 1000] : healthcare ? [1800, 1800, 1275] : [2300, 2300, 1900];
    var sceneLength = frameLengths.reduce(function (sum, duration) { return sum + duration; }, 0);
    var total = scenarios.length * sceneLength;

    var root = document.createElement('div');
    root.className = 'hhi-film hhi-bfsi' + (healthcare ? ' hhi-healthcare' : withBenefits ? ' hhi-' + kind : '');
    root.hidden = true;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', label + ' support, guidance and follow-up animation');
    root.innerHTML = '<div class="hhi-bfsi-stage"><aside class="hhi-bfsi-board" aria-label="' + (healthcare ? 'Patient service' : 'Customer service') + ' animation"></aside></div>';
    if (withBenefits) {
      var benefits = realestate ? ['Faster query resolution, 24×7', 'Higher site visit & booking conversions', 'Personalized property recommendations', 'Seamless booking & payment experience', 'Ongoing post-sales & possession support', 'Multilingual, always-available assistance'] : ['Faster, 24×7 citizen service', 'Higher access to government schemes', 'End-to-end service guidance', 'Reduced queues & call loads', 'Consistent, accurate information', 'Inclusive & multilingual support'];
      root.querySelector('.hhi-bfsi-board').setAttribute('aria-label', label + ' service animation');
      root.innerHTML += '<aside class="hhi-service-benefits hhi-' + kind + '-benefits" aria-label="' + label + ' key benefits"><h4>' + icon('check') + 'Key Benefits</h4><ul>' + benefits.map(function (benefit) { return '<li>' + icon('check') + '<span>' + benefit + '</span></li>'; }).join('') + '</ul></aside>';
    }
    host.appendChild(root);
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var active = false;
    var inView = !('IntersectionObserver' in window);
    var paused = motion.matches;
    var position = motion.matches ? total - 100 : 0;
    var timer = null;
    var lastTick = 0;
    var currentScenario = -1;
    var currentFrame = -1;
    var lastVisual = '';




    function healthcareVisual(scenario) {
      var ticket = function (title, detail) { return '<div class="hhi-bfsi-ticket"><span>' + scenario.useCases[0] + '</span><strong>' + title + '</strong><small>' + detail + '</small></div>'; };
      var body;
      if (scenario.key === 'careconnect') {
        body = ticket('Patient enquiry', 'Hospital visit information') +
          '<div class="hhi-bfsi-message">' + icon('chat') + '<span>Information helpline<small class="hhi-care-enquiry-status"></small></span><span class="hhi-bfsi-message-check">' + icon('check') + '</span></div>' +
          '<div class="hhi-care-languages"><span>' + scenario.useCases[1] + '</span><div>' + ['English', 'Bengali', 'Hindi', 'Arabic'].map(function (language) { return '<span>' + language + '</span>'; }).join('') + '</div></div>';
      } else if (scenario.key === 'nursemate') {
        body = ticket('Nursing shift handover', 'Morning shift · Ward coordination') +
          '<div class="hhi-bfsi-callback hhi-care-task"><span>' + icon('clock') + '</span><div><strong>Task reminder</strong><small class="hhi-care-reminder-status"></small></div></div>' +
          '<div class="hhi-bfsi-message hhi-care-handover">' + icon('people') + '<span>Shift handover<small class="hhi-care-handover-status"></small></span><span class="hhi-bfsi-message-check">' + icon('check') + '</span></div>';
      } else if (scenario.key === 'appointment') {
        body = ticket('Routine consultation', 'Preferred time · Tomorrow morning') +
          '<div class="hhi-healthcare-slots"><span>Available appointments</span><div><span data-selected="false">10:00 AM</span><span>11:30 AM</span><span>2:00 PM</span></div></div><div class="hhi-bfsi-callback"><span>' + icon('calendar') + '</span><div><strong>Tomorrow · 10:00 AM</strong><small class="hhi-bfsi-callback-status"></small></div></div>';
      } else {
        body = ticket('Post-care support', 'Information from the care team') +
          '<div class="hhi-bfsi-callback"><span>' + icon('calendar') + '</span><div><strong>Home check-in</strong><small class="hhi-care-checkin-status"></small></div></div>' +
          '<div class="hhi-bfsi-message">' + icon('chat') + '<span>Care-team update<small class="hhi-care-update-status"></small></span><span class="hhi-bfsi-message-check">' + icon('check') + '</span></div>';
      }
      return '<div class="hhi-care-visual">' + body + '</div>';
    }
    function animateHealthcare(scenario, frame, progress, completed) {
      if (scenario.key === 'careconnect') {
        root.querySelector('.hhi-care-enquiry-status').textContent = frame === 0 ? 'Enquiry received' : completed ? 'Response shared' : 'Finding the right information…';
        root.querySelector('.hhi-bfsi-message').setAttribute('data-sent', String(completed));
        root.querySelectorAll('.hhi-care-languages>div>span').forEach(function (language, i) { language.setAttribute('data-active', String(i === progress)); });
      } else if (scenario.key === 'nursemate') {
        root.querySelector('.hhi-care-task').setAttribute('data-scheduled', String(progress >= 1));
        root.querySelector('.hhi-care-reminder-status').textContent = progress >= 1 ? 'Reminder sent to the nursing team' : 'Preparing task reminder…';
        root.querySelector('.hhi-care-handover-status').textContent = completed ? 'Handover summary shared' : progress >= 2 ? 'Updating the next shift…' : 'Preparing handover summary…';
        root.querySelector('.hhi-care-handover').setAttribute('data-sent', String(completed));
      } else if (scenario.key === 'appointment') {
        root.querySelector('.hhi-healthcare-slots [data-selected]').setAttribute('data-selected', String(progress >= 2));
        root.querySelector('.hhi-bfsi-callback').setAttribute('data-scheduled', String(progress >= 2));
        root.querySelector('.hhi-bfsi-callback-status').textContent = completed ? 'Appointment booked · Reminder ready' : progress >= 2 ? 'Confirming the selected time…' : 'Checking available appointments…';
      } else {
        root.querySelector('.hhi-bfsi-callback').setAttribute('data-scheduled', String(progress >= 2));
        root.querySelector('.hhi-care-checkin-status').textContent = progress >= 2 ? 'Check-in scheduled for tomorrow' : 'Arranging a home check-in…';
        root.querySelector('.hhi-care-update-status').textContent = completed ? 'Care team notified · Reminder sent' : 'Preparing the follow-up update…';
        root.querySelector('.hhi-bfsi-message').setAttribute('data-sent', String(completed));
      }
    }
    function serviceVisual(scenario) {
      return '<div class="hhi-care-visual"><div class="hhi-bfsi-ticket"><span>' + (realestate ? 'Property assistance' : 'Citizen service') + '</span><strong>' + scenario.request + '</strong><small>' + scenario.context + '</small></div>' +
        '<div class="hhi-bfsi-callback"><span>' + icon(scenario.icon) + '</span><div><strong>Service assistance</strong><small class="hhi-service-activity"></small></div></div>' +
        '<div class="hhi-bfsi-message">' + icon('chat') + '<span>' + scenario.update + '<small class="hhi-service-update"></small></span><span class="hhi-bfsi-message-check">' + icon('check') + '</span></div></div>';
    }
    function drawBoard(scenario) {
      var body;
      if (withBenefits) {
        body = serviceVisual(scenario);
      } else if (healthcare) {
        body = healthcareVisual(scenario);
      } else if (scenario.key === 'support') {
        body = '<div class="hhi-bfsi-availability"><span class="hhi-bfsi-clock">' + icon('clock') + '11:42 PM</span><strong>24<span>×</span>7</strong><span>Support that stays available.</span><div class="hhi-bfsi-nightline" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div><div class="hhi-bfsi-service"><span>' + icon('chat') + '<span>Statement enquiry<small>Guidance &amp; routine support</small></span></span><b class="hhi-bfsi-service-status"></b></div>';
      } else if (scenario.key === 'guidance') {
        var guidance = ['Understand the request', 'Explain document requirements', 'Clarify the next action'];
        body = '<div class="hhi-bfsi-document">' + icon('finance') + '<span>Application support<small>Clear guidance at every turn</small></span></div><ul class="hhi-bfsi-guidance">' + guidance.map(function (item) { return '<li><span>' + icon('check') + '</span>' + item + '</li>'; }).join('') + '</ul>';
      } else {
        body = '<div class="hhi-bfsi-ticket"><span>Service request</span><strong>Callback enquiry</strong><small>Customer prefers tomorrow morning</small></div><div class="hhi-bfsi-callback"><span>' + icon('calendar') + '</span><div><strong>Tomorrow · 10:00 AM</strong><small class="hhi-bfsi-callback-status"></small></div></div><div class="hhi-bfsi-message">' + icon('chat') + '<span>Request update<small class="hhi-bfsi-message-status"></small></span><span class="hhi-bfsi-message-check">' + icon('check') + '</span></div>';
      }
      var result = '<div class="hhi-bfsi-result"><span>' + icon('check') + '</span><div><strong>' + scenario.result + '</strong><p>' + scenario.detail + '</p></div></div>';
      root.querySelector('.hhi-bfsi-board').innerHTML = '<div class="hhi-bfsi-board-content"><div class="hhi-bfsi-board-heading">' + icon(scenario.icon) + '<div><span class="hhi-bfsi-board-kicker">' + scenario.title + '</span><h4>' + scenario.board + '</h4><p class="hhi-bfsi-status"></p></div></div>' + body + result + '</div>';
    }
    function paint() {
      var scenarioIndex = Math.min(scenarios.length - 1, Math.floor(position / sceneLength));
      var local = position - scenarioIndex * sceneLength;
      var frame = local < frameLengths[0] ? 0 : local < frameLengths[0] + frameLengths[1] ? 1 : 2;
      var scenario = scenarios[scenarioIndex];
      if (scenarioIndex !== currentScenario) {
        currentScenario = scenarioIndex;
        currentFrame = -1;
        lastVisual = '';
        root.setAttribute('data-scenario', scenario.key);
        drawBoard(scenario);
      }
      if (frame !== currentFrame) {
        currentFrame = frame;
        root.setAttribute('data-frame', String(frame));
        root.querySelector('.hhi-bfsi-status').textContent = scenario.states[frame];
      }
      var completed = frame === 2;
      var progress = frame === 0 ? 0 : frame === 2 ? 3 : Math.min(3, Math.floor((local - frameLengths[0]) / frameLengths[1] * 3) + 1);
      var visual = frame + '/' + progress;
      if (visual !== lastVisual) {
        lastVisual = visual;
        root.querySelector('.hhi-bfsi-result').setAttribute('data-visible', String(completed));
        root.querySelector('.hhi-bfsi-result').setAttribute('aria-hidden', String(!completed));
        if (healthcare) animateHealthcare(scenario, frame, progress, completed);
        if (withBenefits) {
          root.querySelector('.hhi-service-activity').textContent = scenario.activity[frame];
          root.querySelector('.hhi-bfsi-callback').setAttribute('data-scheduled', String(completed));
          root.querySelector('.hhi-service-update').textContent = completed ? (realestate ? 'Update shared with the buyer' : 'Update shared with the citizen') : frame === 0 ? 'Waiting for service information' : 'Preparing the response…';
          root.querySelector('.hhi-bfsi-message').setAttribute('data-sent', String(completed));
        }
        if (scenario.key === 'support') root.querySelector('.hhi-bfsi-service-status').textContent = completed ? 'Answered' : frame === 0 ? 'Connected' : 'Helping…';
        if (!healthcare && scenario.key === 'guidance') root.querySelectorAll('.hhi-bfsi-guidance li').forEach(function (row, i) { row.setAttribute('data-done', String(i < progress)); });
        if (scenario.key === 'followup') {
          root.querySelector('.hhi-bfsi-callback').setAttribute('data-scheduled', String(progress >= 2));
          root.querySelector('.hhi-bfsi-callback-status').textContent = progress >= 2 ? 'Callback scheduled' : 'Arranging a callback…';
          root.querySelector('.hhi-bfsi-message-status').textContent = completed ? (healthcare ? 'Reminder sent to patient' : 'Update sent to customer') : (healthcare ? 'Preparing your reminder' : 'Preparing an update');
          root.querySelector('.hhi-bfsi-message').setAttribute('data-sent', String(completed));
        }
      }

    }
    function playing() { return active && inView && !document.hidden && !paused; }
    function sync() {
      clearTimeout(timer);
      timer = null;
      var running = playing();
      root.setAttribute('data-playing', String(running));
      if (running) { lastTick = performance.now(); timer = setTimeout(tick, 100); }
    }
    function tick() {
      timer = null;
      if (!playing()) { sync(); return; }
      var now = performance.now();
      position = (position + Math.max(0, now - lastTick)) % total;
      lastTick = now;
      paint();
      timer = setTimeout(tick, 100);
    }
    document.addEventListener('visibilitychange', sync);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { inView = entries[0].isIntersecting; sync(); }, { threshold: 0.12 }).observe(host);
    if (motion.addEventListener) motion.addEventListener('change', function () { if (motion.matches) { paused = true; position = total - 100; paint(); sync(); } });
    paint();
    sync();
    return { setActive: function (value) {
      var wasActive = active;
      active = value;
      root.hidden = !value;
      if (value && !wasActive) { position = motion.matches ? total - 100 : 0; paused = motion.matches; paint(); }
      sync();
    } };
  }
  window.HiHelloBfsiFilm = function (host, icon) { return serviceFilm(host, icon, 'finance'); };
  window.HiHelloHealthcareFilm = function (host, icon) { return serviceFilm(host, icon, 'healthcare'); };
  window.HiHelloGovernmentFilm = function (host, icon) { return serviceFilm(host, icon, 'government'); };
  window.HiHelloRealEstateFilm = function (host, icon) { return serviceFilm(host, icon, 'realestate'); };
})();
