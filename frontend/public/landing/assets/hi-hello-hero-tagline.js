/* Hero additions: the rings' navbar marker, a pill above the headline ("AI Interaction & Execution OS") and a tagline between the headline and the
   subtitle ("A Human-AI Interaction & Execution OS for Any Business."). The headline block belongs to the page's own code,
   so these are added once that code has started (putting them in the static HTML would clash with it), and put back if
   the page ever redraws the block. The stylesheet keeps their room free until they exist, so nothing below them jumps.
   To change the wording, edit PILL / LINE_1 / LINE_2 / HIGHLIGHT. */
(function () {
  var PILL = 'AI Interaction & Execution OS';
  var LINE_1 = 'A Human-AI Interaction & Execution OS';
  var LINE_2 = 'for ';
  var HIGHLIGHT = 'Any Business';   // shown in blue; the full stop after it stays plain
  var tries = 0, readds = 0, watching = false;

  function owned(el) { return !!el && Object.keys(el).some(function (k) { return k.indexOf('__react') === 0; }); }

  function makePill() {
    var p = document.createElement('p');
    p.className = 'hh-pill'; p.setAttribute('data-hh-pill', '');
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('fill', 'currentColor');
    [[2.5, 9, 2.2, 6], [6.6, 5.5, 2.2, 13], [10.9, 2.5, 2.2, 19], [15.2, 6.5, 2.2, 11], [19.3, 9.5, 2.2, 5]].forEach(function (b) {
      var r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', b[0]); r.setAttribute('y', b[1]); r.setAttribute('width', b[2]); r.setAttribute('height', b[3]); r.setAttribute('rx', 1.1);
      svg.appendChild(r);
    });
    p.appendChild(svg);
    p.appendChild(document.createTextNode(PILL));
    return p;
  }

  function makeTagline() {
    var p = document.createElement('p');
    p.className = 'hh-tagline'; p.setAttribute('data-hh-tagline', '');
    p.appendChild(document.createTextNode(LINE_1 + ' '));   // the space keeps the words apart where the line break is hidden (phones)
    var br = document.createElement('br'); br.className = 'hh-tl-br'; p.appendChild(br);
    p.appendChild(document.createTextNode(LINE_2));
    var em = document.createElement('span'); em.className = 'hh-tl-em'; em.textContent = HIGHLIGHT; p.appendChild(em);
    p.appendChild(document.createTextNode('.'));
    return p;
  }

  function mount() {
    var h1 = document.querySelector('section[data-track-section="hero"] h1');
    if (!h1 || !h1.parentElement) return null;
    var box = h1.parentElement;
    if (!box.querySelector('[data-hh-pill]')) box.insertBefore(makePill(), box.firstChild);
    if (!box.querySelector('[data-hh-tagline]')) h1.insertAdjacentElement('afterend', makeTagline());
    return box;
  }

  function watch(box) {
    if (watching || !window.MutationObserver) return;
    watching = true;
    new MutationObserver(function () {
      if ((box.querySelector('[data-hh-tagline]') && box.querySelector('[data-hh-pill]')) || readds >= 20) return;   // capped, so a page that keeps redrawing can't loop us
      readds++; requestAnimationFrame(function () { mount(); });
    }).observe(box, { childList: true });
  }

  function poll() {
    var h1 = document.querySelector('section[data-track-section="hero"] h1');
    if (h1 && (owned(h1) || tries > 60)) { var box = mount(); if (box) watch(box); return; }
    if (++tries < 200) setTimeout(poll, 100);
  }
  // Marks the page while it is scrolled to the very top: the navbar's frosted layer is then cleared (see the stylesheet), so
  // the decorative rings run straight behind the navbar. Once the page scrolls, the navbar goes back to its frosted pill.
  // The page's own code resets the <html> element a moment after load (dropping classes and attributes alike), so the marker is
  // re-applied whenever it goes missing. Writes happen only when the state really changes, so the observer can't loop.
  var root = document.documentElement;
  function topState() {
    var want = (window.scrollY || 0) < 4, has = root.hasAttribute('data-hh-top');
    if (want && !has) root.setAttribute('data-hh-top', ''); else if (!want && has) root.removeAttribute('data-hh-top');
  }
  topState(); window.addEventListener('scroll', topState, { passive: true });
  if (window.MutationObserver) new MutationObserver(topState).observe(root, { attributes: true });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
