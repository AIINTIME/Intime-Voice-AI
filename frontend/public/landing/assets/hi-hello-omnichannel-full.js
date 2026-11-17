/* Omnichannel page (/omnichannel).
   Scroll reveal: elements marked data-reveal fade up once, when they first come into view; --d (set inline) staggers them.
   Without IntersectionObserver, or with reduced motion, everything simply shows. Nothing here sends or stores anything. */
(function () {
  'use strict';
  var items = document.querySelectorAll('[data-reveal]');
  if (!items.length) return;
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (reduce || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('omx-motion');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
  Array.prototype.forEach.call(items, function (el) { io.observe(el); });
})();
