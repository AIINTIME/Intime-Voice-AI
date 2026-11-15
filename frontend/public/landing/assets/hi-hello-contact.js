/* Reference Contact Us card: serif headline, green line waves and one blue demo link. */
(function () {
  'use strict';
  var tries = 0;
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var icons = {
    headset: SVG + '<path d="M3 13v-1a9 9 0 0 1 18 0v1M21 17v2a3 3 0 0 1-3 3h-3"/><rect x="2" y="12" width="4" height="7" rx="2"/><rect x="18" y="12" width="4" height="7" rx="2"/><path d="M12 22h3"/></svg>',
    bolt: SVG + '<path d="m13 2-10 12h9l-1 8 10-12h-9l1-8Z"/></svg>',
    calendar: SVG + '<rect x="3" y="5" width="18" height="17" rx="2"/><path d="M16 2v6M8 2v6M3 11h18M8 15h2m4 0h2m-8 4h2m4 0h2"/></svg>'
  };
  var features = [
    { icon: 'headset', title: 'Expert guidance' },
    { icon: 'bolt', title: 'Live demo' },
    { icon: 'calendar', title: 'Rollout plan' }
  ];
  var ARROW = SVG + '<path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function build(sec) {
    var box = sec.firstElementChild;
    var heading = box && box.querySelector('h2');
    if (!heading) return false;
    if (box.querySelector('.hhc-features')) return true;
    var center = heading.parentNode;
    sec.classList.add('hhc');
    sec.setAttribute('aria-labelledby', 'hhc-title');
    box.classList.add('hhc-card');
    center.classList.add('hhc-heading');
    heading.id = 'hhc-title';
    heading.innerHTML = 'Get started now. <span class="hhc-accent">Deploy in <em>minutes.</em></span>';
    // Reuse the original heading and restore only our additions after a redraw.
    box.querySelectorAll('.hhc-eyebrow,.hhc-sub,.hhc-features,.hhc-btns').forEach(function (node) { node.remove(); });
    box.insertBefore(el('p', 'hhc-eyebrow', 'Contact us'), center);
    var sub = el('p', 'hhc-sub', 'Tell us what you want to automate. Let’s talk.');
    box.insertBefore(sub, center.nextSibling);
    var list = el('ul', 'hhc-features');
    list.setAttribute('aria-label', 'How we can help');
    list.innerHTML = features.map(function (feature) {
      return '<li class="hhc-feature"><span class="hhc-feature-icon">' + icons[feature.icon] + '</span><div class="hhc-feature-copy"><h3>' + feature.title + '</h3></div></li>';
    }).join('');
    box.insertBefore(list, sub.nextSibling);
    var row = el('div', 'hhc-btns');
    var button = el('a', 'hhc-btn', 'Request a demo');
    button.setAttribute('href', '/contact-sales');
    button.setAttribute('data-track-item', 'request_demo_cta');
    button.insertAdjacentHTML('beforeend', ARROW);
    row.appendChild(button);
    box.insertBefore(row, list.nextSibling);
    return true;
  }
  function ensure() {
    var sec = document.querySelector('section[data-track-view="bottom_cta"]');
    return sec && build(sec);
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="bottom_cta"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (key) { return key.indexOf('__react') === 0; });
      if ((hydrated || tries > 60) && ensure()) {
        new MutationObserver(ensure).observe(document.body, { childList: true, subtree: true });
        return;
      }
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
