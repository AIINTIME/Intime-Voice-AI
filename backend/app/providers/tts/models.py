"""One place that names the exact TTS model each provider uses, shared by live calls
(app/livekit/provider_mapping.py) and the preview/sample adapters (registry.py). Pinned on purpose: when a
model is not named, the vendor plugin picks its own default, and a plugin update could then change the voice
of every agent without any code change. Change a value here deliberately, never by upgrading a package."""

INWORLD_MODEL = "inworld-tts-1.5-max"
INWORLD_TTS2_MODEL = "inworld-tts-2"  # the only Inworld model that understands expression tags
ELEVENLABS_MODEL = "eleven_flash_v2_5"
# Eleven v3 Conversational: ElevenLabs' realtime v3 (about 165 ms median per their docs); takes audio tags like
# [sighs]. Synthesized through their text-to-dialogue API (the installed plugin routes every eleven_v3* model there).
ELEVENLABS_V3_MODEL = "eleven_v3_conversational"
OPENAI_TTS_MODEL = "tts-1"
OPENAI_TTS_HD_MODEL = "tts-1-hd"
OPENAI_MINI_TTS_MODEL = "gpt-4o-mini-tts"
CARTESIA_MODEL = "sonic-3.6"
SARVAM_MODEL = "bulbul:v3"
# Bulbul v4 Flash: no tags; expressiveness is chosen through the voice id (<name>_<lang>_<style>).
SARVAM_V4_MODEL = "bulbul:v4-flash"
SONIOX_MODEL = "tts-rt-v2"
# Fish Audio S2.1 Pro: the production model per their docs; understands free-form [bracket] cues like [sighing].
FISH_MODEL = "s2.1-pro"
