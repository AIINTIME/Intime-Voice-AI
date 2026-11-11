"""Blind voice listening test generator (PRD §3.47).

Synthesizes the same counsellor sentences with several voices and saves them under RANDOM file names,
so listeners cannot tell which voice is which. The key that maps file -> voice is written to a separate
`answer_key.csv`; `listening_sheet.csv` is what the native-speaker raters fill in.

Usage (from backend/, with the provider API keys in .env):
  python -m scripts.voice_bakeoff --lang hi \
      --providers inworld-tts-1,inworld-tts-2,cartesia-sonic,sarvam-bulbul,soniox-tts \
      --voices inworld-tts-1=Ashley,inworld-tts-2=Ashley --out bakeoff_hi
  add --with-tags to also render the tagged version for the voices that support tags (Inworld TTS 2,
  Cartesia, Soniox), and --phone to make an 8 kHz telephone-band copy (needs ffmpeg) — judge the phone
  copies, not the laptop ones, because the real call is narrowband.

The sentence file is a STARTER (5 lines per language, non-English lines are drafts needing native
review): extend it to ~20 real counsellor sentences per language before drawing conclusions. Every
sentence goes through the same text normalizer as a live call (₹ amounts, B.Tech, ...).
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import secrets
import shutil
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

DEFAULT_SENTENCES = Path(__file__).with_name("voice_bakeoff_sentences.json")
_MODE_FOR_PROVIDER = {
    "inworld-tts-2": "inworld", "cartesia-sonic": "cartesia", "soniox-tts": "soniox", "elevenlabs-v3": "elevenlabs", "elevenlabs-v4": "elevenlabs",
    "fish-audio-s2": "fishaudio",
}
# Sarvam language_code per sentence-file language, so v3 is not judged on a wrong (en-IN) code. Assamese has none.
_SARVAM_LANGUAGE = {"en": "en-IN", "hi": "hi-IN", "bn": "bn-IN", "or": "od-IN"}
# Default Bulbul v4 Flash voices for the comparison (documented ids; override with --voices). v4 has no
# Odia, Malayalam or Assamese voices, so those languages skip it.
DEFAULT_V4_VOICES = {"en": "simran_en_customer", "hi": "ritu_hi_customer", "bn": "arnab_bn_conversation"}
_EXT = {"audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/pcm": "wav"}


def load_sentences(path: Path, lang: str) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for s in data["sentences"]:
        text = (s.get("text") or {}).get(lang)
        if text:
            out.append({"id": s["id"], "text": text, "tag_prefix": s.get("tag_prefix") or {}})
    return out


def speech_text(sentence: dict, provider_id: str, with_tags: bool) -> tuple[str, bool]:
    """(text to synthesize, whether tags were used). Same clean-up path as a live call."""
    from app.livekit import expressive, tts_normalizer

    text = sentence["text"]
    tagged = False
    mode = _MODE_FOR_PROVIDER.get(provider_id)
    if with_tags and mode and sentence["tag_prefix"].get(mode):
        text = expressive.to_speech_text(sentence["tag_prefix"][mode] + text, mode)
        tagged = True
    return tts_normalizer.normalize_text(text), tagged


def _phone_copy(src: Path) -> Path | None:
    if not shutil.which("ffmpeg"):
        print("ffmpeg not found — skipping the telephone-band copy", file=sys.stderr)
        return None
    dst = src.with_name(src.stem + "_phone.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ar", "8000", "-ac", "1",
         "-af", "highpass=f=300,lowpass=f=3400", str(dst)],
        check=True,
    )
    return dst


def generate(
    sentences: list[dict],
    providers: list[str],
    lang: str,
    out_dir: Path,
    *,
    voices: dict[str, str] | None = None,
    with_tags: bool = False,
    phone: bool = False,
    seed: int | None = None,
    provider_factory: Callable | None = None,
) -> list[dict]:
    """Writes audio + answer_key.csv + listening_sheet.csv; returns the answer-key rows."""
    if provider_factory is None:
        from app.providers.tts.registry import get_tts_provider as provider_factory
    voices = voices or {}
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    rows: list[dict] = []
    for provider_id in providers:
        try:
            provider = provider_factory(provider_id)
        except Exception as e:  # not configured / unknown: say so and continue with the rest
            print(f"skipping {provider_id}: {e}", file=sys.stderr)
            continue
        voice = voices.get(provider_id)
        if provider_id == "sarvam-bulbul-v4" and not voice:
            voice = DEFAULT_V4_VOICES.get(lang)
            if not voice:
                print(f"skipping {provider_id}: Bulbul v4 Flash has no voice for '{lang}'", file=sys.stderr)
                continue
        variants = [False, True] if with_tags and provider_id in _MODE_FOR_PROVIDER else [False]
        for sentence in sentences:
            for want_tags in variants:
                text, tagged = speech_text(sentence, provider_id, want_tags)
                if want_tags and not tagged:
                    continue  # no tag prefix for this sentence/provider
                try:
                    extra = {"language": _SARVAM_LANGUAGE.get(lang)} if provider_id.startswith("sarvam-bulbul") else {}
                    audio, content_type = provider.synthesize(text, voice, **extra)
                except Exception as e:
                    print(f"{provider_id} failed on {sentence['id']}: {e}", file=sys.stderr)
                    continue
                clip_id = secrets.token_hex(4)
                path = out_dir / f"{clip_id}.{_EXT.get(content_type.split(';')[0], 'mp3')}"
                path.write_bytes(audio)
                if phone:
                    _phone_copy(path)
                rows.append({
                    "clip": path.name, "sentence": sentence["id"], "lang": lang, "provider": provider_id,
                    "voice": voice or "", "tags": "yes" if tagged else "no", "text": text,
                })
    with (out_dir / "answer_key.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["clip", "sentence", "lang", "provider", "voice", "tags", "text"])
        w.writeheader()
        w.writerows(rows)
    sheet = [{"clip": r["clip"], "sentence": r["sentence"]} for r in rows]
    rng.shuffle(sheet)
    with (out_dir / "listening_sheet.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["clip", "sentence", "human_or_ai", "would_keep_talking_1_to_5", "notes"])
        w.writeheader()
        for r in sheet:
            w.writerow({**r, "human_or_ai": "", "would_keep_talking_1_to_5": "", "notes": ""})
    return rows


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lang", required=True, help="en, hi, bn, or, as (as in the sentence file)")
    ap.add_argument("--providers", required=True, help="comma-separated dropdown ids, e.g. inworld-tts-2,sarvam-bulbul")
    ap.add_argument("--voices", default="", help="provider=voiceId pairs, comma-separated")
    ap.add_argument("--sentences", type=Path, default=DEFAULT_SENTENCES)
    ap.add_argument("--out", type=Path, default=Path("bakeoff_out"))
    ap.add_argument("--with-tags", action="store_true")
    ap.add_argument("--phone", action="store_true")
    ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args()
    voices = dict(p.split("=", 1) for p in a.voices.split(",") if "=" in p)
    rows = generate(
        load_sentences(a.sentences, a.lang), [p.strip() for p in a.providers.split(",") if p.strip()], a.lang,
        a.out, voices=voices, with_tags=a.with_tags, phone=a.phone, seed=a.seed,
    )
    print(f"wrote {len(rows)} clips to {a.out} (answer key: answer_key.csv — keep it away from the raters)")


if __name__ == "__main__":
    main()
