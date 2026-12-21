"""Expressive voice layer (PRD §3.47): which voices get tags, tag conversion, tags never spoken aloud
or stored, the OpenAI steering note, Inworld TTS 2 wiring and the listening-test script."""

import asyncio
import csv
import importlib.util
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
from app.livekit import expressive as ex
from llm_helpers import SP

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")
provider_mapping = pytest.importorskip("app.livekit.provider_mapping", reason="requires livekit-agents + plugins")


def _row(**o):
    base = dict(
        id="a1", expressive_enabled=True, tts_primary_voice="inworld-tts-2", tts_fallback_voice=None,
        tts_style_note=None, primary_language="Hindi", languages=[], stt_language=None,
    )
    base.update(o)
    return SimpleNamespace(**base)


# ---------- which voices get what ----------

@pytest.mark.parametrize(
    "provider,mode",
    [("inworld-tts-2", "inworld"), ("cartesia-sonic", "cartesia"), ("soniox-tts", "soniox"),
     ("elevenlabs-v3", "elevenlabs"), ("elevenlabs-v4", "elevenlabs"), ("openai-gpt-4o-mini-tts", "openai_note")],
)
def test_supported_voices_resolve_to_their_mode(provider, mode):
    assert ex.resolve_mode(_row(tts_primary_voice=provider)) == (mode, None)


@pytest.mark.parametrize(
    "provider",
    ["inworld-tts-1", "openai-tts", "openai-tts-hd", "deepgram-aura", "google-tts", "sarvam-bulbul", "sarvam-bulbul-v4", "elevenlabs", None],
)
def test_unsupported_voices_get_nothing_even_with_the_switch_on(provider):
    row = _row(tts_primary_voice=provider)
    assert ex.resolve_mode(row) == (None, "provider_unsupported")
    assert ex.prompt_block(row) is None            # the LLM is never taught tags...
    assert ex.openai_note(row) is None             # ...and no steering note is sent
    assert ex.apply_to_prompt("Base.", row) == "Base."


def test_switch_off_is_a_complete_no_op():
    row = _row(expressive_enabled=False)
    assert ex.resolve_mode(row) == (None, None)
    assert ex.apply_to_prompt("Base.", row) == "Base."


def test_a_different_fallback_voice_switches_tags_off():
    row = _row(tts_fallback_voice="openai-tts")
    assert ex.resolve_mode(row) == (None, "fallback_differs")
    assert ex.prompt_block(row) is None
    assert ex.resolve_mode(_row(tts_fallback_voice="inworld-tts-2")) == ("inworld", None)  # same voice is fine


def test_openai_note_default_custom_and_not_blocked_by_fallback():
    assert ex.openai_note(_row(tts_primary_voice="openai-gpt-4o-mini-tts")) == ex.DEFAULT_OPENAI_NOTE
    custom = _row(tts_primary_voice="openai-gpt-4o-mini-tts", tts_style_note="  slow and kind  ")
    assert ex.openai_note(custom) == "slow and kind"
    assert ex.prompt_block(custom) is None         # no tags for this one
    assert ex.openai_note(_row(tts_primary_voice="openai-gpt-4o-mini-tts", tts_fallback_voice="openai-tts"))


# ---------- the system-prompt block ----------

def test_livekit_dialect_blocks_teach_expr_tags_and_say_use_sparingly():
    for provider in ("inworld-tts-2", "cartesia-sonic"):
        block = ex.prompt_block(_row(tts_primary_voice=provider))
        assert "<expr" in block and "sparingly" in block and "only symbols you may use" in block


def test_soniox_block_lists_only_documented_english_tags():
    block = ex.prompt_block(_row(tts_primary_voice="soniox-tts"))
    for tag in ("[happy]", "[calm]", "[sighs]", "[pause]", "[long pause]"):
        assert tag in block
    assert "<expr" not in block and "English" in block


def test_apply_to_prompt_appends_after_the_existing_prompt():
    out = ex.apply_to_prompt("Base prompt.", _row(tts_primary_voice="soniox-tts"))
    assert out.startswith("Base prompt.") and "Expressive voice" in out


# ---------- converting tags for the voice ----------

SAMPLE = 'Namaste. <expr type="expression" label="empathetic"/> Do marks se rah jaana. <expr type="sound" label="sigh"/> <expr type="break" label="500ms"/> Par options hain.'


