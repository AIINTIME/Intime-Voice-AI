/* A short, silent shopping animation: request, capture, stock check, cart, confirmation. */
(function () {
  'use strict';
  window.HiHelloShoppingFilm = function (host, icon) {
    var scenes = [
      { speaker: 'system', stage: 0, list: 0, cart: 0, text: 'Incoming grocery order…', duration: 1000 },
      { speaker: 'agent', stage: 1, list: 0, cart: 0, text: 'Hi! What would you like to order?', duration: 1800 },
      { speaker: 'customer', stage: 2, list: 0, cart: 0, capture: { word: 'milk', count: 1 }, text: 'Two milk packs.', duration: 1900 },
      { speaker: 'customer', stage: 2, list: 1, cart: 0, capture: { word: 'bread', count: 2 }, text: 'One loaf of bread.', duration: 1900 },
      { speaker: 'customer', stage: 2, list: 2, cart: 0, capture: { word: 'eggs', count: 3 }, text: 'And six eggs.', duration: 1800 },
      { speaker: 'agent', stage: 3, list: 3, cart: 0, checked: 0, checking: true, text: 'Checking stock & prices…', duration: 1600 },
      { speaker: 'agent', stage: 4, list: 3, cart: 1, checked: 1, checking: true, text: 'Milk added to cart.', duration: 950 },
      { speaker: 'agent', stage: 4, list: 3, cart: 2, checked: 2, checking: true, text: 'Bread added to cart.', duration: 950 },
      { speaker: 'agent', stage: 4, list: 3, cart: 3, checked: 3, stock: true, text: 'Eggs added. Total ₹240.', duration: 1300 },
      { speaker: 'customer', stage: 5, list: 3, cart: 3, stock: true, text: 'Looks good. Confirm my order.', duration: 1800 },
      { speaker: 'complete', stage: 5, list: 3, cart: 3, stock: true, confirmed: true, text: 'Your items are confirmed. Checkout is ready.', duration: 2300 }
    ];
    var chapters = ['Customer calls', 'AI answers', 'Captures list', 'Checks stock', 'Moves to cart', 'Checkout'];

    var products = [
      { name: 'Milk', detail: '2 packs × ₹60', quantity: '2 packs', price: 120, units: 2, shape: '<path d="M9 3h6v4l3 4v10H6V11l3-4V3ZM9 7h6M6 12h12M10 16h4"/>' },
      { name: 'Whole-wheat bread', detail: '1 loaf × ₹50', quantity: '1 loaf', price: 50, units: 1, shape: '<path d="M5 10a4 4 0 0 1 1-7h12a4 4 0 0 1 1 7v11H5V10ZM9 8v2m6-2v2M5 17h14"/>' },
      { name: 'Eggs · 6-pack', detail: '1 pack × ₹70', quantity: '6 eggs', price: 70, units: 1, shape: '<path d="M17 14c0 4-2 7-5 7s-5-3-5-7 3-11 5-11 5 7 5 11Z"/>' }
    ];
    var total = 0;
    scenes.forEach(function (scene) {
      scene.start = total;
      total += scene.duration;
      scene.end = total;
    });
    var chapterTimes = chapters.map(function (_, stage) { return scenes.filter(function (s) { return s.stage === stage; })[0].start; });
    function escape(text) { return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    function time(ms) { var seconds = Math.floor(ms / 1000); return Math.floor(seconds / 60) + ':' + ('0' + seconds % 60).slice(-2); }


    var root = document.createElement('div');
    root.className = 'hhi-film';
    root.hidden = true;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Voice shopping conversation player');
    root.innerHTML = '<div class="hhi-film-heading"><div><span class="hhi-film-kicker">VOICE AI IN ACTION</span><h3>One call. A cart ready to go.</h3></div></div>' +
      '<div class="hhi-film-scene"><div class="hhi-film-conversation"><div class="hhi-film-participants"><div class="hhi-film-person hhi-film-customer"><img src="/assets/industries/voice-shopping-customer.jpg" width="720" height="900" loading="lazy" decoding="async" alt="Customer ordering groceries on a phone call"><span class="hhi-film-person-label"><span><strong>Customer</strong><small class="hhi-film-customer-state">Calling…</small></span></span><span class="hhi-film-speaking-ring" aria-hidden="true"></span></div>' +
      '<div class="hhi-film-person hhi-film-ai"><div class="hhi-film-orbit" aria-hidden="true"><span></span><span></span><div class="hhi-film-orb">' + icon('voice') + '</div></div><span class="hhi-film-person-label"><span><strong>Hi &amp; Hello</strong><small class="hhi-film-agent-state">AI shopping agent</small></span></span><span class="hhi-film-speaking-ring" aria-hidden="true"></span></div><span class="hhi-film-call-bridge" aria-hidden="true">' + icon('phone') + '</span></div>' +
      '<div class="hhi-film-captions"><div class="hhi-film-speaker"></div><p class="hhi-film-caption"></p><div class="hhi-film-understood" hidden></div></div></div>' +
      '<aside class="hhi-film-cart" aria-label="Shopping list captured by the AI agent"><div class="hhi-film-cart-title"><span>' + icon('retail') + '<span class="hhi-film-list-title">Shopping list</span></span><span class="hhi-film-cart-count">0 products</span></div><div class="hhi-film-cart-state">Listening for your items</div><div class="hhi-film-processing" hidden><span class="hhi-film-spinner" aria-hidden="true"></span><span><strong>AI checking stock &amp; prices</strong><small>Verifying each item before adding it to the cart.</small></span></div><div class="hhi-film-empty">' + icon('voice') + '<strong>You say it. Your agent notes it.</strong><span>Products and quantities appear here as the customer names them.</span></div><ul class="hhi-film-products"></ul><div class="hhi-film-cart-bottom"><div class="hhi-film-total" hidden><span>Estimated total</span><strong>₹0</strong></div><div class="hhi-film-checkout" hidden>' + icon('check') + '<span>Checkout link ready<small>Complete payment to place the order</small></span></div><p class="hhi-film-cart-note">The agent keeps your shopping list during the call.</p></div></aside></div>' +
      '<ol class="hhi-film-chapters" aria-label="Conversation chapters">' + chapters.map(function (chapter, i) { return '<li><button type="button" aria-label="Jump to ' + chapter + '"><span>0' + (i + 1) + '</span>' + chapter + '</button></li>'; }).join('') + '</ol>' +
      '<div class="hhi-film-finish" role="region" aria-label="Order confirmation" hidden><span class="hhi-film-finish-label">VOICE AI · PROCESS COMPLETE</span><div class="hhi-film-success" aria-hidden="true"><svg viewBox="0 0 120 120" fill="none"><circle cx="60" cy="60" r="53"/><path d="m34 60 18 18 35-38"/></svg></div><h3>Order confirmed</h3><p class="hhi-film-finish-subtitle">Your spoken list is now a checkout-ready cart.</p><div class="hhi-film-receipt">' + products.map(function (product) { return '<div><span>' + product.name + '<small>' + product.quantity + '</small></span><strong>₹' + product.price + '</strong></div>'; }).join('') + '<div class="hhi-film-receipt-total"><span>Total</span><strong>₹240</strong></div></div><p class="hhi-film-finish-caption"></p><span class="hhi-film-finish-payment">Secure payment link ready · Payment pending</span></div>' +
      '<div class="hhi-film-player"><div class="hhi-film-timeline"><input type="range" min="0" max="' + total + '" step="1" value="0" aria-label="Seek through the shopping conversation"></div><div class="hhi-film-controls"><div><button class="hhi-film-play" type="button" aria-label="Pause conversation">' + icon('pause') + '</button><button class="hhi-film-replay" type="button" aria-label="Replay full conversation">' + icon('replay') + '</button><span class="hhi-film-time">0:00 / ' + time(total) + '</span></div></div></div><p class="hhi-film-announcement" role="status" aria-live="polite"></p>';
    host.appendChild(root);
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var paused = motion.matches;
    var active = false;
    var inView = !('IntersectionObserver' in window);
    var position = motion.matches ? total : 0;
    var sceneIndex = -1;
    var timer = null;
    var lastTick = 0;
    var listSize = -1;
    var listingState = '';
    var wordNodes = [];
    var finishWords = [];
    var playButton = root.querySelector('.hhi-film-play');
    var seek = root.querySelector('input');
    var chapterButtons = root.querySelectorAll('.hhi-film-chapters button');

    function playing() { return active && inView && !document.hidden && !paused && position < total; }
    function updateList(size, scene) {
      var key = [size, scene.cart, scene.checked, !!scene.checking, !!scene.stock, !!scene.confirmed, scene.stage].join('/');
      if (key === listingState) return;
      listingState = key;
      var previous = listSize;
      if (size !== listSize) {
        listSize = size;
        var rows = products.slice(previous >= 0 && size > previous ? previous : 0, size).map(function (product) {
          return '<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + product.shape + '</svg><span><strong>' + product.name + '</strong><small>' + product.quantity + '</small></span><b>' + icon('check') + '</b><span class="hhi-film-item-added">' + icon('check') + '</span></li>';
        }).join('');
        var list = root.querySelector('.hhi-film-products');
        if (previous >= 0 && size > previous) list.insertAdjacentHTML('beforeend', rows);
        else list.innerHTML = rows;
        if (size > previous && scene.speaker === 'customer') root.querySelector('.hhi-film-announcement').textContent = products[size - 1].quantity + ' of ' + products[size - 1].name + ' captured in the shopping list.';
      }
      var inCart = scene.cart > 0;
      var checked = scene.checked === undefined ? (scene.stock ? size : 0) : scene.checked;
      root.setAttribute('data-list-size', String(size));
      root.setAttribute('data-cart-size', String(scene.cart));
      root.setAttribute('data-checking', String(!!scene.checking));
      root.querySelector('.hhi-film-processing').hidden = !scene.checking;
      root.querySelector('.hhi-film-empty').hidden = size > 0;
      root.querySelector('.hhi-film-list-title').textContent = inCart ? 'Shopping cart' : 'AI shopping list';
      root.querySelector('.hhi-film-cart-count').textContent = scene.checking && inCart ? scene.cart + ' / 3 added' : size + (size === 1 ? ' product' : ' products');
      root.querySelector('.hhi-film-products').querySelectorAll('li').forEach(function (row, i) {
        var added = i < scene.cart;
        var checking = scene.checking && i === checked;
        row.setAttribute('data-item-state', added ? 'in-cart' : checking ? 'checking' : scene.checking ? 'waiting' : 'listed');
        row.querySelector('small').textContent = added ? 'In cart · ' + products[i].detail : checking ? 'Checking stock · ' + products[i].quantity : scene.checking ? 'Waiting to check · ' + products[i].quantity : products[i].quantity;
        var price = row.querySelector('b');
        if (added) price.textContent = '₹' + products[i].price;
        else price.innerHTML = checking ? '<span class="hhi-film-spinner" aria-hidden="true"></span>' : icon('check');
      });
      root.querySelector('.hhi-film-total').hidden = !scene.stock && !inCart;
      root.querySelector('.hhi-film-total>span').textContent = inCart ? 'Cart total' : 'Estimated total';
      root.querySelector('.hhi-film-total strong').textContent = '₹' + products.slice(0, inCart ? scene.cart : size).reduce(function (sum, product) { return sum + product.price; }, 0);
      root.querySelector('.hhi-film-checkout').hidden = !scene.confirmed;
      root.querySelector('.hhi-film-cart-state').textContent = scene.confirmed ? 'List confirmed · Checkout ready' : scene.checking ? checked + ' of 3 stock checks complete' : inCart ? 'All 3 products moved to cart' : scene.stage === 3 ? 'Stock check requested' : size ? 'Agent is noting your items' : 'Listening for your items';
      root.querySelector('.hhi-film-cart-note').textContent = scene.confirmed ? 'Your cart is ready. Payment is the next step.' : inCart ? '2 milk packs · 1 loaf of bread · 6 eggs' : size === 3 ? 'List saved. The agent will read it back and confirm.' : 'Each product stays in the list as the call continues.';
      var understood = root.querySelector('.hhi-film-understood');
      understood.hidden = size === 0;
      understood.innerHTML = products.slice(0, size).map(function (product) { return '<span>' + product.name + ' · ' + product.quantity + '</span>'; }).join('');
      understood.setAttribute('data-checked', String(!!scene.stock));
    }
    function paint() {
      var next = scenes.length - 1;
      for (var i = 0; i < scenes.length; i++) if (position < scenes[i].end) { next = i; break; }
      var scene = scenes[next];
      if (next !== sceneIndex) {
        sceneIndex = next;
        root.setAttribute('data-speaker', scene.speaker);
        root.setAttribute('data-stage', String(scene.stage));
        var finishing = !!scene.confirmed;
        root.setAttribute('data-finished', String(finishing));
        root.querySelector('.hhi-film-finish').hidden = !finishing;
        root.querySelectorAll('.hhi-film-heading,.hhi-film-participants,.hhi-film-scene,.hhi-film-chapters').forEach(function (part) { part.hidden = finishing; });
        if (finishing) {
          root.querySelector('.hhi-film-finish-caption').innerHTML = scene.text.split(/\s+/).map(function (word) { return '<span>' + escape(word) + '</span>'; }).join(' ');
          finishWords = root.querySelectorAll('.hhi-film-finish-caption>span');
          if (next === 0 || !scenes[next - 1].confirmed) root.querySelector('.hhi-film-announcement').textContent = 'Order confirmed. Three products are in your cart. Your secure payment link is ready.';
        } else finishWords = [];
        root.querySelector('.hhi-film-speaker').textContent = scene.speaker === 'agent' ? 'AI AGENT' : scene.speaker === 'customer' ? 'CUSTOMER' : scene.speaker === 'complete' ? 'CALL COMPLETE' : 'INCOMING CALL';
        root.querySelector('.hhi-film-caption').innerHTML = scene.text.split(/\s+/).map(function (word) { return '<span>' + escape(word) + '</span>'; }).join(' ');
        wordNodes = root.querySelectorAll('.hhi-film-caption>span');
        root.querySelector('.hhi-film-customer-state').textContent = scene.speaker === 'customer' ? 'Speaking…' : scene.speaker === 'system' ? 'Calling…' : scene.speaker === 'complete' ? 'Cart confirmed' : 'Listening…';
        root.querySelector('.hhi-film-agent-state').textContent = scene.checking ? 'Checking stock…' : scene.speaker === 'agent' ? 'Speaking…' : scene.speaker === 'system' ? 'Connecting…' : scene.speaker === 'complete' ? 'Checkout ready' : 'Listening…';
        chapterButtons.forEach(function (button, j) {
          button.setAttribute('data-state', j < scene.stage ? 'done' : j === scene.stage ? 'active' : 'pending');
          if (j === scene.stage) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
        });

      }
      var fraction = Math.max(0, Math.min(1, (position - scene.start) / scene.duration));
      var spoken = Math.floor(fraction * wordNodes.length);
      var captured = scene.list;
      if (scene.capture) {
        var keyword = scene.text.split(/\s+/).findIndex(function (word) { return word.toLowerCase().replace(/[^a-z]/g, '') === scene.capture.word; });
        if (spoken >= keyword && keyword >= 0) captured = scene.capture.count;
      }
      updateList(captured, scene);
      wordNodes.forEach(function (word, j) { word.setAttribute('data-spoken', String(j <= spoken)); });
      finishWords.forEach(function (word, j) { word.setAttribute('data-spoken', String(j <= spoken)); });
      seek.value = String(Math.round(position));
      seek.setAttribute('aria-valuetext', time(position) + ' of ' + time(total) + ', ' + chapters[scene.stage]);
      root.querySelector('.hhi-film-timeline').style.setProperty('--film-progress', (position / total * 100) + '%');
      root.querySelector('.hhi-film-time').textContent = time(position) + ' / ' + time(total);
      root.setAttribute('data-ended', String(position >= total));
    }
    function tick() {
      timer = null;
      if (!playing()) { sync(); return; }
      var now = performance.now();
      var next = Math.min(total, position + Math.max(0, now - lastTick));
      lastTick = now;
      // The final scene holds the confirmation before the next cycle clears the cart.
      position = next >= total ? 0 : next;
      paint();
      if (playing()) timer = setTimeout(tick, 100); else sync();
    }
    function sync() {
      clearTimeout(timer);
      timer = null;
      var running = playing();
      root.setAttribute('data-playing', String(running));
      playButton.setAttribute('aria-label', running ? 'Pause conversation' : position >= total ? 'Replay conversation' : 'Play conversation');
      playButton.innerHTML = icon(running ? 'pause' : 'play');
      if (!running) return;
      lastTick = performance.now();
      timer = setTimeout(tick, 100);
    }
    function jump(ms, keepPaused) {
      position = Math.max(0, Math.min(total, ms));
      if (keepPaused) paused = true;
      paint();
      sync();
    }
    playButton.addEventListener('click', function () {
      if (position >= total) { paused = false; jump(0, false); }
      else { paused = !paused; sync(); }
    });
    root.querySelector('.hhi-film-replay').addEventListener('click', function () { paused = motion.matches; jump(0, false); });
    seek.addEventListener('input', function () { jump(Number(seek.value), true); });
    chapterButtons.forEach(function (button, i) {
      button.addEventListener('click', function () {
        jump(chapterTimes[i], true);
        root.querySelector('.hhi-film-announcement').textContent = chapters[i] + '. Press play to continue the conversation.';
      });
    });
    document.addEventListener('visibilitychange', sync);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { inView = entries[0].isIntersecting; sync(); }, { threshold: 0.12 }).observe(host);
    if (motion.addEventListener) motion.addEventListener('change', function () { if (motion.matches) jump(total, true); });
    paint();
    sync();
    return { setActive: function (value) {
      var wasActive = active;
      active = value;
      root.hidden = !value;
      if (value && !wasActive) { paused = motion.matches; jump(motion.matches ? total : 0, false); }
      else sync();
    } };
  };
})();
