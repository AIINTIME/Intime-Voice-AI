/* FAQ section: adds a sticky introduction and contact card beside the page's own accordion, and opens the first question.
   The questions and answers themselves are the page's (React) accordion and are not touched. See hi-hello-faq.css. */
(function () {
  var AVATAR = '/assets/faq/talk-avatar.webp?v=1';
  var tries = 0;
  var ready = false, pendingEntry = null;

  // FAQ navigation always starts at the same frame, without interfering with normal page scrolling.
  window.hhFaqEnter = function (options) {
    options = options || {};
    if (!ready) { pendingEntry = options; return; }
    var sec = document.querySelector('section[data-track-view="faq"]');
    var acc = sec && sec.querySelector('[data-slot="accordion"]');
    if (!acc) return;
    sec.classList.add('hh-noanim');
    var triggers = acc.querySelectorAll('[data-slot="accordion-trigger"]');
    Array.prototype.forEach.call(triggers, function (trigger, i) {
      if (i > 0 && trigger.getAttribute('aria-expanded') === 'true') quietClick(trigger);
    });
    acc.__hhOpened = false;
    openFirst(sec, acc);
    setTimeout(function () { sec.classList.remove('hh-noanim'); }, 500);
    // Wait for React's accordion update and the fonts before measuring the destination.
    Promise.resolve(document.fonts && document.fonts.ready).then(function () {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (!sec.isConnected) return;
        var desktop = window.matchMedia('(min-width: 1100px)').matches;
        var gap = parseFloat(getComputedStyle(acc).scrollMarginTop) || 0;
        var target = desktop ? acc.getBoundingClientRect().top - gap : sec.getBoundingClientRect().top;
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: window.scrollY + target, behavior: options.instant || reduce ? 'instant' : 'smooth' });
      }); });
    });
  };

  function quietClick(trigger) {
    var item = trigger.getAttribute('data-track-item');
    if (item !== null) trigger.removeAttribute('data-track-item');
    trigger.click();
    if (item !== null) trigger.setAttribute('data-track-item', item);
  }

  function openFirst(sec, acc) {
    var first = acc.querySelector('[data-slot="accordion-trigger"]');
    if (!first || first.getAttribute('aria-expanded') === 'true' || acc.__hhOpened) return;
    acc.__hhOpened = true;
    // opening it for the visitor is not a click worth reporting: take the tracking attribute off for the moment of the click, and skip the animation
    sec.classList.add('hh-noanim');
    quietClick(first);
    setTimeout(function () { sec.classList.remove('hh-noanim'); }, 500);
  }

  function build(sec, acc) {
    sec.classList.add('hh-faq-new');
    var label = sec.querySelector('h2');
    if (label) label.setAttribute('aria-hidden', 'true'); // the page's "FAQs" heading is now the small label; the real heading is the one below
    // Keep React's original heading in place; group only our own elements for bounded sticky positioning.
    var left = document.createElement('div'); left.className = 'hh-faq-left';
    var frame = document.createElement('div'); frame.className = 'hh-faq-sticky';
    var eyebrow = document.createElement('p'); eyebrow.className = 'hh-faq-label';
    eyebrow.setAttribute('aria-hidden', 'true'); eyebrow.textContent = label ? label.textContent : 'FAQs';
    frame.appendChild(eyebrow);
    var h = document.createElement('h2');
    h.className = 'hh-faq-title'; h.innerHTML = 'Frequently Asked<br>Questions';
    frame.appendChild(h);
    var card = document.createElement('aside');
    card.className = 'hh-faq-card'; card.setAttribute('aria-label', 'Talk to our team');
    card.innerHTML = '<img class="hh-faq-avatar" src="' + AVATAR + '" alt="" width="100" height="100" loading="lazy" decoding="async">' +
      '<h3 class="hh-faq-card-t">Talk to Our Team</h3>' +
      '<p class="hh-faq-card-p">Still have questions? Book a <span style="white-space:nowrap">15-minute</span> call with our experts.</p>' +
      '<a class="hh-faq-cta" href="/contact-sales" data-track-item="book_a_free_call" data-track-detail="faq">Book a Free Call</a>';
    frame.appendChild(card);
    left.appendChild(frame);
    sec.insertBefore(left, acc);
  }

  function ensure() {
    var sec = document.querySelector('section[data-track-view="faq"]');
    var acc = sec && sec.querySelector('[data-slot="accordion"]');
    if (!acc || !acc.querySelector('[data-slot="accordion-trigger"]')) return false;
    if (!sec.querySelector('.hh-faq-card')) build(sec, acc);
    openFirst(sec, acc);
    return true;
  }

  function poll() {
    var sec = document.querySelector('section[data-track-view="faq"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if ((hydrated || tries > 60) && ensure()) {
        ready = true; watch();
        if (pendingEntry) { var entry = pendingEntry; pendingEntry = null; window.hhFaqEnter(entry); }
        return;
      }
    }
    if (++tries < 200) setTimeout(poll, 100);
  }

  // if the page's own code redraws the section, put the heading and card back
  function watch() {
    var pend = false;
    new MutationObserver(function () {
      if (pend) return; pend = true;
      requestAnimationFrame(function () { pend = false; var sec = document.querySelector('section[data-track-view="faq"]'); if (sec && !sec.querySelector('.hh-faq-card')) ensure(); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
