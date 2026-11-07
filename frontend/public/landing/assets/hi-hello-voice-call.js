/* Landing carousel: the Play button on an agent card starts a live voice demo with that agent.
 *
 * Same pipeline as Agent Studio > Test Agent > Voice: POST /api/public/demo-voice/{slug}/token returns a
 * LiveKit {url, token} for a room the production worker is dispatched into; the browser joins it with
 * the microphone. The agent is chosen by the card's slug (a fixed server-side list), never by the visitor.
 * livekit-client is loaded from a CDN on the first click only. The call ends itself after MAX_SECONDS.
 */
(function () {
  'use strict';
  if (window.__hhVoiceCall) return;
  window.__hhVoiceCall = true;

  var API = '/api/public/demo-voice/';
  var LK_SRC = 'https://cdn.jsdelivr.net/npm/livekit-client@2.22.3/dist/livekit-client.umd.min.js';
  var MAX_SECONDS = 120;

  var room = null, timer = null, audioEls = [], sdkPromise = null, session = 0;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function loadSdk() {
    if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = LK_SRC; sc.async = true;
      sc.onload = function () { window.LivekitClient ? resolve(window.LivekitClient) : reject(new Error('sdk')); };
      sc.onerror = function () { sdkPromise = null; reject(new Error('sdk')); };
      document.head.appendChild(sc);
    });
    return sdkPromise;
  }

  /* ---------- popup ---------- */
  function ui() { return document.getElementById('hh-vc'); }
  function setStatus(text, state) {
    var m = ui(); if (!m) return;
    m.querySelector('.hh-vc-status').textContent = text;
    m.setAttribute('data-state', state || 'idle');
  }
  function fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function cleanup() {
    session++;
    if (timer) { clearInterval(timer); timer = null; }
    try { if (room) room.disconnect(); } catch (e) {}
    room = null;
    audioEls.forEach(function (el) { try { el.remove(); } catch (e) {} });
    audioEls = [];
  }

  function close() {
    cleanup();
    var m = ui(); if (m) m.remove();
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function open(slug, name) {
    close();
    var m = document.createElement('div');
    m.id = 'hh-vc';
    m.className = 'hh-io-backdrop';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'hh-vc-title');
    m.innerHTML = '<div class="hh-io-card hh-vc-card">' +
      '<div class="hh-vc-orb" aria-hidden="true"><span></span></div>' +
      '<h2 id="hh-vc-title">' + esc(name) + '</h2>' +
      '<p class="hh-vc-status" role="status" aria-live="polite">Ready when you are.</p>' +
      '<p class="hh-vc-time" aria-hidden="true"></p>' +
      '<div class="hh-vc-actions">' +
      '<button type="button" class="hh-io-btn hh-vc-start">Start talking</button>' +
      '<button type="button" class="hh-vc-mute" hidden>Mute</button>' +
      '<button type="button" class="hh-vc-end" hidden>End call</button>' +
      '</div>' +
      '<p class="hh-vc-note">Live AI demo, up to 2 minutes. Your browser will ask for microphone access.</p>' +
      '<button type="button" class="hh-vc-x" aria-label="Close">&times;</button></div>';
    document.body.appendChild(m);
    document.addEventListener('keydown', onKey, true);
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.hh-vc-x')) close(); });
    m.querySelector('.hh-vc-start').addEventListener('click', function () { start(slug); });
    m.querySelector('.hh-vc-end').addEventListener('click', function () { endCall('Call ended. Thanks for trying the demo!'); });
    m.querySelector('.hh-vc-mute').addEventListener('click', toggleMute);
    m.querySelector('.hh-vc-start').focus();
  }

  function showButtons(state) {
    var m = ui(); if (!m) return;
    m.querySelector('.hh-vc-start').hidden = state !== 'idle';
    m.querySelector('.hh-vc-mute').hidden = state !== 'live';
    m.querySelector('.hh-vc-end').hidden = state !== 'live';
  }
  function toggleMute() {
    if (!room) return;
    var b = ui().querySelector('.hh-vc-mute');
    var muted = b.getAttribute('data-muted') === '1';
    room.localParticipant.setMicrophoneEnabled(muted); // currently muted -> enable it again
    b.setAttribute('data-muted', muted ? '0' : '1');
    b.textContent = muted ? 'Mute' : 'Unmute';
  }

  function endCall(msg) {
    cleanup();
    var m = ui(); if (!m) return;
    setStatus(msg || 'Call ended.', 'idle');
    m.querySelector('.hh-vc-time').textContent = '';
    m.querySelector('.hh-vc-start').textContent = 'Talk again';
    showButtons('idle');
  }

  function fail(msg) {
    cleanup();
    var m = ui(); if (!m) return;
    setStatus(msg, 'error');
    m.querySelector('.hh-vc-start').textContent = 'Try again';
    showButtons('idle');
  }

  /* ---------- call ---------- */
  function start(slug) {
    var m = ui(); if (!m) return;
    cleanup(); // bumps `session`, drops any previous call
    var mine = session;
    showButtons('busy');
    setStatus('Connecting…', 'connecting');

    fetch(API + encodeURIComponent(slug) + '/token', { method: 'POST' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (b) { return { ok: res.ok, status: res.status, body: b }; });
      })
      .then(function (r) {
        if (mine !== session) return;
        if (!r.ok) {
          var d = r.body && r.body.detail;
          return fail(typeof d === 'string' ? d : 'We couldn’t start the demo right now. Please try again later.');
        }
        return loadSdk().then(function (LK) {
          if (mine !== session) return;
          room = new LK.Room();
          room.on(LK.RoomEvent.TrackSubscribed, function (track) {
            if (track.kind === LK.Track.Kind.Audio) {
              var el = track.attach(); el.autoplay = true; document.body.appendChild(el); audioEls.push(el);
              if (mine === session) setStatus('Connected. Say hello!', 'live');
            }
          });
          room.on(LK.RoomEvent.ActiveSpeakersChanged, function (sp) {
            var mm = ui(); if (!mm || mine !== session) return;
            mm.setAttribute('data-speaking', sp.some(function (p) { return !p.isLocal; }) ? '1' : '0');
          });
          room.on(LK.RoomEvent.Disconnected, function () { if (mine === session) endCall('Call ended. Thanks for trying the demo!'); });
          return room.connect(r.body.url, r.body.token).then(function () {
            if (mine !== session) return;
            setStatus('Waiting for the agent…', 'waiting');
            showButtons('live');
            return room.localParticipant.setMicrophoneEnabled(true);
          }).then(function () {
            if (mine !== session) return;
            var sec = 0, tm = ui().querySelector('.hh-vc-time');
            tm.textContent = '0:00 / ' + fmt(MAX_SECONDS);
            timer = setInterval(function () {
              sec++; tm.textContent = fmt(sec) + ' / ' + fmt(MAX_SECONDS);
              if (sec >= MAX_SECONDS) endCall('Demo time is up. Thanks for trying it!');
            }, 1000);
          });
        });
      })
      .catch(function (e) {
        if (mine !== session) return;
        var denied = e && (e.name === 'NotAllowedError' || /permission|denied|NotAllowed/i.test(String(e.message || e)));
        fail(denied ? 'Microphone access is needed to talk to the agent. Please allow it and try again.'
          : 'We couldn’t connect. Please check your connection and try again.');
      });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.hhv-play');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var slug = b.getAttribute('data-slug');
    if (!slug) return;
    open(slug, b.getAttribute('data-name') || 'Voice agent');
  }, true);
})();
