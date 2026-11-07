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
      warm: true,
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
      sage: true,
      trig: { icon: 'headset', title: 'New Customer Support Request', sub: 'from chat / email / web form', fields: [['Channel', 'Any (Chat, Email, Web)']] },
      ai: { tabs: [['sms', 'Chat'], ['mail', 'Email'], ['call', 'Call']], action: 'Understand & Assist', msg: 'Hi {{customer_name}}, how can I help you today? I can assist with your order, account, refund, or technical issue.' },
      cond: { title: 'Issue Classification', rows: [['if', 'intent', 'equals', 'Common Issue', 'good'], ['Else', 'intent', 'equals', 'Complex Issue', 'warn']] },
      tags: ['IF COMMON ISSUE', 'IF COMPLEX ISSUE'],
      br: [
        { head: 'Auto Resolve', big: 'circ', title: 'Resolve Automatically', sub: 'Provide instant solution', kind: 'g', items: [['ok', 'Fetch relevant information (FAQ, order, account, etc.)'], ['ok', 'Share step-by-step resolution'], ['ok', 'Confirm if the issue is resolved'], ['ok', 'Close the ticket']] },
        { head: 'Escalate to Human', big: 'usersBig', title: 'Create Support Ticket', sub: 'Handoff to the right team', kind: 'm', items: [['ticket', 'Create and assign a ticket (e.g., Billing / Technical / Account)'], ['users', 'Add conversation summary'], ['bellO', 'Notify the support team'], ['clock', 'Follow up until resolution']] }
      ] },
    { label: 'Admissions workflow',
      orange: true,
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
  var AR = '/assets/hh-adm-';
  // "Admissions": the supplied illustration, cut into layers (assets/hh-adm-ref-*.webp) so every element moves on its own:
  // the cap bobs, the flag waves, the tiles float, the voice pill plays, signal runs along the waves, rings radiate from
  // the arch and the nodes on the orbit pulse. The pale background of the picture is transparent, so it blends into the page.
  var ART =
    '<div class="hh-art-scene">' +
      '<span class="hh-rring" style="left:49.742%;top:42.323%;width:46%"></span><span class="hh-rring r2" style="left:49.742%;top:42.323%;width:46%"></span>' +
      '<img class="hh-e hh-csbase" src="' + AR + 'ref-base.webp?v=2" alt="" style="inset:0;width:100%;height:100%;--ed:0s">' +
      '<div class="hh-e hh-rw hh-wshine hh-wl" style="left:6.718%;top:45.571%;width:17.829%;height:19.587%;--ed:.3s;--m:url(' + AR + 'ref-waveL.webp?v=2)"><img src="' + AR + 'ref-waveL.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-wshine hh-wr" style="left:69.444%;top:27.362%;width:22.287%;height:25.984%;--ed:.4s;--m:url(' + AR + 'ref-waveR.webp?v=2)"><img src="' + AR + 'ref-waveR.webp?v=2" alt=""></div>' +
      '<i class="hh-rdot" style="left:50.129%;top:7.185%;width:1.292%;aspect-ratio:1;animation-delay:0.0s"></i>' +
      '<i class="hh-rdot hh-hollow" style="left:31.331%;top:23.524%;width:1.421%;aspect-ratio:1;animation-delay:0.6s"></i>' +
      '<i class="hh-rdot hh-hollow" style="left:74.548%;top:37.697%;width:1.292%;aspect-ratio:1;animation-delay:1.2s"></i>' +
      '<i class="hh-rdot" style="left:23.773%;top:72.539%;width:1.163%;aspect-ratio:1;animation-delay:1.8s"></i>' +
      '<i class="hh-rdot" style="left:49.742%;top:93.602%;width:1.163%;aspect-ratio:1;animation-delay:2.4s"></i>' +
      '<div class="hh-e hh-rw hh-flagw" style="left:48.966%;top:50.689%;width:3.488%;height:3.445%;--ed:.9s;--fo:11.111%"><img src="' + AR + 'ref-flag.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:43.863%;top:32.776%;width:12.145%;height:11.22%;--ed:.5s;--bd:4.4s;--bdl:.1s"><img src="' + AR + 'ref-cap.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:24.354%;top:43.602%;width:15.31%;height:23.327%;--ed:.6s;--bd:5s;--bdl:.2s"><img src="' + AR + 'ref-person.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:64.341%;top:14.075%;width:20.22%;height:15.354%;--ed:.8s;--bd:4.6s;--bdl:.7s"><img src="' + AR + 'ref-pill.webp?v=2" alt="">' +
        '<i class="hh-vb" style="left:25.879%;top:45.833%;width:2.236%;height:8.333%;animation-duration:0.70s;animation-delay:-0.00s"></i>' +
        '<i class="hh-vb" style="left:32.268%;top:43.91%;width:2.236%;height:11.538%;animation-duration:1.14s;animation-delay:-0.13s"></i>' +
        '<i class="hh-vb" style="left:38.658%;top:38.141%;width:2.236%;height:23.718%;animation-duration:0.92s;animation-delay:-0.26s"></i>' +
        '<i class="hh-vb" style="left:44.409%;top:43.269%;width:2.236%;height:13.462%;animation-duration:0.70s;animation-delay:-0.39s"></i>' +
        '<i class="hh-vb" style="left:48.722%;top:38.141%;width:2.236%;height:23.077%;animation-duration:1.14s;animation-delay:-0.52s"></i>' +
        '<i class="hh-vb" style="left:54.633%;top:28.526%;width:2.236%;height:42.949%;animation-duration:0.92s;animation-delay:-0.65s"></i>' +
        '<i class="hh-vb" style="left:62.3%;top:38.782%;width:2.236%;height:22.436%;animation-duration:0.70s;animation-delay:-0.78s"></i>' +
        '<i class="hh-vb" style="left:69.01%;top:44.551%;width:2.236%;height:10.897%;animation-duration:1.14s;animation-delay:-0.91s"></i>' +
        '<i class="hh-vb" style="left:75.559%;top:45.833%;width:2.236%;height:8.333%;animation-duration:0.92s;animation-delay:-1.04s"></i>' +
        '</div>' +
      '<div class="hh-e hh-rw hh-tile hh-shine" style="left:57.429%;top:49.016%;width:21.77%;height:29.134%;--ed:1s;--bd:5.4s;--bdl:1.2s;--m:url(' + AR + 'ref-card.webp?v=2)"><img src="' + AR + 'ref-card.webp?v=2" alt=""></div>' +
    '</div>';

  var R = '/assets/hh-re-';
  // "Real estate": the supplied illustration, cut into layers (assets/hh-re-ref-*.webp) so every element moves on its own: the
  // tiles float, the voice bars play, the chart bars grow, the pin bobs, the text types, the tree sways, signal runs along
  // the dotted waves, rings radiate from the house and the nodes pulse. The cream background is transparent (blends in).
  var RR = '/assets/hh-re-';
  var ART_RE =
    '<div class="hh-art-scene">' +
      '<span class="hh-rring" style="left:50.576%;top:55.611%;width:46%"></span><span class="hh-rring r2" style="left:50.576%;top:55.611%;width:46%"></span>' +
      '<img class="hh-e hh-csbase" src="' + RR + 'ref-base.webp?v=2" alt="" style="inset:0;width:100%;height:100%;--ed:0s">' +
      '<div class="hh-e hh-rw hh-wshine hh-wl" style="left:3.009%;top:47.766%;width:31.114%;height:26.713%;--ed:.3s;--m:url(' + RR + 'ref-waveL.webp?v=2)"><img src="' + RR + 'ref-waveL.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-wshine hh-wr" style="left:62.548%;top:27.011%;width:34.635%;height:27.309%;--ed:.4s;--m:url(' + RR + 'ref-waveR.webp?v=2)"><img src="' + RR + 'ref-waveR.webp?v=2" alt=""></div>' +
      '<i class="hh-rdot" style="left:50.448%;top:13.406%;width:1.28%;aspect-ratio:1;animation-delay:0.0s"></i>' +
      '<i class="hh-rdot hh-hollow" style="left:35.083%;top:22.145%;width:1.536%;aspect-ratio:1;animation-delay:0.5s"></i>' +
      '<i class="hh-rdot hh-hollow" style="left:72.151%;top:46.077%;width:1.408%;aspect-ratio:1;animation-delay:0.9s"></i>' +
      '<i class="hh-rdot" style="left:46.479%;top:85.501%;width:1.28%;aspect-ratio:1;animation-delay:1.4s"></i>' +
      '<i class="hh-rdot" style="left:11.14%;top:48.461%;width:0.832%;aspect-ratio:1;animation-delay:1.8s"></i>' +
      '<i class="hh-rdot" style="left:14.02%;top:56.207%;width:0.832%;aspect-ratio:1;animation-delay:2.2s"></i>' +
      '<i class="hh-rdot" style="left:20.102%;top:60.079%;width:0.896%;aspect-ratio:1;animation-delay:2.7s"></i>' +
      '<i class="hh-rdot" style="left:6.722%;top:70.606%;width:0.832%;aspect-ratio:1;animation-delay:3.1s"></i>' +
      '<i class="hh-rdot" style="left:88.54%;top:28.699%;width:0.832%;aspect-ratio:1;animation-delay:3.6s"></i>' +
      '<i class="hh-rdot" style="left:94.878%;top:37.835%;width:0.896%;aspect-ratio:1;animation-delay:4.0s"></i>' +
      '<i class="hh-rdot" style="left:79.065%;top:45.482%;width:0.832%;aspect-ratio:1;animation-delay:4.5s"></i>' +
      '<div class="hh-e hh-rw hh-tsway" style="left:58.963%;top:52.234%;width:8.003%;height:18.868%;--ed:.5s;--to:51.2%"><img src="' + RR + 'ref-tree.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:21.895%;top:32.572%;width:12.868%;height:20.06%;--ed:.6s;--bd:5s;--bdl:.2s"><img src="' + RR + 'ref-voice.webp?v=2" alt="">' +
        '<i class="hh-vb" style="left:27.612%;top:43.317%;width:3.98%;height:13.861%;animation-duration:0.70s;animation-delay:-0.00s"></i>' +
        '<i class="hh-vb" style="left:37.562%;top:35.891%;width:3.98%;height:28.713%;animation-duration:1.09s;animation-delay:-0.17s"></i>' +
        '<i class="hh-vb" style="left:47.761%;top:26.98%;width:3.98%;height:47.03%;animation-duration:0.83s;animation-delay:-0.34s"></i>' +
        '<i class="hh-vb" style="left:57.214%;top:35.891%;width:3.98%;height:28.713%;animation-duration:1.22s;animation-delay:-0.51s"></i>' +
        '<i class="hh-vb" style="left:67.164%;top:43.317%;width:3.98%;height:13.861%;animation-duration:0.96s;animation-delay:-0.68s"></i>' +
        '</div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:57.17%;top:22.642%;width:21.127%;height:16.485%;--ed:.8s;--bd:4.8s;--bdl:.7s"><img src="' + RR + 'ref-card.webp?v=2" alt="">' +
        '<i class="hh-tline" style="left:37.576%;top:33.133%;width:45.758%;height:3.614%;animation-delay:0.00s"></i>' +
        '<i class="hh-tline" style="left:37.576%;top:48.795%;width:43.03%;height:3.012%;animation-delay:0.35s"></i>' +
        '<i class="hh-tline" style="left:37.576%;top:63.253%;width:25.758%;height:3.012%;animation-delay:0.70s"></i>' +
        '</div>' +
      '<div class="hh-e hh-rw hh-rpin" style="left:59.859%;top:26.912%;width:3.905%;height:7.646%;--ed:1s"><img src="' + RR + 'ref-pin.webp?v=2" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:65.237%;top:59.384%;width:11.908%;height:18.57%;--ed:1.1s;--bd:5.4s;--bdl:1.3s"><img src="' + RR + 'ref-chart.webp?v=2" alt="">' +
        '<i class="hh-cb" style="left:26.613%;top:54.011%;width:11.828%;height:18.182%;animation-delay:-0.00s"></i>' +
        '<i class="hh-cb" style="left:44.086%;top:42.246%;width:11.828%;height:29.947%;animation-delay:-0.55s"></i>' +
        '<i class="hh-cb" style="left:62.097%;top:28.877%;width:11.828%;height:43.316%;animation-delay:-1.10s"></i>' +
        '</div>' +
    '</div>';

  var CS = '/assets/hh-cs-';
  // "Customer support": the supplied illustration, cut into layers (assets/hh-cs-ref-*.webp) so every element moves on its
  // own: laptop and tiles float, the chat bubbles type live, signal runs along the waves, a ring pulses from the headset and
  // the nodes on the orbit pulse. The pale background of the picture is transparent, so it blends into the page.
  var ART_CS =
    '<div class="hh-art-scene">' +
      '<span class="hh-rring" style="left:49.225%;top:47.244%"></span><span class="hh-rring r2" style="left:49.225%;top:47.244%"></span>' +
      '<img class="hh-e hh-csbase" src="' + CS + 'ref-base.webp?v=1" alt="" style="inset:0;width:100%;height:100%;--ed:0s">' +
      '<div class="hh-e hh-rw hh-wshine hh-wl" style="left:2.584%;top:35.925%;width:31.266%;height:37.795%;--ed:.3s;--m:url(' + CS + 'ref-waveL.webp?v=1)"><img src="' + CS + 'ref-waveL.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-wshine hh-wr" style="left:64.147%;top:19.882%;width:32.494%;height:30.61%;--ed:.4s;--m:url(' + CS + 'ref-waveR.webp?v=1)"><img src="' + CS + 'ref-waveR.webp?v=1" alt=""></div>' +
      '<i class="hh-rdot" style="left:51.227%;top:11.811%;width:0.969%;aspect-ratio:1;animation-delay:0.0s"></i>' +
      '<i class="hh-rdot" style="left:33.463%;top:22.047%;width:0.969%;aspect-ratio:1;animation-delay:0.6s"></i>' +
      '<i class="hh-rdot" style="left:71.253%;top:39.173%;width:0.969%;aspect-ratio:1;animation-delay:1.2s"></i>' +
      '<i class="hh-rdot" style="left:47.351%;top:83.268%;width:0.969%;aspect-ratio:1;animation-delay:1.8s"></i>' +
      '<i class="hh-rdot" style="left:21.318%;top:74.213%;width:0.711%;aspect-ratio:1;animation-delay:2.4s"></i>' +
      '<div class="hh-e hh-rw hh-sheetw hh-shine" style="left:29.522%;top:29.724%;width:45.672%;height:45.177%;--ed:.2s;--m:url(' + CS + 'ref-laptop.webp?v=1)"><img src="' + CS + 'ref-laptop.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:26.55%;top:54.331%;width:12.08%;height:18.209%;--ed:.6s;--bd:5s;--bdl:.2s"><img src="' + CS + 'ref-person.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:56.977%;top:19.882%;width:13.243%;height:15.157%;--ed:.8s;--bd:4.6s;--bdl:.7s"><img src="' + CS + 'ref-b1.webp?v=1" alt="">' +
        '<i class="hh-tdot" style="left:27.024%;top:40%;width:10.244%;aspect-ratio:1;animation-delay:0.00s"></i>' +
        '<i class="hh-tdot" style="left:45.561%;top:39.87%;width:10.244%;aspect-ratio:1;animation-delay:0.18s"></i>' +
        '<i class="hh-tdot" style="left:64%;top:39.87%;width:10.244%;aspect-ratio:1;animation-delay:0.36s"></i>' +
        '</div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:63.437%;top:41.732%;width:17.119%;height:18.898%;--ed:1s;--bd:5.4s;--bdl:1.2s"><img src="' + CS + 'ref-b2.webp?v=1" alt="">' +
        '<i class="hh-tline" style="left:19.208%;top:27.24%;width:57.358%;height:4.688%;animation-delay:0.00s"></i>' +
        '<i class="hh-tline" style="left:19.925%;top:41.406%;width:49.811%;height:4.167%;animation-delay:0.35s"></i>' +
        '<i class="hh-tline" style="left:19.925%;top:54.479%;width:29.811%;height:4.167%;animation-delay:0.70s"></i>' +
        '</div>' +
    '</div>';

  var IV = '/assets/hh-inv-';
  // "Invoice & payment follow-up": the supplied illustration, cut into layers (assets/hh-inv-ref-*.webp) so every element
  // moves on its own: the tiles float, the invoice sways, "Paid" pulses, the voice bars play, rings radiate from the invoice
  // and the nodes on the orbit pulse. The cream background of the picture is transparent, so it blends into the page.
  var ART_INV =
    '<div class="hh-art-scene">' +
      '<span class="hh-rring" style="left:49.018%;top:53.8%"></span><span class="hh-rring r2" style="left:49.018%;top:53.8%"></span>' +
      '<img class="hh-e" src="' + IV + 'ref-base.webp?v=1" alt="" style="inset:0;width:100%;height:100%;--ed:0s">' +
      '<i class="hh-rdot" style="left:34.724%;top:7.2%;width:1.472%;aspect-ratio:1;animation-delay:0.0s"></i>' +
      '<i class="hh-rdot" style="left:26.258%;top:50.2%;width:0.982%;aspect-ratio:1;animation-delay:0.6s"></i>' +
      '<i class="hh-rdot" style="left:79.755%;top:81.2%;width:1.718%;aspect-ratio:1;animation-delay:1.2s"></i>' +
      '<i class="hh-rdot" style="left:26.871%;top:94.8%;width:1.718%;aspect-ratio:1;animation-delay:1.8s"></i>' +
      '<div class="hh-e hh-rw hh-tile hh-shine" style="left:8.344%;top:8%;width:15.215%;height:26%;--ed:.4s;--bd:5s;--bdl:.3s;--m:url(' + IV + 'ref-cal.webp?v=1)"><img src="' + IV + 'ref-cal.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:2.577%;top:53.6%;width:14.11%;height:26%;--ed:.5s;--bd:5.2s;--bdl:0s"><img src="' + IV + 'ref-mail.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-tile" style="left:75.828%;top:7.4%;width:13.988%;height:22%;--ed:.7s;--bd:4.6s;--bdl:.6s"><img src="' + IV + 'ref-voice.webp?v=1" alt="">' +
        '<i class="hh-vb" style="left:33.772%;top:41.818%;width:4.386%;height:10.909%;animation-duration:0.70s;animation-delay:-0.00s"></i>' +
        '<i class="hh-vb" style="left:42.105%;top:35.455%;width:4.386%;height:23.636%;animation-duration:1.09s;animation-delay:-0.15s"></i>' +
        '<i class="hh-vb" style="left:50.439%;top:27.273%;width:4.386%;height:40%;animation-duration:0.83s;animation-delay:-0.30s"></i>' +
        '<i class="hh-vb" style="left:59.211%;top:35.455%;width:4.386%;height:23.636%;animation-duration:1.22s;animation-delay:-0.45s"></i>' +
        '<i class="hh-vb" style="left:68.86%;top:41.364%;width:4.386%;height:11.818%;animation-duration:0.96s;animation-delay:-0.60s"></i>' +
        '</div>' +
      '<div class="hh-e hh-rw hh-tile hh-shine" style="left:79.018%;top:46.4%;width:17.791%;height:24.8%;--ed:1.1s;--bd:5.4s;--bdl:1.4s;--m:url(' + IV + 'ref-card.webp?v=1)"><img src="' + IV + 'ref-card.webp?v=1" alt=""></div>' +
      '<div class="hh-e hh-rw hh-sheetw" style="left:24.417%;top:15.8%;width:49.202%;height:76%;--ed:.2s"><img src="' + IV + 'ref-sheet.webp?v=1" alt="">' +
        '<img class="hh-rpaid" src="' + IV + 'ref-paid.webp?v=1" alt="" style="left:44.14%;top:68.947%;width:34.414%;height:16.053%"></div>' +
    '</div>';

  var ARTS = [
    { idx: 3, html: ART, ratio: '1548/1016', cls: 'hh-art-adm' },   // Admissions
    { idx: 0, html: ART_INV, ratio: '815/500', cls: 'hh-art-inv' },   // Invoice & payment follow-up
    { idx: 2, html: ART_CS, ratio: '1548/1016', cls: 'hh-art-cs' },   // Customer support
    { idx: 1, html: ART_RE, ratio: '1562/1007', cls: 'hh-art-re' }    // Real estate enquiry
  ];

  var tries = 0;
  function build(sec) {
    var grid = sec.firstElementChild; if (!grid) return;
    var col = grid.children[1]; var btns = grid.querySelectorAll('button.button');
    if (!col || btns.length < 1 || col.querySelector('.hh-inv')) return;
    col.classList.add('hh-invcol');
    var arts = ARTS.map(function (a) {
      var el = document.createElement('div'); el.className = 'hh-art' + (a.cls ? ' ' + a.cls : ''); el.setAttribute('aria-hidden', 'true');
      el.style.aspectRatio = a.ratio; el.innerHTML = a.html;   // static, trusted markup defined above
      grid.children[0].appendChild(el); return { idx: a.idx, el: el };
    });
    var boxes = FLOWS.map(function (f) {
      var box = document.createElement('div'); box.className = 'hh-inv' + (f.warm ? ' hh-warm' : '') + (f.sage ? ' hh-sage' : '') + (f.orange ? ' hh-orange' : ''); box.setAttribute('aria-label', f.label);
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
    // "Customer support" is the first option in the row (see the stylesheet), so it is also the one selected when the page loads.
    // Clicked after the observer above is attached, so the flow and artwork follow the selection.
    var firstOption = null; btns.forEach(function (b) { if (/Customer support/.test(b.textContent)) firstOption = b; });
    if (firstOption && firstOption.className.indexOf('button--primary') < 0) firstOption.click();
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
