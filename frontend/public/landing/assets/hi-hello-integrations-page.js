/* Integrations & Workflows page (/integrations-workflows).
   1. Scroll reveal: elements fade up once, when they first come into view; --d (set here) staggers them.
   2. Hero diagram: plays an entrance once, then loops a calm "workflow running" cycle while it is on screen.
   The CSS hides the animated elements only while <html> has .hiw-js (set by a tiny inline script in <head>) and not .hiw-failsafe,
   and only when the visitor has not asked for reduced motion. Without this script, IntersectionObserver or with reduced motion, everything simply shows.
   Nothing here sends or stores anything. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('hiw-ready');

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (reduce || !('IntersectionObserver' in window)) { root.classList.add('hiw-failsafe'); return; }

  /* Keep this list in step with the "scroll reveal" selector in hi-hello-integrations-page.css. [selector, stagger in ms] */
  var GROUPS = [
    ['.hiw-hero-copy>*', 90],
    ['.hiw-heading', 0],
    ['.hiw-ecosystem>*', 70],
    ['.hiw-workflow-grid>*', 110],
    ['.hiw-usecases>*', 90],
    ['.hiw-governance-grid>*', 110],
    ['.hiw-journey>*', 90],
    ['.hiw-cta-grid>*', 140]
  ];

  var reveal = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      reveal.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

  GROUPS.forEach(function (group) {
    Array.prototype.forEach.call(document.querySelectorAll(group[0]), function (el, i) {
      el.style.setProperty('--d', Math.min(i * group[1], 480) + 'ms');
      reveal.observe(el);
    });
  });

  /* The connector line between the journey cards draws itself once. */
  var journey = document.querySelector('.hiw-journey');
  if (journey) {
    var line = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      journey.classList.add('is-line');
      line.disconnect();
    }, { threshold: 0.35 });
    line.observe(journey);
  }

  /* Hero diagram */
  var visual = document.querySelector('.hho-visual');
  if (!visual) return;

  /* Travelling pulses: copy each wire and let a short bright dash run along it (see .hho-pulse in the CSS).
     Wires 1-3 carry channels into the flow, 4-6 carry results out, the straight one feeds the model. */
  var svg = visual.querySelector('.hho-wires');
  if (svg) {
    var ns = 'http://www.w3.org/2000/svg';
    var group = document.createElementNS(ns, 'g');
    group.setAttribute('class', 'hho-pulses');
    var curves = svg.querySelectorAll('g[stroke] path');
    Array.prototype.forEach.call(curves, function (wire, i) {
      var pulse = wire.cloneNode(false);
      pulse.setAttribute('class', 'hho-pulse ' + (i < 3 ? 'is-in' : 'is-out'));
      group.appendChild(pulse);
    });
    var down = svg.querySelector(':scope>path');
    if (down) {
      var feed = down.cloneNode(false);
      feed.setAttribute('class', 'hho-pulse is-down');
      group.appendChild(feed);
    }
    svg.appendChild(group);
  }

  /* Entrance on first view, then pause the loops whenever the diagram is off screen. */
  var seen = false;
  new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting && !seen) { seen = true; visual.classList.add('hho-live'); }
      visual.classList.toggle('hho-paused', !entry.isIntersecting);
    });
  }, { threshold: 0.2 }).observe(visual);
})();
