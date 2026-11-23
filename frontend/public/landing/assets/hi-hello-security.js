/* Dedicated Security page motion; navigation and footer use the shared scripts. */
(function () {
  'use strict';
  var page = document.getElementById('hh-security-page');
  if (!page) return;
  var body = document.body;
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var revealObserver;
  var revealNodes = Array.prototype.slice.call(page.querySelectorAll('[data-reveal]'));
  function reveal(node) { node.classList.add('is-visible'); }
  function setupReveals() {
    if (revealObserver) revealObserver.disconnect();
    if (motion.matches || !('IntersectionObserver' in window)) {
      body.classList.remove('is-motion-ready');
      revealNodes.forEach(reveal);
      return;
    }
    body.classList.add('is-motion-ready');
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -12px 0px' });
    revealNodes.forEach(function (node) {
      var delay = Math.max(0, Math.min(320, Number(node.getAttribute('data-delay')) || 0));
      node.style.setProperty('--hhs-delay', delay + 'ms');
      if (!node.classList.contains('is-visible')) revealObserver.observe(node);
    });
  }
  setupReveals();
  document.addEventListener('focusin', function (event) {
    var node = event.target.closest && event.target.closest('[data-reveal]');
    if (node && page.contains(node)) reveal(node);
  });
  var inView = true;
  function syncFloating() { body.classList.toggle('is-idle', !!document.hidden || !inView); }
  if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
    inView = entries[0].isIntersecting;
    syncFloating();
  }, { threshold: 0 }).observe(page);
  document.addEventListener('visibilitychange', syncFloating);
  if (motion.addEventListener) motion.addEventListener('change', setupReveals);
  else if (motion.addListener) motion.addListener(setupReveals);
  syncFloating();
})();
