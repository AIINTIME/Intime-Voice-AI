/* Workflow diagrams for the first two options of "Any workflow. Any tool. One canvas." */
(function () {
  function ic(d, w, extra) { return '<svg width="' + (w || 16) + '" height="' + (w || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + '>' + d + '</svg>'; }
  var I = {
    chev: ic('<path d="M6 9l6 6 6-6"/>', 14),
    call: ic('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>', 15),
    mail: ic('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 7l9 6 9-6"/>', 15),
    sms: ic('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>', 15),
    wa: ic('<path d="M4 20l1.4-4.2A8.5 8.5 0 1 1 8.3 18.7z"/><path d="M9 9.2c.3 2.3 2.2 4.2 4.8 5l1.2-1.3-1.8-.9-.8.6c-.9-.3-1.7-1-2-1.9l.6-.8-.9-1.8z" fill="currentColor" stroke="none"/>', 15),
    cal: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><rect x="13.5" y="13.5" width="4" height="4" rx="1" fill="currentColor"/>', 26),
    win: ic('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9h17"/><path d="M12 12.5v3.5h4"/>', 26),
    spark: ic('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="currentColor" stroke="none"/>', 17),
    ok: ic('<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16 9.5"/>', 16),
    bell: ic('<path d="M6 17V11a6 6 0 1 1 12 0v6l1.5 2h-15z" fill="currentColor" stroke="none"/><path d="M10 21a2 2 0 0 0 4 0" stroke-width="2.2"/>', 24),
    clock: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 16),
    users: ic('<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 6.5a3 3 0 0 1 0 5.6M17.5 14a5.5 5.5 0 0 1 3 5"/>', 16),
    usersBig: ic('<circle cx="9" cy="8.5" r="3.4"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9.5" r="2.6"/><path d="M16.5 14.2A5 5 0 0 1 21.5 19"/>', 28),
    ext: ic('<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>', 16),
    refresh: ic('<path d="M20 11a8 8 0 0 0-14.5-3.5M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 3.5M20 20v-4h-4"/>', 16),
    headset: ic('<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6.5" rx="1.6"/><rect x="17" y="13" width="4" height="6.5" rx="1.6"/><path d="M20 19.5a3 3 0 0 1-3 2.5h-3"/>', 28),
    ticket: ic('<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 8.5v7" stroke-dasharray="1.6 2.6"/>', 16),
    bellO: ic('<path d="M6 17V11a6 6 0 1 1 12 0v6l1.5 2h-15z"/><path d="M10 21a2 2 0 0 0 4 0"/>', 16),
    grad: ic('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.8V16c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.2"/><path d="M21.5 9.5V15"/>', 28),
    calS: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', 16),
    info: ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8h.01"/>', 16),
    plane: ic('<path d="M21 3L10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>', 16),
    checkBig: ic('<path d="M6.5 12.5l4 4 7-8.5" stroke-width="2.6"/>', 18)
  };
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function flow(c) {
    var h = '';
    h += '<div class="hh-n hh-n1" style="--d:.1s"><div class="hh-hd">Trigger</div><div class="hh-bd">' +
      '<div class="hh-row"><span class="hh-ico">' + I[c.trig.icon] + '</span><div><b>' + esc(c.trig.title) + '</b><small>' + esc(c.trig.sub) + '</small></div></div>';
    c.trig.fields.forEach(function (f) { h += '<label>' + esc(f[0]) + '</label><div class="hh-sel"><span>' + esc(f[1]) + '</span>' + I.chev + '</div>'; });
    h += '</div></div><div class="hh-ln" style="--d:.5s"></div>';
    h += '<div class="hh-n hh-n2" style="--d:.7s"><div class="hh-hd">AI Assistant</div><div class="hh-bd"><div class="hh-tabs">';
    c.ai.tabs.forEach(function (t) { h += '<span class="hh-tab">' + I[t[0]] + esc(t[1]) + '</span>'; });
    h += '</div><label>Action</label><div class="hh-sel"><span>' + esc(c.ai.action) + '</span>' + I.chev + '</div>' +
      '<div class="hh-msg"><span class="hh-spark">' + I.spark + '</span><span>“' + esc(c.ai.msg) + '”</span></div></div></div><div class="hh-ln" style="--d:1.1s"></div>';
    h += '<div class="hh-n hh-n3" style="--d:1.3s"><div class="hh-hd">' + esc(c.cond.title) + '</div><div class="hh-bd">';
    c.cond.rows.forEach(function (r) {
      h += '<div class="hh-cond"><span class="lbl">' + esc(r[0]) + '</span><div class="hh-sel"><span>' + esc(r[1]) + '</span>' + I.chev + '</div><div class="hh-sel"><span>' + esc(r[2]) + '</span>' + I.chev + '</div><span class="hh-chip ' + r[4] + '">' + esc(r[3]) + '</span></div>';
    });
    h += '</div></div><div class="hh-fork"><i class="stem" style="--d:1.7s"></i><i class="bar" style="--d:1.95s"></i><i class="dl" style="--d:2.15s"></i><i class="dr" style="--d:2.15s"></i>' +
      '<span class="hh-tag ok" style="--d:2.3s">' + esc(c.tags[0]) + '</span><span class="hh-tag no" style="--d:2.3s">' + esc(c.tags[1]) + '</span></div><div class="hh-brs">';
    c.br.forEach(function (b, i) {
      h += '<div class="hh-n hh-br" style="--d:' + (2.5 + i * .2) + 's"><div class="hh-hd">' + esc(b.head) + '</div><div class="hh-bd"><div class="hh-big">' +
        (b.big === 'circ' ? '<span class="circ">' + I.checkBig + '</span>' : b.big === 'bell' ? '<span class="bell">' + I.bell + '</span>' : '<span class="hh-ico">' + I[b.big] + '</span>') +
        '<div><b>' + esc(b.title) + '</b>' + (b.sub ? '<small>' + esc(b.sub) + '</small>' : '') + '</div></div>';
      b.items.forEach(function (it) { h += '<div class="hh-li ' + b.kind + '">' + I[it[0]] + '<span>' + esc(it[1]) + '</span></div>'; });
      h += '</div></div>';
    });
    return h + '</div>';
  }

  var FLOWS = [
    { label: 'Invoice and payment follow-up workflow',
      trig: { icon: 'cal', title: 'New Invoice', sub: 'from billing system', fields: [['When', 'Payment is not received'], ['After', 'Due date + 3 days']] },
      ai: { tabs: [['call', 'Call'], ['mail', 'Email'], ['sms', 'SMS']], action: 'Send payment reminder', msg: 'Hi {{customer_name}}, your invoice #{{invoice_no}} for ₹{{amount}} is due. Would you like to make the payment now?' },
      cond: { title: 'Payment Status', rows: [['if', 'payment_status', 'equals', 'Paid', 'paid'], ['Else', 'payment_status', 'equals', 'Unpaid', 'unpaid']] },
      tags: ['IF PAID', 'IF UNPAID'],
      br: [
        { head: 'Close & Update', big: 'circ', title: 'Mark as Paid', sub: 'Update in finance system', kind: 'g', items: [['ok', 'Update invoice status'], ['ok', 'Send payment receipt'], ['ok', 'Close follow-up']] },
        { head: 'Follow Up & Escalate', big: 'bell', title: 'Continue Follow-up', sub: '', kind: 'm', items: [['clock', 'Send follow-up reminder (every 2 days)'], ['users', 'Escalate to account manager (after 3 attempts)'], ['ext', 'Log activity & next action']] }
      ] },
    { label: 'Real estate enquiry workflow',
      trig: { icon: 'win', title: 'New Enquiry', sub: 'from website / phone / ad campaign', fields: [['Source', 'Website Form'], ['Property type', 'Any']] },
      ai: { tabs: [['call', 'Call'], ['mail', 'Email'], ['wa', 'WhatsApp']], action: 'Contact & Qualify Lead', msg: 'Hi {{name}}, thanks for your interest in our properties. May I know your preferred location, budget and timeline?' },
      cond: { title: 'Lead Qualification', rows: [['if', 'lead_score', 'greater than', '70', 'good'], ['Else', 'lead_score', 'less than or equal', '70', 'warn']] },
      tags: ['IF QUALIFIED', 'IF NOT QUALIFIED'],
      br: [
        { head: 'Schedule & Follow Up', big: 'cal', title: 'Book Site Visit', sub: 'Create a visit and notify the team', kind: 'g', items: [['ok', 'Schedule site visit'], ['ok', 'Send property details (brochure)'], ['ok', 'Create deal in CRM']] },
        { head: 'Nurture Lead', big: 'usersBig', title: 'Keep in Touch', sub: 'Nurture and re-engage later', kind: 'm', items: [['clock', 'Send property updates (weekly)'], ['mail', 'Share new listings & offers'], ['refresh', 'Follow up after 7 days']] }
      ] },
    { label: 'Customer support workflow',
      trig: { icon: 'headset', title: 'New Customer Support Request', sub: 'from chat / email / web form', fields: [['Channel', 'Any (Chat, Email, Web)']] },
      ai: { tabs: [['sms', 'Chat'], ['mail', 'Email'], ['call', 'Call']], action: 'Understand & Assist', msg: 'Hi {{customer_name}}, how can I help you today? I can assist with your order, account, refund, or technical issue.' },
      cond: { title: 'Issue Classification', rows: [['if', 'intent', 'equals', 'Common Issue', 'good'], ['Else', 'intent', 'equals', 'Complex Issue', 'warn']] },
      tags: ['IF COMMON ISSUE', 'IF COMPLEX ISSUE'],
      br: [
        { head: 'Auto Resolve', big: 'circ', title: 'Resolve Automatically', sub: 'Provide instant solution', kind: 'g', items: [['ok', 'Fetch relevant information (FAQ, order, account, etc.)'], ['ok', 'Share step-by-step resolution'], ['ok', 'Confirm if the issue is resolved'], ['ok', 'Close the ticket']] },
        { head: 'Escalate to Human', big: 'usersBig', title: 'Create Support Ticket', sub: 'Handoff to the right team', kind: 'm', items: [['ticket', 'Create and assign a ticket (e.g., Billing / Technical / Account)'], ['users', 'Add conversation summary'], ['bellO', 'Notify the support team'], ['clock', 'Follow up until resolution']] }
      ] },
    { label: 'Admissions workflow',
      trig: { icon: 'grad', title: 'New Admission Enquiry', sub: 'from website / phone / WhatsApp', fields: [['Source', 'Any (Form, Call, Chat, WhatsApp)']] },
      ai: { tabs: [['call', 'Call'], ['mail', 'Email'], ['wa', 'WhatsApp']], action: 'Engage & Guide Applicant', msg: 'Hi {{name}}, I can help you with course details, eligibility, application process, fees and important dates.' },
      cond: { title: 'Application Status', rows: [['if', 'application_submitted', 'equals', 'Yes', 'good'], ['Else', 'application_submitted', 'equals', 'No', 'warn']] },
      tags: ['IF SUBMITTED', 'IF NOT SUBMITTED'],
      br: [
        { head: 'Process Admission', big: 'circ', title: 'Review & Move Forward', sub: 'Verify documents and proceed', kind: 'g', items: [['ok', 'Validate submitted documents'], ['ok', 'Check eligibility & requirements'], ['ok', 'Update admission status (Under Review / Approved)'], ['ok', 'Notify applicant with next steps (fees, enrollment, etc.)']] },
        { head: 'Follow Up & Convert', big: 'usersBig', title: 'Nurture the Applicant', sub: 'Remind and assist to complete', kind: 'm', items: [['calS', 'Send application reminder (automated)'], ['info', 'Answer pending queries'], ['plane', 'Share application link & guidance'], ['clock', 'Follow up until submission']] }
      ] }
  ];

  var A = '/assets/hh-adm-';
  function sp(l, tp, s, d) { return '<span class="hh-sp" style="left:' + l + '%;top:' + tp + '%;width:' + s + 'px;height:' + s + 'px;animation-delay:' + d + 's"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg></span>'; }
  var ART =
    '<div class="hh-art-scene">' +
      '<img class="hh-base" src="' + A + 'base.png?v=5" alt="">' +
      '<span class="hh-ring"></span><span class="hh-ring r2"></span>' +
      '<img class="hh-e hh-cloud" src="' + A + 'cloud.png?v=5" alt="" style="left:12.172%;top:16.085%;width:24.345%;height:12.403%;--ed:1s">' +
      '<img class="hh-e hh-flag" src="' + A + 'flag.png?v=5" alt="" style="left:47.004%;top:18.992%;width:9.551%;height:8.333%;--ed:1.1s">' +
      '<img class="hh-e hh-plant" src="' + A + 'plant.png?v=5" alt="" style="left:4.869%;top:50.581%;width:23.783%;height:24.225%;--ed:0.5s">' +
      '<img class="hh-e hh-win" src="' + A + 'w0.png?v=5" alt="" style="left:20.974%;top:47.868%;width:5.805%;height:8.333%;--ed:0.2s;animation-delay:0s">' +
      '<img class="hh-e hh-win" src="' + A + 'w1.png?v=5" alt="" style="left:27.154%;top:47.868%;width:5.805%;height:8.333%;--ed:0.2s;animation-delay:1.4s">' +
      '<img class="hh-e hh-win" src="' + A + 'w2.png?v=5" alt="" style="left:61.798%;top:47.868%;width:5.805%;height:8.333%;--ed:0.2s;animation-delay:2.6s">' +
      '<img class="hh-e hh-win" src="' + A + 'w3.png?v=5" alt="" style="left:67.603%;top:47.868%;width:5.805%;height:7.946%;--ed:0.2s;animation-delay:0.7s">' +
      '<img class="hh-e hh-win" src="' + A + 'w4.png?v=5" alt="" style="left:27.154%;top:58.14%;width:5.618%;height:8.527%;--ed:0.2s;animation-delay:2.0s">' +
      '<img class="hh-e hh-win" src="' + A + 'w5.png?v=5" alt="" style="left:61.798%;top:58.14%;width:5.618%;height:8.527%;--ed:0.2s;animation-delay:3.2s">' +
      '<img class="hh-e hh-win" src="' + A + 'w6.png?v=5" alt="" style="left:20.787%;top:58.333%;width:5.993%;height:8.721%;--ed:0.2s;animation-delay:3.8s">' +
      '<img class="hh-e hh-card" src="' + A + 'card.png?v=5" alt="" style="left:64.794%;top:52.132%;width:26.779%;height:28.876%;--ed:0.7s">' +
      '<div class="hh-e hh-rob" style="left:27.903%;top:52.907%;width:38.577%;height:37.597%;--ed:.1s"><img src="' + A + 'rob.png?v=5" alt=""><span class="hh-eye" style="left:42.718%;top:43.299%;width:13.592%;height:10.309%"></span><span class="hh-eye" style="left:64.078%;top:43.299%;width:13.592%;height:10.309%"></span></div>' +
      '<img class="hh-e hh-bub" src="' + A + 'bub.png?v=5" alt="" style="left:62.36%;top:14.341%;width:26.592%;height:25.581%;--ed:0.9s">' +
      sp(88.2, 14.7, 15, 0) + sp(61.8, 13.6, 10, 1.1) + sp(92.7, 50.8, 12, 2.1) + sp(26.2, 58, 11, .6) + sp(43.4, 15.9, 9, 1.7) +
    '</div>';

  var R = '/assets/hh-re-';
  var ART_RE =
    '<div class="hh-art-scene">' +
      '<img class="hh-base" src="' + R + 'base.webp?v=5" alt="">' +
      '<span class="hh-ripple"></span><span class="hh-ripple r2"></span>' +
      '<img class="hh-e hh-tree hh-treeL" src="' + R + 'treeL.webp?v=5" alt="" style="left:6.216%;top:48.911%;width:19.324%;height:33.237%;--ed:0.3s">' +
      '<img class="hh-e hh-tree hh-treeR" src="' + R + 'treeR.webp?v=5" alt="" style="left:61.486%;top:54.862%;width:18.243%;height:27.141%;--ed:0.5s">' +
      '<img class="hh-e hh-lights" src="' + R + 'lightsT.webp?v=5" alt="" style="left:30.27%;top:39.332%;width:22.703%;height:22.642%;--ed:0.2s;animation-delay:0s">' +
      '<img class="hh-e hh-lights" src="' + R + 'lightsB.webp?v=5" alt="" style="left:28.378%;top:60.232%;width:31.757%;height:19.303%;--ed:0.2s;animation-delay:1.6s">' +
      '<div class="hh-e hh-recard hh-shine" style="left:54.865%;top:29.028%;width:36.622%;height:21.48%;--ed:.8s;--m:url(' + R + 'card.webp?v=5)"><img src="' + R + 'card.webp?v=5" alt=""></div>' +
      '<img class="hh-e hh-pin" src="' + R + 'pin.webp?v=5" alt="" style="left:69.324%;top:10.305%;width:14.595%;height:19.884%;--ed:1.1s">' +
      sp(87, 12, 14, 0) + sp(62, 17, 10, 1.1) + sp(93, 41, 11, 2.1) + sp(31, 34, 9, .6) + sp(8, 52, 10, 1.7) + sp(83, 70, 9, 2.6) +
    '</div>';

  var CS = '/assets/hh-cs-';
  var ART_CS =
    '<div class="hh-art-scene">' +
      '<img class="hh-base" src="' + CS + 'base.webp?v=6" alt="">' +
      '<span class="hh-cring"></span><span class="hh-cring r2"></span>' +
      '<img class="hh-e hh-keys" src="' + CS + 'keys.webp?v=6" alt="" style="left:30.827%;top:75.219%;width:51.504%;height:9.868%;--ed:.2s">' +
      '<div class="hh-e hh-screen hh-shine" style="left:16.917%;top:29.386%;width:58.083%;height:50.219%;--ed:.2s;--m:url(' + CS + 'smask.webp?v=6)"></div>' +
      '<img class="hh-e hh-cscard" src="' + CS + 'card.webp?v=6" alt="" style="left:7.519%;top:52.193%;width:21.429%;height:25.439%;--ed:.5s">' +
      '<div class="hh-e hh-csrob" style="left:26.316%;top:23.465%;width:42.293%;height:44.079%;--ed:.1s"><img src="' + CS + 'rob.webp?v=6" alt=""><span class="hh-eye" style="left:43.111%;top:45.771%;width:14.667%;height:12.935%"></span><span class="hh-eye" style="left:65.333%;top:45.771%;width:14.667%;height:13.433%"></span></div>' +
      '<div class="hh-e hh-csb1" style="left:53.008%;top:6.14%;width:26.692%;height:20.614%;--ed:.8s"><img src="' + CS + 'b1.webp?v=6" alt=""><span class="hh-dot" style="left:26.056%;top:35.106%;width:9.859%;height:14.894%;animation-delay:0.0s"></span><span class="hh-dot" style="left:45.775%;top:35.106%;width:9.155%;height:14.894%;animation-delay:0.18s"></span><span class="hh-dot" style="left:64.789%;top:35.106%;width:9.155%;height:14.894%;animation-delay:0.36s"></span></div>' +
      '<div class="hh-e hh-csb2" style="left:71.053%;top:36.842%;width:19.925%;height:24.561%;--ed:1.1s"><img src="' + CS + 'b2.webp?v=6" alt=""><svg class="hh-chk" viewBox="0 0 44 33" style="left:31.132%;top:25.893%;width:41.509%;height:29.464%"><path pathLength="100" d="M4 17 L14 29 L40 4" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      sp(82, 9, 14, 0) + sp(52, 8, 10, 1.1) + sp(93, 70, 11, 2.1) + sp(6, 36, 10, .6) + sp(30, 24, 9, 1.7) +
    '</div>';

  var IV = '/assets/hh-inv-';
  var ART_INV =
    '<div class="hh-art-scene">' +
      '<img class="hh-base" src="' + IV + 'base.webp?v=7" alt="">' +
      '<span class="hh-pring"></span><span class="hh-pring r2"></span>' +
      '<img class="hh-e hh-vplant" src="' + IV + 'plant.webp?v=7" alt="" style="left:4.111%;top:48.889%;width:15.889%;height:34.222%;--ed:0.3s;transform-origin:67.8% 69.3%">' +
      '<img class="hh-e hh-tile hh-t-mail" src="' + IV + 'mail.webp?v=7" alt="" style="left:13.333%;top:36.444%;width:15.778%;height:16.593%;--ed:0.5s;--bd:5.2s;--bdl:0s">' +
      '<img class="hh-e hh-tile hh-t-phone" src="' + IV + 'phone.webp?v=7" alt="" style="left:64.222%;top:12.889%;width:15.333%;height:18.963%;--ed:0.7s;--bd:4.6s;--bdl:.6s">' +
      '<img class="hh-e hh-tile hh-t-sms" src="' + IV + 'sms.webp?v=7" alt="" style="left:75.333%;top:30.667%;width:15.556%;height:17.926%;--ed:0.9s;--bd:5.6s;--bdl:1.1s">' +
      '<div class="hh-e hh-tile hh-calw" style="left:19.0%;top:12.889%;width:19.889%;height:22.37%;--ed:.4s;--bd:5s;--bdl:.3s"><img src="' + IV + 'cal.webp?v=7" alt=""><img class="hh-bell" src="' + IV + 'bell.webp?v=7" alt="" style="left:59.218%;top:43.709%;width:32.961%;height:42.384%"></div>' +
      '<div class="hh-e hh-tile hh-cardw hh-shine" style="left:69.778%;top:53.481%;width:20.444%;height:21.63%;--ed:1.1s;--bd:5.4s;--bdl:1.4s;--m:url(' + IV + 'card.webp?v=7)"><img src="' + IV + 'card.webp?v=7" alt=""></div>' +
      '<div class="hh-e hh-sheetw" style="left:37.222%;top:27.704%;width:31.889%;height:49.926%;--ed:.2s"><img src="' + IV + 'sheet.webp?v=7" alt=""><img class="hh-paid" src="' + IV + 'paid.webp?v=7" alt="" style="left:42.160%;top:77.151%;width:41.812%;height:16.617%"></div>' +
      '<div class="hh-e hh-vrob" style="left:15.111%;top:51.556%;width:27.889%;height:32.741%;--ed:.1s"><img src="' + IV + 'rob.webp?v=7" alt=""><span class="hh-ieye" style="left:43.825%;top:42.081%;width:19.124%;height:12.217%"></span><span class="hh-ieye" style="left:67.729%;top:39.367%;width:17.530%;height:14.027%"></span><span class="hh-eq" style="left:54.980%;top:61.991%;width:1.992%;height:3.620%;animation-delay:-0.00s;animation-duration:0.70s"></span><span class="hh-eq" style="left:58.566%;top:59.729%;width:1.992%;height:7.240%;animation-delay:-0.17s;animation-duration:0.79s"></span><span class="hh-eq" style="left:62.151%;top:58.371%;width:2.390%;height:9.050%;animation-delay:-0.34s;animation-duration:0.88s"></span><span class="hh-eq" style="left:65.737%;top:55.204%;width:2.789%;height:14.027%;animation-delay:-0.51s;animation-duration:0.70s"></span><span class="hh-eq" style="left:70.120%;top:57.919%;width:2.390%;height:8.145%;animation-delay:-0.68s;animation-duration:0.79s"></span><span class="hh-eq" style="left:74.104%;top:59.729%;width:1.992%;height:4.072%;animation-delay:-0.85s;animation-duration:0.88s"></span></div>' +
      sp(9, 12, 13, 0) + sp(47, 9, 10, 1.1) + sp(61, 24, 9, 1.6) + sp(94, 9, 12, .7) + sp(95, 56, 11, 2.1) + sp(6, 72, 10, 1.4) + sp(50, 93, 9, 2.4) +
    '</div>';

  var ARTS = [
    { idx: 3, html: ART, ratio: '534/516' },   // Admissions
    { idx: 0, html: ART_INV, ratio: '900/675' },   // Invoice & payment follow-up
    { idx: 2, html: ART_CS, ratio: '532/456' },   // Customer support
    { idx: 1, html: ART_RE, ratio: '740/689' }    // Real estate enquiry
  ];

  var tries = 0;
  function build(sec) {
    var grid = sec.firstElementChild; if (!grid) return;
    var col = grid.children[1]; var btns = grid.querySelectorAll('button.button');
    if (!col || btns.length < 1 || col.querySelector('.hh-inv')) return;
    col.classList.add('hh-invcol');
    var arts = ARTS.map(function (a) {
      var el = document.createElement('div'); el.className = 'hh-art'; el.setAttribute('aria-hidden', 'true');
      el.style.aspectRatio = a.ratio; el.innerHTML = a.html;   // static, trusted markup defined above
      grid.children[0].appendChild(el); return { idx: a.idx, el: el };
    });
    var boxes = FLOWS.map(function (f) {
      var box = document.createElement('div'); box.className = 'hh-inv'; box.setAttribute('aria-label', f.label);
      box.innerHTML = flow(f);        // static, trusted markup defined above
      col.appendChild(box); return box;
    });
    var cur = -1, visible = false;
    function currentIndex() { for (var i = 0; i < btns.length; i++) if (btns[i].className.indexOf('button--primary') > -1) return i; return -1; }
    function apply() {
      var any = cur > -1 && cur < boxes.length;
      sec.classList.toggle('hh-inv-on', any);
      arts.forEach(function (a) {
        var artOn = cur === a.idx;
        a.el.classList.toggle('hh-art-show', artOn);
        if (artOn && visible) { requestAnimationFrame(function () { requestAnimationFrame(function () { a.el.classList.add('hh-art-in'); }); }); }
        else { a.el.classList.remove('hh-art-in'); }
      });
      boxes.forEach(function (b, i) {
        var on = any && i === cur;
        b.classList.toggle('hh-act', on);
        if (on && visible) { requestAnimationFrame(function () { requestAnimationFrame(function () { b.classList.add('hh-in'); }); }); }
        else { b.classList.remove('hh-in'); }
      });
    }
    function check() { var i = currentIndex(); if (i !== cur) { cur = i; apply(); } }
    cur = currentIndex(); apply();
    var mo = new MutationObserver(check);
    btns.forEach(function (b) { mo.observe(b, { attributes: true, attributeFilter: ['class'] }); });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting !== visible) { visible = e.isIntersecting; apply(); } }); }, { threshold: 0.2 }).observe(col);
    } else { visible = true; apply(); }
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="workflows"]');
    if (sec) { var h = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; }); if (h || tries > 60) return build(sec); }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
