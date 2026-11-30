"""H17 S6: pronunciation lexicon (written before the code)."""

from __future__ import annotations

import pytest

from app.dynamics.lexicon import Lexicon, LexiconStore, make_lexicon_transform

ENTRIES = {"BHK": "bee aitch kay", "EMI": "ee em eye"}


def test_s6_latin_terms_are_replaced():
    lex = Lexicon(ENTRIES, "v1")
    assert lex.apply("The 3 BHK has an EMI plan") == "The 3 bee aitch kay has an ee em eye plan"


def test_latin_terms_match_regardless_of_case():
    assert Lexicon(ENTRIES, "v1").apply("a bhk and an Emi") == "a bee aitch kay and an ee em eye"


def test_hindi_script_term_ending_in_a_vowel_sign_matches():
    lex = Lexicon({"बीएचके": "bee aitch kay"}, "v1")  # ends in the vowel sign "े"
    assert lex.apply("मुझे दो बीएचके चाहिए") == "मुझे दो bee aitch kay चाहिए"
    assert lex.apply("बीएचके") == "bee aitch kay"
    assert lex.apply("(बीएचके)") == "(bee aitch kay)"


def test_hindi_term_does_not_match_inside_a_longer_word():
    lex = Lexicon({"बीएचके": "bee aitch kay"}, "v1")
    assert lex.apply("बीएचकेएस") == "बीएचकेएस"
    assert lex.apply("अबीएचके") == "अबीएचके"


def test_bengali_term_matches_and_respects_word_edges():
    lex = Lexicon({"বিএইচকে": "bee aitch kay", "ইএমআই": "ee em eye"}, "v1")
    assert lex.apply("আমার ইএমআই কত") == "আমার ee em eye কত"
    assert lex.apply("আমার বিএইচকে ফ্ল্যাট") == "আমার bee aitch kay ফ্ল্যাট"
    assert lex.apply("ইএমআইগুলো") == "ইএমআইগুলো"  # a longer word that merely starts with the term


def test_latin_term_does_not_match_inside_a_longer_word():
    lex = Lexicon(ENTRIES, "v1")
    assert lex.apply("BHKS and ABHK and EMIs") == "BHKS and ABHK and EMIs"


def test_term_next_to_digits_or_punctuation_matches():
    lex = Lexicon(ENTRIES, "v1")
    assert lex.apply("3BHK,") == "3BHK,"  # glued to a digit: part of one token, left alone
    assert lex.apply("(BHK)") == "(bee aitch kay)"
    assert lex.apply("BHK.") == "bee aitch kay."


def test_longer_terms_are_replaced_first():
    lex = Lexicon({"EMI": "ee em eye", "EMI plan": "installment plan"}, "v1")
    assert lex.apply("the EMI plan and the EMI") == "the installment plan and the ee em eye"


def test_replaced_text_is_never_replaced_again():
    lex = Lexicon({"BHK": "bee aitch kay", "bee": "B", "kay": "K"}, "v1")
    assert lex.apply("BHK bee") == "bee aitch kay B"


def test_regex_special_characters_in_terms_are_literal():
    lex = Lexicon({"C++": "see plus plus", "a.b": "a dot b"}, "v1")
    assert lex.apply("I use C++ and a.b daily") == "I use see plus plus and a dot b daily"
    assert lex.apply("axb") == "axb"


def test_empty_lexicon_and_empty_text_are_safe():
    assert Lexicon({}, "v1").apply("anything BHK") == "anything BHK"
    assert Lexicon(ENTRIES, "v1").apply("") == ""


def test_blank_terms_are_ignored():
    assert Lexicon({"": "x", "  ": "y", "BHK": "bee aitch kay"}, "v1").apply("BHK") == "bee aitch kay"


def test_stt_keywords_are_the_terms():
    assert sorted(Lexicon(ENTRIES, "v1").stt_keywords()) == ["BHK", "EMI"]


def test_version_is_kept():
    assert Lexicon(ENTRIES, "v7").version == "v7"


# ---- streaming transform ---------------------------------------------------------------------------------------------------
async def _run(transform, chunks):
    async def src():
        for c in chunks:
            yield c

    return "".join([c async for c in transform(src())])


