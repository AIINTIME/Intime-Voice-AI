/* Unified omnichannel workspace. Interactions stay in this local marketing preview. */
(function () {
  'use strict';
  var section, tries = 0, selected = 'swapnil', view = 'all', search = '', channel = 'all';
  var paths = {
    chat:'<path d="M21 4H3v14h5l-1 4 6-4h8V4Z"/><path d="M7 10h.01M12 10h.01M17 10h.01" stroke-width="2.7"/>',
    phone:'<path d="M8 3H4v2c0 8 7 15 15 15h2v-4l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z"/>',
    whatsapp:'<path d="m3 21 1.5-5A9 9 0 1 1 8 20l-5 1Z"/><path d="M8 7c0 5 4 9 8 9l1-2-3-1-1 1a9 9 0 0 1-3-3l1-1-1-3H8Z"/>',
    people:'<circle cx="9" cy="6" r="4"/><path d="M1 22v-3a8 8 0 0 1 16 0v3M17 3a4 4 0 0 1 0 8m2 3a7 7 0 0 1 4 6v2"/>',
    user:'<circle cx="12" cy="6" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3H4Z"/>',
    bolt:'<path d="m14 1-11 13h8l-1 9 11-13h-8l1-9Z"/>',
    campaign:'<path d="m3 8 16-5v18L3 16V8Zm0 1H1v6h2m4 3 2 5h4l-2-6M22 7v10"/>',
    network:'<circle cx="12" cy="4" r="3"/><circle cx="4" cy="20" r="3"/><circle cx="20" cy="20" r="3"/><path d="m10 7-5 10m9-10 5 10"/>',
    book:'<path d="M12 5C8 2 4 2 2 3v17c3-1 6-1 10 2 4-3 7-3 10-2V3c-2-1-6-1-10 2Zm0 0v17"/>',
    chart:'<path d="M3 22V9h3v13m4 0V4h3v18m4 0V1h3v21"/>',
    settings:'<path d="m9 2-1 3-3 1-3 3 2 3-2 3 3 3 3 1 1 3h6l1-3 3-1 3-3-2-3 2-3-3-3-3-1-1-3H9Z"/><circle cx="12" cy="12" r="3"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/>',
    filter:'<path d="M2 3h20l-8 9v8l-4 2V12L2 3Z"/>',
    link:'<path d="m9 15 6-6m-8 4-3 3a4 4 0 0 0 6 6l4-4m-4-8 4-4a4 4 0 0 1 6 6l-3 3"/>',
    layers:'<path d="m12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
    calendar:'<rect x="3" y="5" width="18" height="17" rx="2"/><path d="M16 2v6M8 2v6M3 11h18m-12 4 2 2 4-4"/>',
    location:'<path d="M3 22V4h12v18M15 10h6v12M1 22h22M7 8h4M7 12h4M7 16h4m10-2h-2m2 4h-2"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    bell:'<path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4ZM10 21h4M12 1v2"/>',
    arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
    send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2"/>',
    star:'<path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1 3-6Z"/>',
    plus:'<path d="M12 3v18M3 12h18"/>',
    smile:'<circle cx="12" cy="12" r="10"/><path d="M8 9h.01M16 9h.01M7 14c3 4 7 4 10 0"/>',
    mic:'<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
    more:'<circle cx="12" cy="4" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="20" r="1"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>'; }
  function esc(value) { return String(value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  var threads = [
    {id:'swapnil',name:'Swapnil',initials:'S',channel:'whatsapp',time:'10:24 AM',preview:'Book a cardiology appointment...',request:'Hi, I would like to book a cardiology appointment this Friday.',service:'Cardiology',status:'assigned',slot:'11:30 AM',confirmed:true,favorite:false,extra:[]},
    {id:'soudip',name:'Soudip Panja',initials:'SP',channel:'phone',time:'09:52 AM',preview:'Follow up on test report...',request:'Could you help me arrange a follow-up appointment for my test report?',service:'Follow-up consultation',status:'assigned',slot:'11:30 AM',confirmed:false,favorite:false,extra:[]},
    {id:'avishek',name:'Avishek',initials:'A',channel:'chat',time:'09:38 AM',preview:'Need cost estimate for...',request:'Can you help me find information about consultation fees?',service:'Patient enquiry',status:'resolved',slot:'11:30 AM',confirmed:false,favorite:false,extra:[]},
    {id:'rohit',name:'Rohit Sharma',initials:'RS',channel:'whatsapp',time:'Yesterday',preview:'Is home sample collection...',request:'Is home sample collection available? Please arrange a callback.',service:'Home collection enquiry',status:'assigned',slot:'11:30 AM',confirmed:false,favorite:false,extra:[]},
    {id:'priya',name:'Priya Nandi',initials:'PN',channel:'phone',time:'Yesterday',preview:"Reschedule tomorrow’s slot...",request:'I would like to reschedule my consultation to Friday.',service:'Appointment rescheduling',status:'assigned',slot:'4:00 PM',confirmed:false,favorite:false,extra:[]}
  ];
  function current(){return threads.filter(function(t){return t.id===selected;})[0];}
  function channelName(c){return c==='phone'?'Voice call':c==='chat'?'Web chat':'WhatsApp';}
  function channelIcon(c){return '<span class="hhu-channel-icon is-'+c+'">'+icon(c)+'</span>';}
  function tick(){return '<span class="hhu-tick">'+icon('check')+'</span>';}
  function renderInbox(){
    var items=threads.filter(function(t){return(view==='all'||t.status===view)&&(channel==='all'||t.channel===channel)&&(!search|| (t.name+' '+t.preview).toLowerCase().indexOf(search.toLowerCase())!==-1);});
    section.querySelector('.hhu-thread-list').innerHTML=items.length?items.map(function(t){return '<button type="button" class="hhu-thread" data-hhu-thread="'+t.id+'" aria-pressed="'+(t.id===selected)+'">'+channelIcon(t.channel)+'<span class="hhu-thread-text"><strong>'+t.name+'</strong><small>'+t.preview+'</small></span><time>'+t.time+'</time>'+(t.id==='swapnil'?'<i class="hhu-unread" aria-label="Unread"></i>':'')+'</button>';}).join(''):'<p class="hhu-empty">No conversations match this view.</p>';
    section.querySelectorAll('[data-hhu-view]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-hhu-view')===view));});
  }
  function bubble(text,agent,time){return '<div class="hhu-bubble '+(agent?'is-agent':'is-customer')+'"><p>'+esc(text)+'</p><small>'+time+(agent?' <span>✓✓</span>':'')+'</small></div>';}
  function renderConversation(){
    var t=current();
    section.querySelector('.hhu-chat-person').innerHTML=channelIcon(t.channel)+'<div><h4>'+t.name+'</h4><p>'+channelName(t.channel)+' · Customer since Mar 2024</p></div>';
    section.querySelector('[data-hhu-favorite]').setAttribute('aria-pressed',String(t.favorite));
    var messages=bubble(t.request,false,'10:12 AM')+bubble("Sure, "+t.name.split(' ')[0]+". I've checked the specialist's availability. Here are two slots for Friday, Nov 20:",true,'10:13 AM');
    messages+='<div class="hhu-slots"><h5>'+icon('calendar')+'Available Slots – Fri, Nov 20</h5><div>'+['11:30 AM','4:00 PM'].map(function(slot){return '<button type="button" data-hhu-slot="'+slot+'" aria-pressed="'+(t.slot===slot)+'"><i>'+icon('check')+'</i>'+slot+'</button>';}).join('')+'</div></div>';
    messages+=bubble('Shall I go ahead and book the '+t.slot+' slot?',true,'10:14 AM');
    if(t.confirmed){
      messages+=bubble('Yes, please book the '+t.slot+' slot.',false,'10:15 AM');
      messages+='<div class="hhu-confirmation"><h5>'+icon('calendar')+'Appointment Confirmed</h5><div><p>'+icon('calendar')+'Fri, Nov 20, 2026 · '+t.slot+'</p><p>'+icon('people')+t.service+'</p><p>'+icon('location')+'Woodlands Hospital, Kolkata</p><span class="hhu-booking-id">Booking ID<br><strong>WH-78456</strong></span></div><small>10:16 AM <span>✓✓</span></small></div>';
    }else messages+='<button class="hhu-book" type="button" data-hhu-book>Confirm '+t.slot+' appointment '+icon('check')+'</button>';
    t.extra.forEach(function(text){messages+=bubble(text,true,'Now');});
    section.querySelector('.hhu-messages').innerHTML=messages;
    renderContext();
  }
  function renderContext(){
    var t=current();
    section.querySelector('.hhu-customer-card').innerHTML='<div class="hhu-customer-top"><span class="hhu-avatar">'+t.initials+'</span><div><strong>'+t.name+'</strong><small>+91 98301 23456</small></div><span class="hhu-patient">Patient</span></div><div class="hhu-customer-meta"><p>'+icon('user')+'<span>Customer ID<strong>C-10458</strong></span></p><p>'+icon('calendar')+'<span>Since<strong>Mar 2024</strong></span></p><p>'+icon('location')+'<span>Location<strong>Kolkata</strong></span></p></div>';
    section.querySelector('.hhu-timeline').innerHTML='<h5>Interaction Timeline (Unified)</h5>'+[
      ['whatsapp','WhatsApp (Current)','Today, 10:12 AM · Booking a cardiology appointment'],
      ['phone','Voice call','Nov 10, 2026 · 4m 28s · Discussed symptoms'],
      ['chat','Web chat','Nov 9, 2026 · Test reports & doctor availability']
    ].map(function(item){return '<div class="hhu-timeline-item">'+channelIcon(item[0])+'<p><strong>'+item[1]+'</strong><small>'+esc(item[2])+'</small></p></div>';}).join('');
    section.querySelector('.hhu-context-status').innerHTML='<div><h6>'+icon('calendar')+'Appointment <span class="hhu-status-pill">'+(t.confirmed?'Confirmed':'Pending')+'</span></h6><p>Fri, Nov 20, 2026 · '+t.slot+'</p></div><div><h6>'+icon('layers')+'CRM Sync '+tick()+'</h6><p>Updated · Contact,<br>inquiry & appointment</p></div>';
    section.querySelector('.hhu-action-log').innerHTML='<h5>'+icon('bolt')+'AI Action Log <small>3 actions</small></h5><ul>'+['Retrieved doctor availability',t.confirmed?'Booked appointment in system':'Prepared appointment options',t.confirmed?'Sent confirmation to customer':'Awaiting booking confirmation'].map(function(text){return '<li>'+tick()+text+'</li>';}).join('')+'</ul>';
  }
  function build(){
    section=document.createElement('section');section.className='hhu';section.id='omnichannel-workspace';section.setAttribute('data-track-view','unified_workspace');section.setAttribute('aria-labelledby','hhu-title');
    section.innerHTML='<div class="hhu-wrap"><div class="hhu-intro"><p class="hhu-eyebrow">'+icon('chat')+'<span>Omnichannel Communications</span></p><h2 id="hhu-title">Every<br> Conversation.<br> <em>One Workspace.</em></h2><p class="hhu-lead">Voice, WhatsApp and web chat in one place — with complete customer context, history and next best action.</p><ul class="hhu-features">'+[
      ['phone','Voice Calls','Inbound & Outbound'],['whatsapp','WhatsApp','Conversations & Campaigns'],['chat','Web Chat','Website & App Support'],['layers','One Customer Context','History · Intent · Actions · Follow-up']
    ].map(function(f){return '<li><span class="hhu-feature-icon is-'+f[0]+'">'+icon(f[0])+'</span><div><h3>'+f[1]+'</h3><p>'+esc(f[2])+'</p></div></li>';}).join('')+'</ul><a class="hhu-explore" href="/omnichannel" data-track-item="explore_omnichannel">Explore Omni channel '+icon('arrow')+'</a></div>'+
      '<div class="hhu-shell"><aside class="hhu-rail" aria-label="Workspace navigation preview"><span class="hhu-logo"><img src="/brand/hi-hello-logo-nav.png?v=1" width="959" height="259" alt="Hi & Hello"></span><ul>'+[
        ['chat','Inbox'],['campaign','Campaigns'],['people','Agents'],['network','Workflows'],['book','Contacts'],['chart','Analytics'],['settings','Settings']
      ].map(function(n,i){return '<li'+(i===0?' class="is-current"':'')+'>'+icon(n[0])+'<span>'+n[1]+'</span></li>';}).join('')+'</ul></aside>'+
      '<header class="hhu-appbar"><h3>Hi &amp; Hello</h3><div class="hhu-metrics">'+[
        ['chat','Open','24','blue'],['user','Assigned','6','slate'],['bolt','AI handled','18','green'],['people','Needs human','2','red']
      ].map(function(m){return '<span class="hhu-metric is-'+m[3]+'">'+icon(m[0])+'<strong>'+m[1]+'</strong><b>'+m[2]+'</b></span>';}).join('')+'</div></header>'+
      '<aside class="hhu-inbox" aria-label="Conversation inbox"><header><h4>Inbox <span>24</span></h4><button type="button" data-hhu-search-toggle aria-label="Search conversations" aria-expanded="false">'+icon('search')+'</button><button type="button" data-hhu-filter-toggle aria-label="Filter channels" aria-expanded="false">'+icon('filter')+'</button></header><div class="hhu-search-tools" hidden><label>Search conversations<input type="search" class="hhu-search" placeholder="Search customers…"></label></div><div class="hhu-filter-tools" hidden><label>Channel<select class="hhu-filter"><option value="all">All channels</option><option value="whatsapp">WhatsApp</option><option value="phone">Voice calls</option><option value="chat">Web chat</option></select></label></div><div class="hhu-views" role="group" aria-label="Filter conversations">'+[['all','All'],['assigned','Assigned'],['resolved','Resolved']].map(function(v){return '<button type="button" data-hhu-view="'+v[0]+'" aria-pressed="'+(v[0]==='all')+'">'+v[1]+'</button>';}).join('')+'</div><div class="hhu-thread-list"></div></aside>'+
      '<div class="hhu-conversation"><header class="hhu-chat-header"><div class="hhu-chat-person"></div><span class="hhu-status-pill">Active</span><button class="hhu-favorite" data-hhu-favorite type="button" aria-label="Star conversation" aria-pressed="false">'+icon('star')+'</button><span class="hhu-more">'+icon('more')+'</span></header><div class="hhu-carried">'+icon('link')+'<span>Context carried over from</span><span>'+icon('phone')+'<b>Voice call</b> (Nov 10)</span><span>'+icon('chat')+'<b>Web chat</b> (Nov 9)</span></div><div class="hhu-messages" role="log" aria-live="polite" aria-label="Customer conversation"></div><form class="hhu-composer"><span class="hhu-add">'+icon('plus')+'</span><label class="hhu-message-input"><span class="hhu-sr-only">Message</span><input name="message" placeholder="Type a message…" autocomplete="off" maxlength="500"><button type="button" data-hhu-emoji aria-label="Insert smile emoji">'+icon('smile')+'</button></label><span class="hhu-microphone" aria-hidden="true">'+icon('mic')+'</span><button class="hhu-send" type="submit" aria-label="Send message in preview">'+icon('send')+'</button></form></div>'+
      '<aside class="hhu-context" aria-labelledby="hhu-context-title"><header><h4 id="hhu-context-title">Customer Context</h4>'+icon('more')+'</header><div class="hhu-customer-card"></div><div class="hhu-timeline"></div><div class="hhu-context-status"></div><div class="hhu-action-log"></div><div class="hhu-handoff"><h5>'+icon('people')+'Handoff &amp; Assignment</h5><p><span>Handled by AI</span>'+icon('arrow')+'No human handoff</p></div><div class="hhu-context-footer"><div><h5>'+icon('user')+'Assigned To</h5><p><span class="hhu-mini-avatar">MS</span>Moumita Sen</p></div><div><h5>'+icon('bell')+'Follow-up Reminder</h5><p><strong>Nov 19, 10:00 AM</strong></p></div></div></aside></div></div>';
    if(document.getElementById('omnichannel-page-demo')){
      var heading=section.querySelector('#hhu-title'),title=document.createElement('h1');
      title.id=heading.id;title.innerHTML=heading.innerHTML;heading.replaceWith(title);
      var cta=section.querySelector('.hhu-explore');cta.href='#omni-channels';cta.innerHTML='Explore the channels '+icon('arrow');
      var secondary=document.createElement('a');secondary.className='hhu-page-secondary';secondary.href='/contact-sales';secondary.innerHTML='Talk to an Expert '+icon('arrow');section.querySelector('.hhu-intro').appendChild(secondary);
    }
    section.addEventListener('click',function(event){
      var b=event.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-hhu-thread')){selected=b.getAttribute('data-hhu-thread');renderInbox();renderConversation();}
      else if(b.hasAttribute('data-hhu-view')){view=b.getAttribute('data-hhu-view');renderInbox();}
      else if(b.hasAttribute('data-hhu-slot')){current().slot=b.getAttribute('data-hhu-slot');current().confirmed=false;renderConversation();}
      else if(b.hasAttribute('data-hhu-book')){current().confirmed=true;renderConversation();}
      else if(b.hasAttribute('data-hhu-favorite')){current().favorite=!current().favorite;b.setAttribute('aria-pressed',String(current().favorite));}
      else if(b.hasAttribute('data-hhu-emoji')){var input=section.querySelector('.hhu-composer input');input.value+=' 🙂';input.focus();}
      else if(b.hasAttribute('data-hhu-search-toggle')||b.hasAttribute('data-hhu-filter-toggle')){
        var tools=section.querySelector(b.hasAttribute('data-hhu-search-toggle')?'.hhu-search-tools':'.hhu-filter-tools');tools.hidden=!tools.hidden;b.setAttribute('aria-expanded',String(!tools.hidden));if(!tools.hidden)tools.querySelector('input,select').focus();
      }
    });
    section.querySelector('.hhu-search').addEventListener('input',function(event){search=event.target.value;renderInbox();});
    section.querySelector('.hhu-filter').addEventListener('change',function(event){channel=event.target.value;renderInbox();});
    section.querySelector('.hhu-composer').addEventListener('submit',function(event){event.preventDefault();var input=section.querySelector('.hhu-composer input');var text=input.value.trim();if(!text)return;current().extra.push(text.slice(0,500));input.value='';renderConversation();var log=section.querySelector('.hhu-messages');log.scrollTop=log.scrollHeight;input.focus();});
    renderInbox();renderConversation();
  }
  function place(){var mount=document.getElementById('omnichannel-page-demo');if(mount){if(!section)build();if(section.parentNode!==mount)mount.replaceChildren(section);return true;}var anchor=document.getElementById('how-hi-hello-works');if(!anchor||!anchor.parentNode)return false;if(!section)build();if(anchor.nextElementSibling!==section)anchor.insertAdjacentElement('afterend',section);return true;}
  function start(){if(!place()){if(++tries<240)setTimeout(start,100);return;}if(document.getElementById('omnichannel-page-demo'))return;new MutationObserver(function(){var anchor=document.getElementById('how-hi-hello-works');if(!section.isConnected||!anchor||anchor.nextElementSibling!==section)place();}).observe(document.body,{childList:true,subtree:true});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
