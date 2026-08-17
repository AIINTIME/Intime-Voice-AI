"""Spike step 3: place ONE real outbound call through the Vobiz trunk and, if answered, speak a
test phrase into it via real TTS audio over RTP. This is the actual de-risking test — it proves
we can get audio into a live call, not just that signaling/registration works.

Costs a real minute and rings a real phone. Run explicitly and only with authorization.
"""

import audioop
import io
import os
import sys
import time

from dotenv import load_dotenv

load_dotenv()

from openai import OpenAI
from pyVoIP.VoIP.VoIP import CallState, InvalidStateError, VoIPPhone

HOST = os.environ["VOBIZ_OUTBOUND_SIP_HOST"]
USERNAME = os.environ["VOBIZ_OUTBOUND_SIP_USERNAME"]
PASSWORD = os.environ["VOBIZ_OUTBOUND_SIP_PASSWORD"]
OPENAI_API_KEY = os.environ["OPENAI_API_KEY"]

DESTINATION = sys.argv[1] if len(sys.argv) > 1 else None
TEST_PHRASE = (
    "Hello, this is a test call from the Intime Voice AI platform. "
    "If you can hear this clearly, the outbound audio pipeline is working."
)


def synthesize_ulaw_frames(text: str) -> bytes:
    """Real OpenAI TTS -> resample 24kHz to 8kHz -> encode to G.711 u-law (what the trunk negotiates)."""
    client = OpenAI(api_key=OPENAI_API_KEY)
    response = client.audio.speech.create(model="tts-1", voice="alloy", input=text, response_format="pcm")
    pcm_24k = response.content  # raw 16-bit mono PCM @ 24kHz

    pcm_8k, _ = audioop.ratecv(pcm_24k, 2, 1, 24000, 8000, None)
    ulaw = audioop.lin2ulaw(pcm_8k, 2)
    return ulaw


def main():
    if not DESTINATION:
        print("Usage: python scripts/sip_outbound_call_spike.py <destination_number>")
        sys.exit(1)

    print("Pre-generating test phrase audio via OpenAI TTS...")
    audio = synthesize_ulaw_frames(TEST_PHRASE)
    print(f"Generated {len(audio)} bytes of u-law audio (~{len(audio) / 8000:.1f}s)")

    print(f"\nRegistering to {HOST} as {USERNAME}...")
    phone = VoIPPhone(HOST, 5060, USERNAME, PASSWORD, myIP="0.0.0.0", sipPort=5070)
    phone.start()
    time.sleep(1)
    print(f"Phone status: {phone.get_status()}")

    call = None
    try:
        print(f"\nDialing {DESTINATION}...")
        call = phone.call(DESTINATION)

        deadline = time.time() + 30
        last_state = None
        while time.time() < deadline:
            if call.state != last_state:
                print(f"Call state: {call.state}")
                last_state = call.state
            if call.state == CallState.ANSWERED:
                break
            if call.state == CallState.ENDED:
                print("Call ended before being answered.")
                return
            time.sleep(0.3)
        else:
            print("Timed out waiting for answer.")
            return

        print("\nCall answered! Streaming test phrase over RTP...")
        frame_size = 160  # 20ms of u-law @ 8kHz
        frames_sent = 0
        for i in range(0, len(audio), frame_size):
            chunk = audio[i : i + frame_size]
            call.write_audio(chunk)
            frames_sent += 1
            time.sleep(0.02)
        print(f"Sent {frames_sent} RTP frames ({frames_sent * 0.02:.1f}s of audio).")

        print("Listening briefly for any audio coming back (proves duplex)...")
        try:
            received = call.read_audio(length=160, blocking=True)
            print(f"Received {len(received)} bytes back from the far end.")
        except Exception as e:
            print(f"No audio read back (non-fatal): {e}")

        time.sleep(1)
        print("\nHanging up.")
        call.hangup()

    except InvalidStateError as e:
        print(f"Call failed (invalid state): {e}")
    except Exception as e:
        print(f"Call failed: {type(e).__name__}: {e}")
        if call is not None:
            try:
                call.hangup()
            except Exception:
                pass
    finally:
        time.sleep(1)
        phone.stop()
        print("Phone stopped.")


if __name__ == "__main__":
    main()
