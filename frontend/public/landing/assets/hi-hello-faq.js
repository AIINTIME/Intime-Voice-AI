/* FAQ: original React questions, answers, keyboard controls and disclosure animation.
   Only the sticky introduction and decorative icon treatments are added here. */
(function () {
  'use strict';
  var SELECTOR = 'section[data-track-view="faq"]';
  var ready = false, pendingEntry = null, tries = 0;
  var PATHS = {
    "help": '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4m.1 3h.01"/>',
    "chat": "<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\"/>",
    "phone": "<path d=\"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384\"/>"
};
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>'; }
  function waves(side) {
    return '<span class="hh-faq-wave hh-faq-wave-' + side + '" aria-hidden="true">' + [8,20,36,58,82,50,26].map(function(h,i){return '<i style="--bar:' + h + 'px;--beat:' + (i*-.13).toFixed(2) + 's"></i>';}).join('') + '</span>';
  }
  function leftMarkup() {
    return '<div class="hh-faq-sticky"><p class="hh-faq-label">' + icon('help') + '<span>Frequently Asked Questions</span></p>' +
      '<h2 class="hh-faq-title" id="hh-faq-title">Answers to Your<br><span>Hi &amp; Hello</span><br>Questions.</h2>' +
      '<p class="hh-faq-intro">Everything you need to know about our AI employees, capabilities, integration, security, deployment and support.</p>' +
      '<div class="hh-faq-art" aria-hidden="true">' + waves('left') + '<div class="hh-faq-orb"><img class="hh-faq-orb-glass" src="/assets/faq/glass-orb.webp?v=1" alt="" width="1254" height="1254" loading="lazy" decoding="async"><span class="hh-faq-brand"><img src="/brand/hi-hello-logo-nav.png?v=1" alt="" width="959" height="259" loading="lazy" decoding="async"></span></div>' + waves('right') + '</div>' +
      '<aside class="hh-faq-card" aria-labelledby="hh-faq-help-title"><div class="hh-faq-card-copy"><h3 id="hh-faq-help-title">Have a specific question?</h3>' +
      '<p>Talk with Tara, our AI sales agent. Get instant answers, a product walkthrough and implementation guidance.</p></div>' +
      '<div class="hh-faq-actions"><button type="button" class="hh-faq-cta" data-hh-faq-talk data-track-item="faq_talk_with_ola">' + icon('phone') + '<span>Talk with Tara</span></button>' +
      '<a class="hh-faq-cta hh-faq-cta-outline" href="/contact-sales" data-track-item="faq_ask_ola">' + icon('chat') + '<span>Ask Tara Your Queries</span></a></div></aside></div>';
  }
  // Let React own every original question and answer, including its height/fade animation.
  var ICONS = ['message-circle','headset','layers','receipt','messages-square','book-open','user-round-check','flask-conical','users-round','code-xml','calendar-days'];
  function decorate(acc) {
    acc.classList.add('hh-faq-accordion');
    acc.classList.remove('hh-faq-original');
    acc.hidden=false; acc.removeAttribute('inert'); acc.removeAttribute('aria-hidden');
    acc.querySelectorAll('[data-slot="accordion-item"]').forEach(function(item,i) {
      item.classList.add('hh-faq-item');
      var trigger=item.querySelector('[data-slot="accordion-trigger"]');
      if(!trigger)return;
      trigger.classList.add('hh-faq-trigger');
      var src='url("/assets/faq/icons/'+(ICONS[i]||'message-circle')+'.svg?v=1")';
      if(trigger.style.getPropertyValue('--hh-faq-icon')!==src)trigger.style.setProperty('--hh-faq-icon',src);
    });
  }
  // Only animate while this section is visible; the sidebar itself remains sticky.
  function observeSide(sec) {
    if(sec.__hhFaqMotion)return;
    sec.__hhFaqMotion=true;
    if(!window.IntersectionObserver){sec.classList.add('hh-faq-entered','hh-faq-inview');return;}
    var observer=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        sec.classList.toggle('hh-faq-inview',entry.isIntersecting);
        if(entry.isIntersecting)sec.classList.add('hh-faq-entered');
      });
    },{threshold:0,rootMargin:'-6% 0px -6% 0px'});
    observer.observe(sec);
  }
  // Match the visible columns, including while an answer expands or collapses.
  function alignColumns(sec,acc) {
    if(sec.__hhFaqAligned===acc)return;
    if(sec.__hhFaqSizeObserver)sec.__hhFaqSizeObserver.disconnect();
    sec.__hhFaqAligned=acc;
    function measure() {
      if(!sec.isConnected)return;
      var height=Math.ceil(acc.getBoundingClientRect().height);
      if(height>0)sec.style.setProperty('--hh-faq-right-height',height+'px');
    }
    if(window.ResizeObserver){
      sec.__hhFaqSizeObserver=new ResizeObserver(measure);
      sec.__hhFaqSizeObserver.observe(acc);
    }
    requestAnimationFrame(measure);
  }
  function quietClick(trigger) {
    var item=trigger.getAttribute('data-track-item');
    if(item!==null)trigger.removeAttribute('data-track-item');
    trigger.click();
    if(item!==null)trigger.setAttribute('data-track-item',item);
  }
  function openFirst(sec,acc) {
    var first=acc.querySelector('[data-slot="accordion-trigger"]');
    if(!first||first.getAttribute('aria-expanded')==='true'||acc.__hhOpened)return;
    acc.__hhOpened=true;sec.classList.add('hh-noanim');quietClick(first);
    setTimeout(function(){sec.classList.remove('hh-noanim');},400);
  }
  function ensure() {
    var sec=document.querySelector(SELECTOR), acc=sec&&sec.querySelector('[data-slot="accordion"]');
    if(!acc||!acc.querySelector('[data-slot="accordion-trigger"]'))return false;
    sec.classList.add('hh-faq-new');sec.setAttribute('aria-labelledby','hh-faq-title');
    // Remove only the superseded custom accordion; the source content remains in place.
    sec.querySelectorAll('.hh-faq-accordion:not([data-slot="accordion"])').forEach(function(node){node.remove();});
    if(!sec.querySelector('.hh-faq-left')) {
      var left=document.createElement('div');left.className='hh-faq-left';left.innerHTML=leftMarkup();sec.insertBefore(left,acc);
    }
    decorate(acc);openFirst(sec,acc);observeSide(sec);alignColumns(sec,acc);return true;
  }
  window.hhFaqEnter=function(options) {
    options=options||{};
    if(!ready){pendingEntry=options;return;}
    var sec=document.querySelector(SELECTOR), acc=sec&&sec.querySelector('[data-slot="accordion"]');
    if(!acc)return;
    sec.classList.add('hh-noanim');
    acc.querySelectorAll('[data-slot="accordion-trigger"]').forEach(function(trigger,i){
      if(i>0&&trigger.getAttribute('aria-expanded')==='true')quietClick(trigger);
    });
    acc.__hhOpened=false;openFirst(sec,acc);
    setTimeout(function(){sec.classList.remove('hh-noanim');},400);
    Promise.resolve(document.fonts&&document.fonts.ready).then(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){
      if(!sec.isConnected)return;
      var desktop=window.matchMedia('(min-width: 1100px)').matches;
      var gap=parseFloat(getComputedStyle(acc).scrollMarginTop)||96;
      var target=desktop?acc.getBoundingClientRect().top-gap:sec.getBoundingClientRect().top;
      window.scrollTo({top:window.scrollY+target,behavior:options.instant||window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });});});
  };
  function watch() {
    var pending=false;
    new MutationObserver(function(){if(pending)return;pending=true;requestAnimationFrame(function(){pending=false;ensure();});}).observe(document.body,{childList:true,subtree:true});
  }
  function poll() {
    var sec=document.querySelector(SELECTOR);
    if(sec&&(Object.keys(sec).some(function(k){return k.indexOf('__react')===0;})||tries>60)&&ensure()) {
      ready=true;watch();if(pendingEntry){var entry=pendingEntry;pendingEntry=null;window.hhFaqEnter(entry);}return;
    }
    if(++tries<200)setTimeout(poll,100);
  }
  // "Talk with Tara" in the help card takes the visitor to the hero's own "Talk with Tara" and presses it, so the same form and the same
  // live session open (hi-hello-demo-gate.js, hi-hello-ola.js). Nothing starts here. If a session is already running or connecting,
  // the visitor is only taken back to the hero: pressing the hero button then would end it.
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-hh-faq-talk]');if(!b)return;
    e.preventDefault();
    var talk=document.querySelector('section[data-track-section="hero"] .hx-btn-primary[data-hx-call="talk"]');
    window.scrollTo({top:0,behavior:'instant'});
    if(!talk||talk.disabled||talk.getAttribute('aria-expanded')==='true')return;
    talk.click();
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',poll);else poll();
})();