def test_inworld_tags_become_native_brackets_and_breaks():
    out = ex.to_speech_text(SAMPLE, "inworld")
    assert "[empathetic]" in out and "[sigh]" in out and '<break time="500ms"/>' in out and "<expr" not in out


def test_cartesia_tags_become_emotion_and_break_tags():
    out = ex.to_speech_text(SAMPLE, "cartesia")
    assert '<emotion value="empathetic"/>' in out and "<expr" not in out
    assert "sigh" not in out  # Cartesia has no non-verbal sounds: the sound tag is dropped, never spoken


def test_soniox_keeps_known_tags_and_drops_invented_ones():
    out = ex.to_speech_text("[calm] Theek hai. [smile] Dekhte hain [pause] ok [long pause] bye [3] [a b c d e f g h i j k l m n o p q r s t u v w x]", "soniox")
    assert "[calm]" in out and "[pause]" in out and "[long pause]" in out
    assert "[smile]" not in out
    assert "[3]" in out  # digits are not tag-shaped: ordinary brackets survive


def test_stray_framework_tags_are_never_spoken_for_any_mode():
    for mode in (None, "soniox", "openai_note"):
        assert "<expr" not in ex.to_speech_text('Hi <expr type="sound" label="laugh"/> there', mode)
        assert "expr" not in ex.to_speech_text('Hi </expr> there', mode)


def test_plain_text_is_unchanged_by_every_mode():
    for mode in (None, "inworld", "cartesia", "soniox"):
        assert ex.to_speech_text("Namaste, aap kaise hain?", mode) == "Namaste, aap kaise hain?"


# ---------- streaming: tags split across chunks ----------

def _run(mode, chunks):
    async def gen():
        for c in chunks:
            yield c

    async def go():
        return "".join([p async for p in ex.make_expressive_transform(mode)(gen())])

    return asyncio.run(go())


def test_inworld_tag_split_across_chunks_is_converted_whole():
    out = _run("inworld", ['Hi. <expr type="exp', 'ression" label="calm"/> Dekhiye ', '<expr type="sound" lab', 'el="sigh"/> theek hai.'])
    assert "[calm]" in out and "[sigh]" in out and "<expr" not in out and "label" not in out


def test_soniox_bracket_tag_split_across_chunks_stays_whole():
    out = _run("soniox", ["Theek. [ha", "ppy] Dhanyavad [lo", "ng pause] bye"])
    assert out == "Theek. [happy] Dhanyavad [long pause] bye"


def test_unclosed_tag_at_end_of_stream_is_flushed_not_lost():
    out = _run("inworld", ["Hi <expr type=", '"sound'])
    assert out.strip() == "Hi" and "expr" not in out  # a tag cut off at the end is dropped, never spoken
    out = _run(None, ["Price < 5 and more"])
    assert out == "Price < 5 and more"  # a lone "<" in prose passes through at the end


def test_stray_strip_mode_removes_expr_but_keeps_prose():
    out = _run(None, ["Hello <expr type=", '"sound" label="laugh"/> there'])
    assert "expr" not in out and out.split() == ["Hello", "there"]


# ---------- transcript ----------

def test_transcript_has_no_tags_of_any_vendor():
    assert ex.clean_transcript('Hi <expr type="sound" label="laugh"/> there') == "Hi there"
    assert ex.clean_transcript('Hi <emotion value="calm"/> there <break time="500ms"/> ok') == "Hi there ok"
    assert ex.clean_transcript("[calm] Theek hai [sighs] ji") == "Theek hai ji"
    assert ex.clean_transcript("Plain sentence, price [1].") == "Plain sentence, price [1]."


def test_recorder_cleans_assistant_text_only():
    handlers = {}
    session = MagicMock()
    session.on.side_effect = lambda name: (lambda fn: handlers.setdefault(name, fn) or fn)
    log: list[dict] = []
    agent_session.record_conversation_transcript(session, log)
    item = lambda role, text: SimpleNamespace(item=SimpleNamespace(role=role, text_content=text), created_at=1.0)
    handlers["conversation_item_added"](item("assistant", "[calm] Theek hai [sighs] ji"))
    handlers["conversation_item_added"](item("user", "bracket [calm] from the caller"))
    assert log[0]["content"] == "Theek hai ji" and log[1]["content"] == "bracket [calm] from the caller"


