"""One place that names the exact TTS model each provider uses, shared by live calls
(app/livekit/provider_mapping.py) and the preview/sample adapters (registry.py). Pinned on purpose: when a
model is not named, the vendor plugin picks its own default, and a plugin update could then change the voice
of every agent without any code change. Change a value here deliberately, never by upgrading a package."""

INWORLD_MODEL = "inworld-tts-1.5-max"
ELEVENLABS_MODEL = "eleven_flash_v2_5"
OPENAI_TTS_MODEL = "tts-1"
OPENAI_TTS_HD_MODEL = "tts-1-hd"
OPENAI_MINI_TTS_MODEL = "gpt-4o-mini-tts"
CARTESIA_MODEL = "sonic-3.6"
SARVAM_MODEL = "bulbul:v3"
SONIOX_MODEL = "tts-rt-v2"
