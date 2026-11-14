/* Shared live-voice session for the landing page: window.hhVoice.start(slug, handlers).
 *
 * Same pipeline as Agent Studio > Test Agent > Voice: POST /api/public/demo-voice/{slug}/token returns a LiveKit
 * {url, token} for a room the production worker is dispatched into; the browser joins it with the microphone. The
 * agent is chosen by the slug on a fixed server-side list, never by the visitor. livekit-client is loaded from a CDN
 * on the first start only. The session ends itself after MAX_SECONDS.
 *
 * start() returns { end(), mute(on), pause(on) } and reports through the handlers (all optional):
 *   status(text)    progress messages ("Connecting…", "Connected. Say hello!")
 *   live()          the call is up (microphone on)
 *   tick(sec, max)  once a second while the call is live and not paused
 *   ended(text)     the call is over (hung up, time up, or the agent left); never called after end()
 *   error(text)     it could not start (agent unavailable, limit reached, microphone refused); ended() is not also called
 */
(function () {
  'use strict';
  if (window.hhVoice) return;

  var API = '/api/public/demo-voice/';
  var LK_SRC = 'https://cdn.jsdelivr.net/npm/livekit-client@2.22.3/dist/livekit-client.umd.min.js';
  var MAX_SECONDS = 180;
  var sdkPromise = null;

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

  function start(slug, handlers) {
    var h = handlers || {};
    var room = null, timer = null, audioEls = [], done = false, paused = false, muted = false, sec = 0;
    function call(name, a, b) { try { if (h[name]) h[name](a, b); } catch (e) { /* a handler bug must never break the call */ } }

    function teardown() {
      done = true;
      if (timer) { clearInterval(timer); timer = null; }
      try { if (room) room.disconnect(); } catch (e) {}
      room = null;
      audioEls.forEach(function (el) { try { el.remove(); } catch (e) {} });
      audioEls = [];
    }
    function finish(text) { if (done) return; teardown(); call('ended', text || 'Call ended.'); }
    function fail(text) { if (done) return; teardown(); call('error', text); }

    call('status', 'Connecting…');
    fetch(API + encodeURIComponent(slug) + '/token', { method: 'POST' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (b) { return { ok: res.ok, body: b }; });
      })
      .then(function (r) {
        if (done) return;
        if (!r.ok) {
          var d = r.body && r.body.detail;
          return fail(typeof d === 'string' ? d : 'We couldn’t start the demo right now. Please try again later.');
        }
        return loadSdk().then(function (LK) {
          if (done) return;
          room = new LK.Room();
          room.on(LK.RoomEvent.TrackSubscribed, function (track) {
            if (track.kind !== LK.Track.Kind.Audio || done) return;
            var el = track.attach(); el.autoplay = true; el.muted = paused;
            document.body.appendChild(el); audioEls.push(el);
            call('status', 'Connected. Say hello!');
          });
          room.on(LK.RoomEvent.Disconnected, function () { finish('Call ended. Thanks for trying the demo!'); });
          return room.connect(r.body.url, r.body.token).then(function () {
            if (done) return;
            call('status', 'Waiting for the agent…');
            return room.localParticipant.setMicrophoneEnabled(!muted && !paused);
          }).then(function () {
            if (done) return;
            call('live'); call('tick', 0, MAX_SECONDS);
            timer = setInterval(function () {
              if (paused) return;
              sec++; call('tick', sec, MAX_SECONDS);
              if (sec >= MAX_SECONDS) finish('Demo time is up. Thanks for trying it!');
            }, 1000);
          });
        });
      })
      .catch(function (e) {
        if (done) return;
        var denied = e && (e.name === 'NotAllowedError' || /permission|denied|NotAllowed/i.test(String(e.message || e)));
        fail(denied ? 'Microphone access is needed to talk to the agent. Please allow it and try again.'
          : 'We couldn’t connect. Please check your connection and try again.');
      });

    function applyMic() { if (room && !done) { try { room.localParticipant.setMicrophoneEnabled(!muted && !paused); } catch (e) {} } }
    return {
      end: function () { if (!done) teardown(); },           // quiet: the caller already knows it hung up
      mute: function (on) { muted = !!on; applyMic(); },
      pause: function (on) {                                   // pausing silences both directions on this device and stops the clock
        paused = !!on;
        audioEls.forEach(function (el) { el.muted = paused; });
        applyMic();
      }
    };
  }

  window.hhVoice = { start: start, MAX_SECONDS: MAX_SECONDS };
})();