# ---------- TTS construction ----------

def test_inworld_tts2_leaf_uses_its_pinned_model_and_never_passes_temperature():
    with patch.object(provider_mapping.inworld, "TTS") as tts:
        provider_mapping._build_tts_leaf(
            SP("tts", "inworld-tts-2"), "Ashley", provider_mapping._TTSTuning(speaking_rate=1.1, temperature=0.9, language="hi")
        )
    kwargs = tts.call_args.kwargs
    assert kwargs["model"] == "inworld-tts-2" and kwargs["voice"] == "Ashley"
    assert "temperature" not in kwargs and kwargs["speaking_rate"] == 1.1


def test_inworld_tts1_still_uses_1_5_max_with_temperature():
    with patch.object(provider_mapping.inworld, "TTS") as tts:
        provider_mapping._build_tts_leaf(SP("tts", "inworld-tts-1"), "Ashley", provider_mapping._TTSTuning(temperature=0.9))
    assert tts.call_args.kwargs["model"] == "inworld-tts-1.5-max" and tts.call_args.kwargs["temperature"] == 0.9


def test_steering_note_reaches_only_the_openai_mini_voice():
    with patch.object(provider_mapping.openai, "TTS") as tts:
        provider_mapping._build_tts_leaf(SP("tts", "openai-gpt-4o-mini-tts"), "ash", provider_mapping._TTSTuning(instructions="warm"))
        assert tts.call_args.kwargs["instructions"] == "warm"
        provider_mapping._build_tts_leaf(SP("tts", "openai-tts"), "ash", provider_mapping._TTSTuning(instructions="warm"))
        assert "instructions" not in tts.call_args.kwargs
        provider_mapping._build_tts_leaf(SP("tts", "openai-tts-hd"), "ash", provider_mapping._TTSTuning(instructions="warm"))
        assert "instructions" not in tts.call_args.kwargs
        provider_mapping._build_tts_leaf(SP("tts", "openai-gpt-4o-mini-tts"), "ash", provider_mapping._TTSTuning())
        assert "instructions" not in tts.call_args.kwargs


def test_catalog_lists_inworld_tts2_and_keeps_tts1_on_its_own_model():
    from app.providers.tts.registry import CATALOG, _HAS_ADAPTER, _SUPPORTS_STREAMING

    assert CATALOG["inworld-tts-2"]["label"] == "Inworld — TTS 2"
    assert "inworld-tts-2" in _HAS_ADAPTER and "inworld-tts-2" in _SUPPORTS_STREAMING
    assert CATALOG["inworld-tts-1"]["label"] == "Inworld — TTS 1.5 Max"


# ---------- session wiring ----------

def _build_session(row):
    captured = {}
    row = SimpleNamespace(
        turn_detection_model="none", endpointing_mode="fixed", endpointing_min_ms=400, endpointing_max_ms=1000,
        wait_for_more_input=False, adaptive_interruption=False, interruption_min_duration_sec=0.5,
        interruption_min_words=1, **vars(row),
    )
    with patch.object(agent_session.agents, "AgentSession", side_effect=lambda **kw: captured.update(kw) or MagicMock()), \
         patch.object(agent_session, "_resolve_turn_detection", return_value=None), \
         patch.object(agent_session, "_resolve_endpointing", return_value=None):
        agent_session.build_session(row, MagicMock())
    return captured.get("tts_text_transforms")


def test_session_installs_tag_transform_before_the_normalizer():
    transforms = _build_session(_row(tts_primary_voice="inworld-tts-2"))
    assert transforms[:2] == ["filter_markdown", "filter_emoji"] and len(transforms) == 4 and all(callable(t) for t in transforms[2:])


def test_unsupported_voice_with_switch_on_still_strips_stray_tags():
    transforms = _build_session(_row(tts_primary_voice="deepgram-aura"))
    stripper = transforms[2]

    async def go():
        async def gen():
            yield 'Hello <expr type="sound" label="laugh"/> there'
        return "".join([p async for p in stripper(gen())])

    assert "<expr" not in asyncio.run(go())


def test_switch_off_adds_no_expressive_transform():
    transforms = _build_session(_row(expressive_enabled=False))
    assert len(transforms) == 3  # builtins + the number normalizer only


