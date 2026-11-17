/* Implementation and support, between Campaigns and the Security overview. */
(function () {
  'use strict';
  var section, tries=0;
  var paths={
    layers:'<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    code:'<path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 2l-4 20"/>',
    chart:'<path d="M3 22h19M5 18v-5m5 5v-8m5 8V7m5 11V2M5 10l6-6 5 2 6-5m-6 0h6v6"/>',
    cloud:'<path d="M7 20a6 6 0 1 1-1-12 7 7 0 0 1 13 1 5.5 5.5 0 0 1-1 11H7Z"/>',
    server:'<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M10 6h.01M6 18h.01M10 18h.01M16 6h3m-3 12h3"/>',
    share:'<circle cx="5" cy="12" r="3"/><circle cx="19" cy="4" r="3"/><circle cx="19" cy="20" r="3"/><path d="m8 10 8-5M8 14l8 5"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    pencil:'<path d="m16 2 6 6L8 22H2v-6L16 2ZM13 5l6 6M2 16l6 6"/>',
    rocket:'<path d="M14 4c3-2 6-2 8-2 0 3 0 6-2 8l-8 8-6-6 8-8Zm-8 8H2l3-5h6m1 11v4l5-3v-6M4 16l4 4m-5-1-1 3 3-1"/><circle cx="16" cy="8" r="2"/>',
    headset:'<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h4v-7H4Zm16 0h2v7h-4v-7h2Zm0 7c0 3-3 3-6 3"/>',
    shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M7 2v5m10-5v5M3 10h18M7 14h2m6 0h2m-10 4h2m6 0h2"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>'
  };
  function icon(name){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';}
  function build(){
    section=document.createElement('section');section.id='implementation-support';section.className='hhj';
    section.setAttribute('aria-labelledby','hhj-title');section.setAttribute('data-track-view','implementation_support');
    section.innerHTML='<div class="hhj-wrap"><div class="hhj-heading-row"><div class="hhj-intro"><p class="hhj-eyebrow">'+icon('headset')+'<span>Implementation &amp; Support</span></p>'+
      '<h2 id="hhj-title">From Implementation to Impact.<br>Supported at <em>Every Stage.</em></h2><p class="hhj-lead">We design around your business, data and processes — then<br class="hhj-desktop-break"> build, deploy, support and continuously improve your AI operations.</p>'+
      '<p class="hhj-experience">'+icon('layers')+'<span>14+ Years in Enterprise Software</span></p></div>'+
      '<div class="hhj-expertise"><h3>Enterprise Expertise, <em>Applied to AI.</em></h3><ul aria-label="Enterprise expertise">'+[
        ['layers','Business-first<br>design'],['code','Front, middle<br>&amp; back end'],['chart','Built to<br>scale']
      ].map(function(e){return '<li><span>'+icon(e[0])+'</span><strong>'+e[1]+'</strong></li>';}).join('')+'</ul></div></div>'+
      '<div class="hhj-cards"><article class="hhj-card hhj-engineering" aria-labelledby="hhj-engineering-title"><div class="hhj-illustration"><img src="/assets/implementation/engineering-glass.webp?v=1" width="1254" height="1254" alt="Layered blue and green glass code panels on a luminous platform" loading="lazy" decoding="async"></div>'+
      '<div class="hhj-card-content"><h3 id="hhj-engineering-title">Forward Deployed Engineering</h3><p>Engineers alongside your team, from design<br class="hhj-desktop-break"> and integration to go-live.</p><ul class="hhj-deliverables" aria-label="Engineering support">'+['Discover &amp; design','Integrate &amp; deploy','Optimise &amp; support'].map(function(t){return '<li><span>'+icon('check')+'</span>'+t+'</li>';}).join('')+'</ul></div></article>'+
      '<article class="hhj-card hhj-deployment" aria-labelledby="hhj-deployment-title"><div class="hhj-illustration"><img src="/assets/implementation/deployment-cloud.webp?v=1" width="1254" height="1254" alt="Blue glass cloud with green highlights floating above glass deployment layers" loading="lazy" decoding="async"></div>'+
      '<div class="hhj-card-content"><h3 id="hhj-deployment-title">Deployment Flexibility</h3><ul class="hhj-environments" aria-label="Deployment options">'+[
        ['cloud','Cloud'],['layers','Private<br>VPC'],['server','On-premise'],['share','Hybrid']
      ].map(function(d){return '<li>'+icon(d[0])+'<span>'+d[1]+'</span></li>';}).join('')+'</ul><p class="hhj-private-note">Private models available where required.</p></div></article></div>'+
      '<ol class="hhj-journey" aria-label="Implementation journey">'+[
        ['search','Discover'],['pencil','Design'],['layers','Build &amp; Integrate'],['rocket','Go Live'],['headset','Support &amp; Optimise']
      ].map(function(s,i){return '<li style="--hhj-delay:'+i+'s"><span class="hhj-stage-icon">'+icon(s[0])+'</span><strong>'+s[1]+'</strong>'+(i<4?'<span class="hhj-stage-arrow">'+icon('arrow')+'</span>':'')+'</li>';}).join('')+'</ol>'+
      '<div class="hhj-bottom"><p class="hhj-governed"><span>'+icon('shield')+'</span><span>Governed delivery: permissions · privacy · approvals · auditability</span></p>'+
      '<a class="hhj-cta" href="/contact-sales" data-track-item="talk_implementation_team">Talk to Our Implementation Team '+icon('arrow')+'</a>'+
      '<a class="hhj-cta hhj-cta-secondary" href="/contact-sales" data-track-item="schedule_discovery_call">'+icon('calendar')+'Schedule a Discovery Call</a></div></div>';
  }
  function place(){var anchor=document.getElementById('campaigns-simulation-analytics');if(!anchor||!anchor.parentNode)return false;if(!section)build();if(anchor.nextElementSibling!==section)anchor.insertAdjacentElement('afterend',section);return true;}
  function start(){
    if(!place()){if(++tries<240)setTimeout(start,100);return;}
    new MutationObserver(function(){var anchor=document.getElementById('campaigns-simulation-analytics');if(!section.isConnected||!anchor||anchor.nextElementSibling!==section)place();}).observe(document.body,{childList:true,subtree:true});
    if('IntersectionObserver' in window)new IntersectionObserver(function(entries){section.classList.toggle('is-visible',entries[0].isIntersecting);},{threshold:0}).observe(section);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
