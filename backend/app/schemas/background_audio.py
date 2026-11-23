from typing import Literal

from app.schemas.base import CamelModel

BackgroundAudioCategory = Literal["ambient", "thinking"]

# Friendly labels for livekit.agents.voice.background_audio.BuiltinAudioClip members, and which of
# the real BackgroundAudioPlayer(ambient_sound=..., thinking_sound=...) categories each belongs to
# — confirmed directly against the installed livekit-agents==1.8.2 package (the enum ships exactly
# these seven real, bundled .ogg files; nothing here is invented or hosted externally).
CLIP_CATALOG: dict[str, dict[str, str]] = {
    "OFFICE_AMBIENCE": {"label": "Office Ambience", "category": "ambient"},
    "CITY_AMBIENCE": {"label": "City Ambience", "category": "ambient"},
    "FOREST_AMBIENCE": {"label": "Forest Ambience", "category": "ambient"},
    "CROWDED_ROOM": {"label": "Crowded Room", "category": "ambient"},
    "KEYBOARD_TYPING": {"label": "Keyboard Typing", "category": "thinking"},
    "KEYBOARD_TYPING2": {"label": "Keyboard Typing 2", "category": "thinking"},
    "HOLD_MUSIC": {"label": "Hold Music", "category": "thinking"},
}


class BackgroundAudioClipOut(CamelModel):
    name: str
    label: str
    category: BackgroundAudioCategory


class BackgroundAudioClipListResponse(CamelModel):
    clips: list[BackgroundAudioClipOut]