async def test_transform_replaces_a_term_split_across_chunks():
    lex = Lexicon(ENTRIES, "v1")
    transform = make_lexicon_transform(lambda: lex)
    assert await _run(transform, ["mujhe 3 B", "HK chahiye, EM", "I plan hai"]) == "mujhe 3 bee aitch kay chahiye, ee em eye plan hai"


async def test_transform_passes_text_through_with_no_lexicon():
    transform = make_lexicon_transform(lambda: None)
    assert await _run(transform, ["hello ", "BHK"]) == "hello BHK"


async def test_transform_fails_open_when_the_lexicon_raises():
    def boom():
        raise RuntimeError("db down")

    transform = make_lexicon_transform(boom)
    assert await _run(transform, ["hello ", "BHK"]) == "hello BHK"


async def test_transform_flushes_the_last_word():
    lex = Lexicon(ENTRIES, "v1")
    assert await _run(make_lexicon_transform(lambda: lex), ["it is a BHK"]) == "it is a bee aitch kay"


# ---- versioned store, no deploy needed ------------------------------------------------------------------------------------
class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


def test_store_picks_up_a_new_version_after_the_ttl_without_a_restart():
    data = {"version": "v1", "entries": {"BHK": "bee aitch kay"}}
    calls = []

    def fetch(tenant):
        calls.append(tenant)
        return data["version"], dict(data["entries"])

    clock = Clock()
    store = LexiconStore(fetch, ttl_s=30, clock=clock)
    assert store.get("t1").apply("BHK") == "bee aitch kay" and store.get("t1").version == "v1"
    data.update(version="v2", entries={"BHK": "B H K"})
    clock.t = 10
    assert store.get("t1").version == "v1"  # still cached
    assert len(calls) == 1
    clock.t = 31
    assert store.get("t1").version == "v2" and store.get("t1").apply("BHK") == "B H K"


def test_store_is_per_tenant():
    def fetch(tenant):
        return f"v-{tenant}", {"BHK": f"bee-{tenant}"}

    store = LexiconStore(fetch, ttl_s=30, clock=Clock())
    assert store.get("a").apply("BHK") == "bee-a" and store.get("b").apply("BHK") == "bee-b"


def test_store_keeps_the_last_good_lexicon_when_a_refresh_fails():
    state = {"fail": False}

    def fetch(tenant):
        if state["fail"]:
            raise RuntimeError("db down")
        return "v1", {"BHK": "bee aitch kay"}

    clock = Clock()
    store = LexiconStore(fetch, ttl_s=30, clock=clock)
    assert store.get("t").version == "v1"
    state["fail"] = True
    clock.t = 100
    assert store.get("t").apply("BHK") == "bee aitch kay"  # stale but safe


def test_store_returns_an_empty_lexicon_when_the_first_fetch_fails():
    def fetch(tenant):
        raise RuntimeError("db down")

    lex = LexiconStore(fetch, ttl_s=30, clock=Clock()).get("t")
    assert lex.apply("BHK") == "BHK" and lex.version == ""


def test_store_with_no_tenant_returns_an_empty_lexicon():
    assert LexiconStore(lambda t: ("v", {"BHK": "x"}), ttl_s=30, clock=Clock()).get(None).apply("BHK") == "BHK"


# ---- a term followed by a combining vowel sign is still inside a longer word ---------------------------------------------------
def test_hindi_term_followed_by_a_vowel_sign_is_not_matched():
    lex = Lexicon({"घर": "house"}, "v1")
    assert lex.apply("घरों") == "घरों"  # "ों" are combining marks that continue the word
    assert lex.apply("घर बड़ा है") == "house बड़ा है"


def test_bengali_term_followed_by_a_vowel_sign_is_not_matched():
    lex = Lexicon({"ঘর": "house"}, "v1")
    assert lex.apply("ঘরের") == "ঘরের"
    assert lex.apply("ঘর বড়") == "house বড়"


def test_a_term_after_a_vowel_sign_word_edge_still_matches():
    lex = Lexicon({"बीएचके": "bee aitch kay"}, "v1")
    assert lex.apply("दो बीएचके।") == "दो bee aitch kay।"
