/* Bottom CTA -> simple blue "Contact us" card: heading + two buttons (Contact us / Request a demo). */
(function () {
  var tries = 0;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function build(sec) {
    if (sec.classList.contains('hhc')) return;
    var box = sec.firstElementChild;
    if (!box) return;
    var center = box.firstElementChild;
    sec.classList.add('hhc');

    box.insertBefore(el('p', 'hhc-eyebrow', 'Contact us'), center);
    var sub = el('p', 'hhc-sub', 'Tell us what you want to automate. Talk to the team or request a live demonstration.');
    box.insertBefore(sub, center.nextSibling);

    var row = el('div', 'hhc-btns');
    var a = el('a', 'hhc-btn hhc-primary'); a.href = '/contact'; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('data-track-item', 'contact_us_cta');
    a.appendChild(document.createTextNode('Contact us')); a.insertAdjacentHTML('beforeend', ARROW);
    var b = el('a', 'hhc-btn hhc-ghost'); b.href = '/book-a-demo'; b.target = '_blank'; b.rel = 'noopener noreferrer';
    b.setAttribute('data-track-item', 'request_demo_cta');
    b.appendChild(document.createTextNode('Request a demo')); b.insertAdjacentHTML('beforeend', ARROW);
    row.appendChild(a); row.appendChild(b);
    box.insertBefore(row, sub.nextSibling);

    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function reveal() { sec.classList.add('hhc-in'); }
    if (reduce || !('IntersectionObserver' in window)) { reveal(); return; }
    var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { reveal(); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(sec);
  }

  function poll() {
    var sec = document.querySelector('section[data-track-view="bottom_cta"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
