/* Adds the intro headline + paragraph at the top of the "MORE THAN A VOICE AGENT" section. */
(function () {
  var tries = 0;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  // keep the right-hand phone card as tall as the left list (first row top -> last row bottom)
  function fitCard(sec) {
    var card = sec.querySelector('[class*="min-h-[670px]"]');
    var tabs = sec.querySelector('[data-slot="tabs"]');
    if (!card || !tabs) return;
    var items = tabs.querySelectorAll('.accordion__item');
    if (!items.length) return;
    function measure() {
      if (window.innerWidth < 1024) return;
      var H = Math.round(items[items.length - 1].getBoundingClientRect().bottom - card.getBoundingClientRect().top);
      if (H < 300) return;
      sec.style.setProperty('--hh-card-h', H + 'px');
      sec.style.setProperty('--hh-card-k', Math.min(1, (H - 48) / 620).toFixed(4));
    }
    measure();
    if (window.ResizeObserver) { var ro = new ResizeObserver(measure); ro.observe(tabs); }
    window.addEventListener('resize', measure);
    [300, 1000, 2500].forEach(function (ms) { setTimeout(measure, ms); });
  }
  function build(sec) {
    if (sec.querySelector('.hh-uc-intro')) return;
    var box = el('div', 'hh-uc-intro');
    var h = el('h2', 'hh-uc-intro-h');
    h.appendChild(document.createTextNode('Your customers speak. Your systems hold the answers. '));
    h.appendChild(el('span', 'hh-uc-blue', 'Hi & Hello connects the two.'));
    box.appendChild(h);
    box.appendChild(el('p', 'hh-uc-intro-p', 'An AI Interaction OS unifies conversations, approved company knowledge and authorized actions. The same platform can power a simple appointment assistant or a connected AI employee working with your ERP and CRM.'));
    sec.insertBefore(box, sec.firstChild);
    fitCard(sec);
    function size() { sec.style.setProperty('--hh-uc-h', box.offsetHeight + 'px'); }
    size();
    if (window.ResizeObserver) new ResizeObserver(size).observe(box);
    window.addEventListener('resize', size);
    if (!('IntersectionObserver' in window)) { box.classList.add('hh-show'); return; }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) box.classList.add('hh-show'); else if (e.boundingClientRect.top > 0) box.classList.remove('hh-show'); });
    }, { threshold: 0.2 }).observe(box);
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="use_cases"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
