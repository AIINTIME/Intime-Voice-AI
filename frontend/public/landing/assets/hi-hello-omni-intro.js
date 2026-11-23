/* Adds the "OMNICHANNEL CUSTOMER ENGAGEMENT" heading + text directly below the Workflows section. */
(function () {
  var tries = 0;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  function build(sec) {
    if (document.querySelector('.hh-omni-intro')) return;
    var box = el('div', 'hh-omni-intro');

    var eyebrow = el('div', 'hh-omni-eyebrow');
    var icon = el('span', 'hh-omni-eyebrow-icon');
    icon.setAttribute('aria-hidden', 'true');
    eyebrow.appendChild(icon);
    eyebrow.appendChild(el('h2', '', 'Omnichannel customer engagement'));
    eyebrow.lastChild.style.cssText = 'font:inherit;margin:0;text-transform:inherit;color:inherit';
    box.appendChild(eyebrow);

    var h = el('p', 'hh-omni-h');
    h.setAttribute('role', 'heading');
    h.setAttribute('aria-level', '3');
    h.appendChild(document.createTextNode('Meet customers '));
    h.appendChild(el('span', 'hh-omni-blue', 'where they already are.'));
    box.appendChild(h);

    box.appendChild(el('p', 'hh-omni-p', 'Start with a voice call, continue over an approved messaging channel or serve customers through your website. Use a connected view of the customer when identity and consent allow it.'));

    sec.parentNode.insertBefore(box, sec.nextSibling);

    if (!('IntersectionObserver' in window)) { box.classList.add('hh-show'); return; }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) box.classList.add('hh-show'); else if (e.boundingClientRect.top > 0) box.classList.remove('hh-show'); });
    }, { threshold: 0.2 }).observe(box);
  }

  function poll() {
    var sec = document.querySelector('section[data-track-view="workflows"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();

/* "One agent. Every channel." banner: the four channel icons drive a rotating heading + description. */
(function () {
  var tries = 0;
  var ITEMS = [
    { icon: 0, img: ['/assets/hi-hello-voice-calls.png',1827,861,'Hi & Hello dashboard listing AI voice conversations, next to a phone showing a live AI voice call'], label: 'AI voice calls', title: 'AI voice calls', text: 'Inbound support, outbound reminders, lead qualification, appointment booking and warm human handoff, all in natural, multilingual conversations.' },
    { icon: 2, img: ['/assets/hi-hello-whatsapp.png',1536,1024,'WhatsApp Business chat with Hi & Hello next to a live voice call screen'], label: 'WhatsApp Business', title: 'WhatsApp Business', text: 'Approved messaging, service conversations, follow-ups and business workflows through supported official APIs, with opt-ins and approved templates where required.' },
    { icon: 3, img: ['/assets/hi-hello-website-app.png',1536,1024,'Website with a Chat or talk with our AI widget next to a phone showing a live AI voice call'], label: 'Website and app', title: 'Website and app', text: 'Chat and embedded voice experiences with knowledge, context and permitted task execution, so customers get help right where they browse.' },
    { icon: 1, img: ['/assets/hi-hello-meta-channels.png',1536,1024,'WhatsApp, Instagram and Messenger conversations around a Meta logo on a glowing stage'], label: 'Meta & other channels', title: 'Meta & other channels', text: 'Extend workflows to supported Instagram, Messenger and other channels as integrations are enabled, so the same agent can follow customers across channels.' }
  ]; // icon = index of the icon in the page's DOM order (mic, message, WhatsApp, globe)
  var INTERVAL = 4500;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  function build(sec) {
    if (sec.querySelector('.hh-ch')) return;
    var row = sec.querySelector('.flex.gap-3');
    var col = row && row.parentNode;
    var card = col && col.parentNode;
    if (!row || !col) return;
    var spans = row.querySelectorAll(':scope > span');
    if (spans.length < 4) return;

    var panel = el('div', 'hh-ch');
    var remark = el('p', 'hh-ch-remark', 'Availability depends on approved channel APIs and access.');
    var panes = ITEMS.map(function (it, i) {
      var d = el('div', 'hh-ch-pane');
      d.appendChild(el('h2', 'hh-ch-title', it.title));
      d.appendChild(el('p', 'hh-ch-text', it.text));
      panel.appendChild(d);
      return d;
    });
    col.appendChild(panel);
    // remark sits beside the text column (absolute at the card's bottom-left on desktop; needs the card, not the z-10 column, as its positioned parent)
    if (card) card.insertBefore(remark, col.nextSibling); else col.appendChild(remark);
    sec.classList.add('hh-ch-on');

    // tabs with an image show it in place of the two phone mockups
    var heroes = ITEMS.map(function (it, k) {
      if (!it.img) return null;
      var h = document.createElement('img');
      h.className = 'hh-ch-hero';
      h.setAttribute('data-tab', String(k));
      h.src = it.img[0]; h.width = it.img[1]; h.height = it.img[2]; h.alt = it.img[3];
      if (card) card.appendChild(h);
      return h;
    });

    var btns = ITEMS.map(function (it) {
      var b = spans[it.icon];
      b.classList.add('hh-ch-btn');
      b.removeAttribute('aria-hidden');
      b.setAttribute('role', 'button');
      b.setAttribute('tabindex', '0');
      b.setAttribute('aria-label', it.label);
      return b;
    });

    var cur = -1, timer = null, paused = false, visible = true;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show(i) {
      cur = i;
      sec.setAttribute('data-hh-tab', String(i));
      sec.classList.toggle('hh-has-img', !!heroes[i]);
      heroes.forEach(function (h, k) { if (h) h.classList.toggle('hh-on', k === i); });
      panes.forEach(function (p, k) { p.classList.toggle('hh-on', k === i); p.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      btns.forEach(function (b, k) { b.classList.toggle('hh-active', k === i); b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
    }
    function schedule() {
      clearInterval(timer);
      if (reduce) return;
      timer = setInterval(function () { if (!paused && visible) show((cur + 1) % ITEMS.length); }, INTERVAL);
    }
    btns.forEach(function (b, k) {
      b.addEventListener('click', function () { show(k); schedule(); });
      b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(k); schedule(); } });
    });
    (card || sec).addEventListener('mouseenter', function () { paused = true; });
    (card || sec).addEventListener('mouseleave', function () { paused = false; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { threshold: 0.3 }).observe(sec);
    }
    show(0);
    schedule();
  }

  function poll() {
    var sec = document.querySelector('section[data-track-view="omnichannel_banner"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
