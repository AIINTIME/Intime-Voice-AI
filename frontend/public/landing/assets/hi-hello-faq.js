/* FAQ: split the accordion into two columns (first half left, second half right). Collapses to one column on small screens. */
(function () {
  var tries = 0;
  function build(sec) {
    var acc = sec.querySelector('[data-slot="accordion"]');
    if (!acc || acc.querySelector('.hh-faq-col')) return;
    var items = Array.prototype.filter.call(acc.children, function (n) { return n.getAttribute && n.getAttribute('data-slot') === 'accordion-item'; });
    if (items.length < 2) return;
    var half = Math.ceil(items.length / 2);
    var a = document.createElement('div'), b = document.createElement('div');
    a.className = 'hh-faq-col'; b.className = 'hh-faq-col';
    items.forEach(function (it, i) { (i < half ? a : b).appendChild(it); });
    acc.appendChild(a); acc.appendChild(b);
    acc.classList.add('hh-faq-2');
    sec.classList.add('hh-faq-wide');
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="faq"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
