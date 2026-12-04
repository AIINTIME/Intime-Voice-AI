"""LiveKit Agents STT plugin for Smallest AI's "Pulse" model — the one provider anywhere in this
platform with no official `livekit-plugins-*` package (confirmed via a direct PyPI lookup).
Written against the REAL, installed `livekit-agents==1.8.2` package, not guessed: every class,
abstract method, and helper used below was confirmed by installing `livekit-agents==1.8.2` and
`livekit-plugins-deepgram==1.8.2` (as a real, shipped reference implementation of this exact
plugin shape) into a scratch venv and reading/introspecting both directly.

Confirmed directly: `stt.STT` has exactly one abstract method, `_recognize_impl` (one-shot batch
recognition); real streaming is opt-in via overriding `stream()` to return a `stt.SpeechStream`
subclass whose only abstract method is `_run(self) -> None`. Deepgram's shipped `stt.py` was read
in full as the working template for both, since it's the closest architectural match already in
this dependency set (a WebSocket-streaming STT with a separate batch endpoint).

Smallest AI's actual API (batch URL, streaming URL, request/response shape) is NOT re-guessed
here — it's the same protocol this project's own, already-working custom-engine adapter
(app/providers/stt/smallest_stt.py) already talks to, just re-implemented against LiveKit's
plugin interface instead of this project's own STTProvider interface. Smallest's streaming
message shape is simpler than Deepgram's: {"transcript": str, "is_final": bool, "is_last": bool},
no separate speech-start signal, so START_OF_SPEECH is synthesized on the first non-empty
message of an utterance rather than a dedicated server event.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time

import aiohttp
from livekit import rtc
from livekit.agents import (
    APIConnectionError,
    APIConnectOptions,
    APIStatusError,
    APITimeoutError,
    DEFAULT_API_CONNECT_OPTIONS,
    stt,
    utils,
)
from livekit.agents.types import NOT_GIVEN, NotGivenOr
from livekit.agents.utils import AudioBuffer, is_given

# Same endpoints/protocol app/providers/stt/smallest_stt.py already uses and has verified against
# Smallest AI's Pulse STT quickstarts (docs.smallest.ai/models/documentation/
# speech-to-text-pulse/{pre-recorded,realtime-web-socket}/quickstart).
SMALLEST_BATCH_URL = "https://api.smallest.ai/waves/v1/stt/"
SMALLEST_STREAM_URL = "wss://api.smallest.ai/waves/v1/stt/live"
SAMPLE_RATE = 16000

logger = logging.getLogger("livekit_smallest_stt")

# Smallest's streaming docs don't document an explicit end-of-audio/close message — only that the
# server sends is_last=true on its own final message (same note as the custom-engine adapter).
RECEIVE_IDLE_TIMEOUT_S = 2.0

# Usage reporting. Smallest bills on the audio actually sent (keepalive frames are not billed; this plugin sends none), so the stream adds
# up the duration of every frame it sends and reports it to LiveKit in chunks, the way the official Deepgram plugin does. Each report is
# INCREMENTAL (the SDK sums them). Without this the stream reported 0 audio seconds for the whole call.
USAGE_REPORT_INTERVAL_S = 5.0


class _AudioUsageMeter:
    """Adds up seconds of audio sent and hands them to `report` once `interval_s` has accumulated, and again on flush().
    Pure arithmetic, no clock and no network, so it is unit-testable on its own."""

    def __init__(self, report, *, interval_s: float = USAGE_REPORT_INTERVAL_S) -> None:
        self._report = report
        self._interval_s = interval_s
        self._pending = 0.0

    def push(self, seconds: float) -> None:
        if seconds <= 0:
            return
        self._pending += seconds
        if self._pending >= self._interval_s:
            self.flush()

    def flush(self) -> None:
        if self._pending > 0:
            amount, self._pending = self._pending, 0.0
            self._report(amount)


class STT(stt.STT):
    def __init__(self, *, api_key: str, model: str = "pulse", language: str = "en") -> None:
        super().__init__(capabilities=stt.STTCapabilities(streaming=True, interim_results=True))
        self._api_key = api_key
        self._model = model
        self._language = language
        self._session: aiohttp.ClientSession | None = None

    @property
    def model(self) -> str:
        return self._model

    @property
    def provider(self) -> str:
        return "Smallest AI"

    def _ensure_session(self) -> aiohttp.ClientSession:
        if not self._session:
            self._session = utils.http_context.http_session()
        return self._session

    async def _recognize_impl(
        self,
        buffer: AudioBuffer,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS,
    ) -> stt.SpeechEvent:
        lang = language if is_given(language) else self._language
        pcm_bytes = rtc.combine_audio_frames(buffer).data.tobytes()
        try:
            async with self._ensure_session().post(
                url=SMALLEST_BATCH_URL,
                params={"model": self._model, "language": lang},
                data=pcm_bytes,
                headers={"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/octet-stream"},
                timeout=aiohttp.ClientTimeout(total=30, sock_connect=conn_options.timeout),
            ) as res:
                res.raise_for_status()
                data = await res.json()
        except asyncio.TimeoutError as e:
            raise APITimeoutError() from e
        except aiohttp.ClientResponseError as e:
            raise APIStatusError(message=e.message, status_code=e.status, request_id=None, body=None) from e
        except Exception as e:
            raise APIConnectionError() from e

        text = data.get("transcription", "")
        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language=lang, text=text)],
        )

    def stream(
        self,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS,
    ) -> "SpeechStream":
        lang = language if is_given(language) else self._language
        return SpeechStream(
            stt=self,
            conn_options=conn_options,
            api_key=self._api_key,
            model=self._model,
            language=lang,
        )


class SpeechStream(stt.SpeechStream):
    def __init__(self, *, stt: STT, conn_options: APIConnectOptions, api_key: str, model: str, language: str) -> None:
        super().__init__(stt=stt, conn_options=conn_options, sample_rate=SAMPLE_RATE)
        self._api_key = api_key
        self._model = model
        self._language = language
        self._speaking = False
        self._request_id = ""
        self._usage_meter = _AudioUsageMeter(self._on_audio_usage)

    def _on_audio_usage(self, seconds: float) -> None:
        """Sends one incremental usage report to LiveKit. A closed event channel (stream already shut down) must never break the call."""
        try:
            self._event_ch.send_nowait(
                stt.SpeechEvent(
                    type=stt.SpeechEventType.RECOGNITION_USAGE,
                    request_id=self._request_id,
                    alternatives=[],
                    recognition_usage=stt.RecognitionUsage(audio_duration=seconds),
                )
            )
        except Exception:
            logger.debug("smallest usage report dropped (event channel closed)")

    async def _run(self) -> None:
        closing_ws = False

        @utils.log_exceptions(logger=logger)
        async def send_task(ws: aiohttp.ClientWebSocketResponse) -> None:
            nonlocal closing_ws
            # 50ms frames, matching the real Deepgram plugin's chunking of the same input stream.
            samples_50ms = SAMPLE_RATE // 20
            audio_bstream = utils.audio.AudioByteStream(
                sample_rate=SAMPLE_RATE, num_channels=1, samples_per_channel=samples_50ms
            )
            async for data in self._input_ch:
                frames = []
                if isinstance(data, rtc.AudioFrame):
                    frames.extend(audio_bstream.write(data.data.tobytes()))
                elif isinstance(data, self._FlushSentinel):
                    frames.extend(audio_bstream.flush())
                    self._usage_meter.flush()  # end of an utterance: report what was sent so far
                for frame in frames:
                    await ws.send_bytes(frame.data.tobytes())
                    self._usage_meter.push(frame.duration)  # counted only once the frame was actually sent
            closing_ws = True

        @utils.log_exceptions(logger=logger)
        async def recv_task(ws: aiohttp.ClientWebSocketResponse) -> None:
            nonlocal closing_ws
            while True:
                try:
                    msg = await asyncio.wait_for(ws.receive(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                except asyncio.TimeoutError:
                    if closing_ws:
                        return
                    continue

                if msg.type in (aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.CLOSING):
                    if closing_ws or self._session_closed():
                        return
                    raise APIStatusError(message="smallest connection closed unexpectedly", status_code=-1, body=None)
                if msg.type == aiohttp.WSMsgType.ERROR:
                    if closing_ws:
                        return
                    raise APIConnectionError("smallest connection lost") from ws.exception()
                if msg.type != aiohttp.WSMsgType.TEXT:
                    continue

                try:
                    self._process_message(json.loads(msg.data))
                except Exception:
                    pass

                if self._last_is_last:
                    return

        self._last_is_last = False
        ws = await self._connect_ws()
        t0 = time.perf_counter()
        self._report_connection_acquired(time.perf_counter() - t0, False)
        try:
            tasks = [asyncio.create_task(send_task(ws)), asyncio.create_task(recv_task(ws))]
            await asyncio.gather(*tasks)
        finally:
            await utils.aio.gracefully_cancel(*tasks)
            self._usage_meter.flush()  # the tail (under one interval) that no periodic report has carried yet
            await ws.close()

    def _session_closed(self) -> bool:
        session = self._stt._session
        return session is None or session.closed

    async def _connect_ws(self) -> aiohttp.ClientWebSocketResponse:
        url = (
            f"{SMALLEST_STREAM_URL}?model={self._model}&language={self._language}"
            f"&encoding=linear16&sample_rate={SAMPLE_RATE}"
        )
        session = self._stt._ensure_session()
        try:
            return await asyncio.wait_for(
                session.ws_connect(url, headers={"Authorization": f"Bearer {self._api_key}"}, heartbeat=30.0),
                self._conn_options.timeout,
            )
        except asyncio.TimeoutError:
            raise APIConnectionError("failed to connect to smallest ai") from None
        except Exception as e:
            raise APIConnectionError(f"failed to connect to smallest ai ({type(e).__name__})") from None

    def _process_message(self, data: dict) -> None:
        self._request_id = self._request_id or data.get("request_id", "")
        text = data.get("transcript", "")
        is_final = bool(data.get("is_final", False))
        is_last = bool(data.get("is_last", False))

        if text:
            if not self._speaking:
                self._speaking = True
                self._event_ch.send_nowait(stt.SpeechEvent(type=stt.SpeechEventType.START_OF_SPEECH))

            event_type = stt.SpeechEventType.FINAL_TRANSCRIPT if is_final else stt.SpeechEventType.INTERIM_TRANSCRIPT
            self._event_ch.send_nowait(
                stt.SpeechEvent(
                    type=event_type,
                    request_id=self._request_id,
                    alternatives=[stt.SpeechData(language=self._language, text=text)],
                )
            )

        if is_last:
            if self._speaking:
                self._speaking = False
                self._event_ch.send_nowait(stt.SpeechEvent(type=stt.SpeechEventType.END_OF_SPEECH))
            self._last_is_last = True
