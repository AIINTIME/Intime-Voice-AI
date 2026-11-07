/* Hero mockup animation: layers slide in when the hero is visible, reverse when it leaves. */
(function () {
  // Switched off: the hero mockup picture is hidden (see the end of hi-hello-hero-anim.css), so nothing is built or
  // downloaded for it. To bring it back, set this to true and delete the "Removed from the hero" rules in the stylesheet.
  var ENABLED = false;
  if (!ENABLED) return;
  var ALT = 'Hi & Hello platform';
  var LAYERS = [['hh-ring', '/assets/hero/ring.webp'], ['hh-dash', '/assets/hero/dashboard.webp'], ['hh-phone', '/assets/hero/phone.webp'], ['hh-b1', '/assets/hero/bubble1.webp'], ['hh-b2', '/assets/hero/bubble2.webp']];
  var tries = 0;

  function hydrated(el) {
    for (var k in el) { if (k.indexOf('__reactFiber') === 0) return true; }
    return false;
  }

  function init(img) {
    var wrap = img.parentElement;
    if (!wrap || wrap.querySelector('.hh-hero')) return;
    var box = document.createElement('div');
    box.className = 'hh-hero';
    var pending = LAYERS.length;
    var ready = function () { if (--pending === 0) start(); };
    LAYERS.forEach(function (l) {
      var i = new Image();
      i.className = l[0]; i.alt = ''; i.decoding = 'async';
      i.onload = ready; i.onerror = ready;
      i.src = l[1];
      box.appendChild(i);
    });
    var waves = document.createElement('div');
    waves.className = 'hh-waves';
    var wi = new Image(); wi.alt = ''; wi.decoding = 'async'; wi.src = '/assets/hero/waves.svg';
    waves.appendChild(wi);
    wrap.insertBefore(waves, wrap.firstChild);
    wrap.appendChild(box);
    img.setAttribute('data-hh', '1');

    function sync() {
      box.style.left = img.offsetLeft + 'px';
      box.style.top = img.offsetTop + 'px';
      box.style.width = img.offsetWidth + 'px';
      box.style.height = img.offsetHeight + 'px';
      // waves span the full viewport width, vertically centred on the mockup
      var r = wrap.getBoundingClientRect();
      var vw = document.documentElement.clientWidth;
      waves.style.left = (-r.left) + 'px';
      waves.style.width = vw + 'px';
      var wh = vw * 1000 / 2000;
      waves.style.top = (img.offsetTop + img.offsetHeight * 0.5 - wh * 0.72) + 'px';
    }
    sync();
    if (window.ResizeObserver) new ResizeObserver(sync).observe(img);
    window.addEventListener('resize', sync);

    function start() {
      sync();
      if (!('IntersectionObserver' in window)) { box.classList.add('hh-in'); waves.classList.add('hh-in'); return; }
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { box.classList.add('hh-in'); waves.classList.add('hh-in'); } else { box.classList.remove('hh-in'); waves.classList.remove('hh-in'); }
        });
      }, { threshold: 0.25 });
      // let the first paint of the hidden state happen before the entrance starts
      requestAnimationFrame(function () { setTimeout(function () { io.observe(wrap); }, 250); });
    }
  }

  function poll() {
    var img = document.querySelector('img[alt="' + ALT + '"]');
    if (img && img.complete !== undefined && hydrated(img)) { init(img); return; }
    if (++tries < 150) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