# ---------- greeting cache key ----------

def test_greeting_cache_key_changes_with_the_steering_note():
    from app.livekit import greeting_audio as ga

    base = dict(welcome_message="Hi", tts_primary_voice="openai-gpt-4o-mini-tts", tts_primary_voice_id="ash",
                tts_speaking_rate=1.0, tts_temperature=1.0, tts_emotions=[], tts_fallback_language=None,
                expressive_enabled=True)
    a = ga.cache_key_for_agent(SimpleNamespace(**base, tts_style_note="warm"), "Hi", "hindi")
    b = ga.cache_key_for_agent(SimpleNamespace(**base, tts_style_note="stern"), "Hi", "hindi")
    assert a != b


# ---------- model / schema / migration ----------

def test_agent_defaults_are_off():
    from app.models.agent import Agent
    from app.schemas.agent import AgentBase, AgentUpdate

    col = Agent.__table__.c.expressive_enabled
    assert col.server_default.arg == "false" and col.nullable is False
    assert Agent.__table__.c.tts_style_note.nullable is True
    assert AgentBase.model_fields["expressive_enabled"].default is False
    assert AgentUpdate.model_fields["expressive_enabled"].default is None


# ---------- listening-test script ----------

def _load_script():
    path = Path(__file__).resolve().parents[1] / "scripts" / "voice_bakeoff.py"
    spec = importlib.util.spec_from_file_location("voice_bakeoff", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class FakeProvider:
    def __init__(self, pid):
        self.pid, self.texts = pid, []

    def synthesize(self, text, voice):
        self.texts.append(text)
        return (f"AUDIO-{self.pid}".encode(), "audio/mpeg")


def test_bakeoff_clips_are_blind_and_keyed_separately(tmp_path):
    bo = _load_script()
    sentences = bo.load_sentences(bo.DEFAULT_SENTENCES, "hi")
    assert len(sentences) == 5
    fakes = {}

    def factory(pid):
        if pid == "broken":
            raise RuntimeError("not configured")
        return fakes.setdefault(pid, FakeProvider(pid))

    rows = bo.generate(sentences, ["inworld-tts-1", "inworld-tts-2", "broken"], "hi", tmp_path, with_tags=True,
                       provider_factory=factory, seed=1)
    files = sorted(p.name for p in tmp_path.iterdir() if p.suffix == ".mp3")
    assert len(files) == len(rows) > 0
    assert all("inworld" not in name and "tts" not in name for name in files)      # names reveal nothing
    key = list(csv.DictReader((tmp_path / "answer_key.csv").open(encoding="utf-8")))
    assert {r["provider"] for r in key} == {"inworld-tts-1", "inworld-tts-2"}       # broken one skipped
    assert any(r["tags"] == "yes" for r in key if r["provider"] == "inworld-tts-2")
    assert all(r["tags"] == "no" for r in key if r["provider"] == "inworld-tts-1")  # TTS 1.5 has no tags
    sheet = list(csv.DictReader((tmp_path / "listening_sheet.csv").open(encoding="utf-8")))
    assert len(sheet) == len(key) and set(sheet[0]) >= {"clip", "human_or_ai", "would_keep_talking_1_to_5"}
    assert all("provider" not in s for s in sheet)                                  # the sheet never names the voice


def test_bakeoff_text_goes_through_the_live_call_normalizer(tmp_path):
    bo = _load_script()
    fee = [s for s in bo.load_sentences(bo.DEFAULT_SENTENCES, "en") if s["id"] == "fee_answer"][0]
    text, tagged = bo.speech_text(fee, "inworld-tts-1", with_tags=False)
    assert "₹" not in text and "B tech" in text and not tagged


def test_bakeoff_tags_only_for_voices_that_support_them():
    bo = _load_script()
    s = [s for s in bo.load_sentences(bo.DEFAULT_SENTENCES, "en") if s["id"] == "worried_parent"][0]
    text, tagged = bo.speech_text(s, "soniox-tts", with_tags=True)
    assert tagged and text.startswith("[calm] [sighs]")
    text, tagged = bo.speech_text(s, "sarvam-bulbul", with_tags=True)
    assert not tagged and "[" not in text and "<" not in text
