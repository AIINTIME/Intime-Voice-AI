/* One section map for desktop, mobile and standalone marketing-page navigation. */
(function () {
  'use strict';
  if(window.hhNavigation)return;
  var items=[
    {label:'Home',selector:'section[data-track-section="hero"]',hash:'home',primary:true},
    {label:'Product experience',selector:'#ai-agents-platform',hash:'ai-agents-platform',primary:true},
    {label:'Execution',selector:'#how-hi-hello-works',hash:'how-hi-hello-works',primary:true},
    {label:'Omnichannel',selector:'#omnichannel-workspace',hash:'omnichannel-workspace',primary:true},
    {label:'Integrations',selector:'#integrations-workflows',hash:'integrations-workflows',primary:true},
    {label:'AI Agent Studio',selector:'#ai-agent-studio-preview',hash:'ai-agent-studio-preview'},
    {label:'Campaigns, Simulation & Analytics',selector:'#campaigns-simulation-analytics',hash:'campaigns-simulation-analytics'},
    {label:'Implementation & Support',selector:'#implementation-support',hash:'implementation-support'},
    {label:'Security & Governance',selector:'#security-governance',hash:'security-governance'},
    {label:'FAQ',selector:'section[data-track-view="faq"]',hash:'faq'},
    {label:'Pricing',href:'/pricing'},
    {label:'Security',href:'/security'},
    {label:'Contact sales',href:'/contact-sales'}
  ];
  function href(item,home){return item.href||(item.hash==='home'?'/':(home?'':'/')+'#'+item.hash);}
  function close(restoreFocus){
    document.querySelectorAll('details.hh-nav-more[open]').forEach(function(menu){
      menu.removeAttribute('open');if(restoreFocus)menu.querySelector('summary').focus();
    });
  }
  function link(item,i,home,activate,mobile){
    var a=document.createElement('a');
    a.className=mobile?'button button--full-width button--lg button--ghost h-12 justify-start rounded-xl px-4 font-semibold focus-visible:status-focused':'button button--lg button--ghost rounded-full';
    a.textContent=item.label;a.href=href(item,home);a.setAttribute('data-hh-i',i);
    a.addEventListener('click',function(e){
      if(e.button>0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      close(false);if(activate)activate(e,item,i);
    });
    return a;
  }
  function desktop(ul,home,activate){
    ul.innerHTML='';
    items.forEach(function(item,i){if(!item.primary)return;var li=document.createElement('li');li.appendChild(link(item,i,home,activate,false));ul.appendChild(li);});
    var li=document.createElement('li'),menu=document.createElement('details'),summary=document.createElement('summary'),panel=document.createElement('div');
    menu.className='hh-nav-more';summary.className='button button--lg button--ghost rounded-full';summary.textContent='More';
    panel.className='hh-nav-more-panel';panel.setAttribute('aria-label','More sections and pages');
    items.forEach(function(item,i){if(!item.primary)panel.appendChild(link(item,i,home,activate,false));});
    menu.appendChild(summary);menu.appendChild(panel);li.appendChild(menu);ul.appendChild(li);
  }
  function mobile(ul,home,activate){
    ul.querySelectorAll('.hh-mitem:not(.hh-mlogout)').forEach(function(li){li.remove();});
    /* the options sit in their own scroll area (.hh-mlist); Log in / Log out stay below it in normal flow */
    var list=ul.querySelector('.hh-mlist');
    if(!list){
      var wrap=document.createElement('li');wrap.className='hh-mscroll';list=document.createElement('ul');list.className='hh-mlist';
      wrap.appendChild(list);ul.insertBefore(wrap,ul.firstElementChild);
    }
    items.forEach(function(item,i){var li=document.createElement('li');li.className='hh-mitem';li.appendChild(link(item,i,home,activate,true));list.appendChild(li);});
    var login=ul.querySelector('a[data-track-item="log_in_cta"]'),row=login&&login.closest('li');if(row)row.classList.add('hh-mlogin');
  }
  function mark(ul,index){
    ul.querySelectorAll('a[data-hh-i]').forEach(function(a){
      var active=+a.getAttribute('data-hh-i')===index;a.classList.toggle('hh-on',active);
      if(active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
    });
    var menu=ul.querySelector('.hh-nav-more');if(menu)menu.classList.toggle('hh-more-active',index>=5);
  }
  window.hhNavigation={items:items,href:href,desktop:desktop,mobile:mobile,mark:mark,close:close};
  document.addEventListener('click',function(e){if(!e.target.closest||!e.target.closest('.hh-nav-more'))close(false);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close(true);});
})();
