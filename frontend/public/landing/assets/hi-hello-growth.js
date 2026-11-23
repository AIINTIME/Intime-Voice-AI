/* Campaigns, simulation and analytics overview. Silent, local animation only. */
(function () {
  'use strict';
  var section, tries = 0, playing = false, timers = [];
  var paths = {
    chart:'<path d="M2 22h20M4 18v-5m5 5V8m5 10V3m5 15V6"/>',
    home:'<path d="m2 11 10-9 10 9M5 9v13h5v-8h4v8h5V9"/>',
    layers:'<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    user:'<circle cx="12" cy="6" r="4"/><path d="M3 22v-3a9 9 0 0 1 18 0v3H3Z"/>',
    people:'<circle cx="9" cy="7" r="4"/><path d="M2 22v-3a7 7 0 0 1 14 0v3M16 3a4 4 0 0 1 0 8m3 4a6 6 0 0 1 3 5v2"/>',
    settings:'<path d="m9 2-1 3-3 1-3 5 2 3v4l5 3 3-1 3 1 5-3v-4l2-3-3-5-3-1-1-3H9Z"/><circle cx="12" cy="12" r="4"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    bell:'<path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4ZM10 21h4M12 1v2"/>',
    megaphone:'<path d="m3 9 13-6v18L3 15V9Zm0 0H1v6h2m3 2 1 5h4l-2-4M20 7l2-2m-2 7h3m-3 5 2 2"/>',
    flask:'<path d="M8 2h8M10 2v8L3 21h18L14 10V2M7 15h10"/>',
    phone:'<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M7 2v5m10-5v5M3 10h18M7 14h2m6 0h2m-10 4h2m6 0h2"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    circlecheck:'<circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>',
    star:'<path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1 3-6Z"/>',
    game:'<path d="M7 5h10c4 0 7 15 4 17-2 1-5-5-9-5s-7 6-9 5C0 20 3 5 7 5Zm1 3v6m-3-3h6m5-2h.01m3 3h.01M9 5V2h6"/>',
    graduation:'<path d="m1 8 11-6 11 6-11 6L1 8Zm4 3v8c4 4 10 4 14 0v-8m4-3v12"/>',
    sparkle:'<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10ZM3 2v4M1 4h4"/>',
    up:'<path d="M12 22V2m-7 7 7-7 7 7"/>',
    bolt:'<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 9-9m-5 0h5v5"/>',
    arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>',
    play:'<circle cx="12" cy="12" r="11" fill="currentColor" stroke="none"/><path d="m10 7 7 5-7 5V7Z" fill="#0789f2" stroke="none"/>',
    pause:'<circle cx="12" cy="12" r="11" fill="currentColor" stroke="none"/><path d="M9 7v10m6-10v10" stroke="#0789f2" stroke-width="3"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>'; }
  function wave(name) {
    return '<span class="hhq-wave is-' + name + '" aria-hidden="true">' + [9,18,12,25,16,34,42,31,23,15,25,16,9].map(function (h,i) {
      return '<i style="--hhq-bar:' + h + 'px;--hhq-delay:-' + (i*.11).toFixed(2) + 's"></i>';
    }).join('') + '</span>';
  }
  function appbar() {
    return '<header class="hhq-appbar"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt="Hi &amp; Hello"><span class="hhq-app-name">AI Platform ' + icon('chevron') + '</span><span class="hhq-app-actions" aria-hidden="true">' + icon('search') + icon('bell') + '<span>' + icon('user') + '</span></span></header>';
  }
  function rail(active) {
    return '<div class="hhq-rail" aria-hidden="true">' + ['home','graduation','user','chart','settings'].map(function (n,i) { return '<span' + (i===active?' class="is-current"':'') + '>' + icon(n) + '</span>'; }).join('') + '</div>';
  }
  function heading(iconName,title,description) {
    return '<div class="hhq-card-heading"><span class="hhq-heading-icon">' + icon(iconName) + '</span><div><h3>' + title + '</h3><p>' + description + '</p></div></div>';
  }
  function metric(item) { return '<li class="is-' + item[3] + '">' + icon(item[0]) + '<div><strong>' + item[1] + '</strong><span>' + item[2] + '</span></div></li>'; }
  function link(label,href) { return '<a class="hhq-explore" href="' + href + '">' + label + ' ' + icon('arrow') + '</a>'; }
  function chart() {
    return '<svg class="hhq-chart" viewBox="0 0 330 100" fill="none" role="img" aria-label="Conversation performance trend improving over time"><defs><linearGradient id="hhq-trend" x1="0" y1="0" x2="330" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#006bff"/><stop offset=".45" stop-color="#00c4df"/><stop offset="1" stop-color="#17d600"/></linearGradient><linearGradient id="hhq-area" x1="0" y1="10" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop stop-color="#69ec75" stop-opacity=".65"/><stop offset="1" stop-color="#b5eaff" stop-opacity="0"/></linearGradient></defs><path class="hhq-chart-area" d="M8 76 34 67 68 57 118 70 162 50 200 42 249 55 286 39 321 26V100H8V76Z" fill="url(#hhq-area)"/><path class="hhq-trend-line" pathLength="1" d="M8 76 34 67 68 57 118 70 162 50 200 42 249 55 286 39 321 26" stroke="url(#hhq-trend)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' + [[8,76],[34,67],[68,57],[118,70],[162,50],[200,42],[249,55],[286,39],[321,26]].map(function (p,i) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.3" fill="#fff" stroke="' + (i<3?'#087dff':i<6?'#00c4ce':'#1ac908') + '" stroke-width="2"/>'; }).join('') + '</svg>';
  }
  function build() {
    section = document.createElement('section'); section.id = 'campaigns-simulation-analytics'; section.className = 'hhq';
    section.setAttribute('aria-labelledby','hhq-title'); section.setAttribute('data-track-view','campaigns_simulation_analytics');
    section.innerHTML = '<div class="hhq-wrap"><div class="hhq-layout"><div class="hhq-intro"><p class="hhq-eyebrow">' + icon('chart') + '<span>Campaigns, Simulation &amp; Analytics</span></p>' +
      '<h2 id="hhq-title">Launch smarter.<br> Test confidently.<br> <em>Improve continuously.</em></h2><p class="hhq-lead">Run outreach campaigns, simulate real conversations, and turn every interaction into actionable insight — all with your AI employees.</p>' +
      '<button type="button" class="hhq-cta" data-hhq-play aria-pressed="false">' + icon('play') + '<span>See It in Action</span></button></div>' +
      '<div class="hhq-cards"><article class="hhq-card hhq-campaigns" aria-labelledby="hhq-campaign-title" data-hhq-card="0">' + appbar() + rail(0) + '<div class="hhq-card-main">' +
      heading('megaphone','<span id="hhq-campaign-title">AI Campaigns</span>','Plan, launch and manage<br>outbound or follow-up calls at scale.') +
      '<div class="hhq-campaign-setup"><h4>New Campaigns</h4><div><ul>' + ['Select Audience','Set Script &amp; Persona','Schedule &amp; Launch','Track &amp; Optimize'].map(function (t,i) { return '<li style="--hhq-step-delay:' + i*.25 + 's"><span>' + icon('check') + '</span>' + t + '</li>'; }).join('') + '</ul><div class="hhq-campaign-wave">' + wave('campaign') + '<span class="hhq-running"><i></i>Running</span></div></div></div>' +
      '<ul class="hhq-metrics" aria-label="Campaign performance">' + [['phone','8,420','Calls','blue'],['people','72%','Connected','purple'],['calendar','1,246','Actions','blue']].map(metric).join('') + '</ul>' + link('Explore Campaigns','/calls/campaigns') + '</div></article>' +
      '<article class="hhq-card hhq-simulation" aria-labelledby="hhq-simulation-title" data-hhq-card="1">' + appbar() + rail(2) + '<div class="hhq-card-main"><span class="hhq-featured">' + icon('star') + 'Featured</span>' +
      heading('flask','<span id="hhq-simulation-title">AI Simulation</span>','Test, train and refine your AI employees<br>with real-world scenarios before going live.') +
      '<div class="hhq-persona"><div class="hhq-persona-orb">' + wave('persona') + '</div><div><span class="hhq-persona-badge">Example: Buyer Persona</span><h4>Prospective Home Buyer</h4><p>2 BHK · Budget: ~ $0.3–1.8M<br>Location: Near Metro · Home Loan: Yes<br>Timeline: 12–15 Months</p></div></div>' +
      '<ul class="hhq-sim-features">' + [['game','Role-play<br>Scenarios'],['graduation','Train &amp; Upskill<br>Teams'],['chart','Evaluate &amp;<br>Improve']].map(function (f) { return '<li>' + icon(f[0]) + '<span>' + f[1] + '</span></li>'; }).join('') + '</ul>' + link('Explore Simulation','/simulation') + '</div></article>' +
      '<article class="hhq-card hhq-analytics" aria-labelledby="hhq-analytics-title" data-hhq-card="2">' + appbar() + rail(0) + '<div class="hhq-card-main">' +
      heading('chart','<span id="hhq-analytics-title">Conversation Analytics</span>','Turn every conversation into<br>business insight and better outcomes.') +
      '<div class="hhq-analytics-overview"><ul class="hhq-metrics" aria-label="Conversation performance">' + [['user','6,062','Conversations','blue'],['circlecheck','95%','Task Completion','green'],['star','4,8/5','Quality Score','purple']].map(metric).join('') + '</ul>' + chart() + '</div>' +
      '<div class="hhq-insights"><h4>' + icon('sparkle') + 'Top Insights</h4><ul>' + [['up','High demand for Product A','green'],['people','Common query: Delivery timeline','purple'],['bolt','Opportunity: Offer add-on during order','purple']].map(function (i) { return '<li><span class="is-' + i[2] + '">' + icon(i[0]) + '</span>' + i[1] + '</li>'; }).join('') + '</ul></div>' + link('Explore Analytics','/calls/campaigns/results') + '</div></article></div></div>' +
      '<ul class="hhq-benefits" aria-label="Business benefits">' + [
        ['target','Higher Business Outcomes','Convert more, resolve faster<br>and drive repeat engagement','blue'],
        ['shield','Lower Risk, Higher Reliability','Test, validate and improve agents<br>before customer deployment','green'],
        ['chart','Data-driven Improvement','Turn conversations into<br>measurable actions','green'],
        ['bolt','Continuous Learning','Your AI employees get better<br>with every interaction','blue'],
        ['people','Better Team Performance','Campaigns, coaching and<br>insights from one workspace','green']
      ].map(function (b) { return '<li><span class="hhq-benefit-icon is-' + b[3] + '">' + icon(b[0]) + '</span><div><h3>' + b[1] + '</h3><p>' + b[2] + '</p></div></li>'; }).join('') + '</ul><span class="hhq-sr-only" role="status" aria-live="polite" data-hhq-status></span></div>';
    section.querySelector('[data-hhq-play]').addEventListener('click',function () { if (playing) stop(); else play(); });
  }
  function phase(value) {
    section.querySelectorAll('[data-hhq-card]').forEach(function (card) { card.classList.toggle('is-preview-active',card.getAttribute('data-hhq-card')===String(value)); });
    section.querySelector('[data-hhq-status]').textContent = ['Plan your audience, launch campaigns and track performance.','Test AI employees with buyer personas and real-world scenarios.','Review conversation quality, task completion and actionable insights.'][value];
  }
  function stop() {
    playing = false; timers.forEach(clearTimeout); timers = [];
    section.classList.remove('is-playing');
    section.querySelectorAll('[data-hhq-card]').forEach(function (card) { card.classList.remove('is-preview-active'); });
    var button = section.querySelector('[data-hhq-play]'); button.setAttribute('aria-pressed','false'); button.innerHTML = icon('play') + '<span>See It in Action</span>';
  }
  function play() {
    playing = true; section.classList.add('is-playing');
    var button = section.querySelector('[data-hhq-play]'); button.setAttribute('aria-pressed','true'); button.innerHTML = icon('pause') + '<span>Pause Preview</span>';
    phase(0); timers = [setTimeout(function () { phase(1); },1800),setTimeout(function () { phase(2); },3600),setTimeout(function () { stop(); section.querySelector('[data-hhq-status]').textContent = 'Preview complete. Explore campaigns, simulation or analytics to continue.'; },5600)];
  }
  function place() {
    var anchor = document.getElementById('ai-agent-studio-preview');
    if (!anchor || !anchor.parentNode) return false;
    if (!section) build();
    if (anchor.nextElementSibling!==section) anchor.insertAdjacentElement('afterend',section);
    return true;
  }
  function start() {
    if (!place()) { if (++tries<240) setTimeout(start,100); return; }
    new MutationObserver(function () { var anchor=document.getElementById('ai-agent-studio-preview'); if (!section.isConnected||!anchor||anchor.nextElementSibling!==section) place(); }).observe(document.body,{childList:true,subtree:true});
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { section.classList.toggle('is-visible',entries[0].isIntersecting); },{threshold:0}).observe(section);
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
