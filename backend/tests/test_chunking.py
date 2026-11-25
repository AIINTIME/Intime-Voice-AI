"""The sentence-aware Knowledge Base chunker (app/services/chunking.py)."""

import re

import pytest

from app.services.chunking import _split_sentences, chunk_text

ENDS = tuple(".!?…।॥۔؟")


def _words(text: str) -> list[str]:
    return text.split()


def _ends_at_sentence_end(chunk: str) -> bool:
    return chunk.rstrip("\"'”’)]}»").endswith(ENDS)


# ---------------------------------------------------------------- the basics

@pytest.mark.parametrize("text", ["", "   ", "\n\n\t \n"])
def test_empty_or_blank_input_gives_no_chunks(text):
    assert chunk_text(text) == []


def test_short_text_is_one_chunk_unchanged():
    assert chunk_text("A 5 kg bag costs Rs 900.") == ["A 5 kg bag costs Rs 900."]


def test_chunk_size_must_be_positive():
    with pytest.raises(ValueError):
        chunk_text("hello", chunk_size=0)


def test_a_paragraph_of_short_sentences_never_ends_mid_sentence():
    sentences = [f"Item {i} costs Rs {i * 10 + 5} for a standard pack." for i in range(1, 80)]
    chunks = chunk_text(" ".join(sentences))
    assert len(chunks) > 3
    assert all(_ends_at_sentence_end(c) for c in chunks), [c[-30:] for c in chunks if not _ends_at_sentence_end(c)]
    assert all(len(c) <= 800 for c in chunks)


def test_the_old_chunker_cut_mid_sentence_and_this_one_does_not():
    text = " ".join(f"Sentence number {i} says something useful about the product." for i in range(60))
    old_style = [text[s : s + 800].strip() for s in range(0, len(text), 700)]
    assert any(not _ends_at_sentence_end(c) for c in old_style[:-1])
    assert all(_ends_at_sentence_end(c) for c in chunk_text(text))


# ---------------------------------------------------------------- full stops that are not sentence ends

@pytest.mark.parametrize(
    "text,expected",
    [
        ("The price is Rs. 900.50 today. Next item.", ["The price is Rs. 900.50 today.", "Next item."]),
        ("He has a B.Tech degree. He works here.", ["He has a B.Tech degree.", "He works here."]),
        ("Ask Dr. Rao about it. He knows.", ["Ask Dr. Rao about it.", "He knows."]),
        ("Use a tool, e.g. a drill. Then wait.", ["Use a tool, e.g. a drill.", "Then wait."]),
        ("Call A. K. Sharma now. Thank you.", ["Call A. K. Sharma now.", "Thank you."]),
        ("Born in the U.S.A. He moved. Done.", ["Born in the U.S.A. He moved.", "Done."]),
        ("See order No. 5 for details. Thanks.", ["See order No. 5 for details.", "Thanks."]),
        ("Delivery takes approx. five days. Free above Rs 500.", ["Delivery takes approx. five days.", "Free above Rs 500."]),
        ("Visit www.example.com today. It is open.", ["Visit www.example.com today.", "It is open."]),
        ('She said "stop." Then left.', ['She said "stop."', "Then left."]),
        ("Is it open? Yes! Come in.", ["Is it open?", "Yes!", "Come in."]),
    ],
)
def test_full_stops_that_are_not_sentence_ends_are_left_alone(text, expected):
    assert _split_sentences(text) == expected


def test_list_numbers_at_the_start_of_a_line_do_not_split():
    assert _split_sentences("1. Introduction to the plan") == ["1. Introduction to the plan"]
    assert _split_sentences("2.1. Scope of work") == ["2.1. Scope of work"]


# ---------------------------------------------------------------- other languages

def test_hindi_splits_at_the_danda():
    text = "आपका स्वागत है। हमारी कीमत पांच सौ रुपये है। धन्यवाद।"
    assert _split_sentences(text) == ["आपका स्वागत है।", "हमारी कीमत पांच सौ रुपये है।", "धन्यवाद।"]


def test_bengali_splits_at_the_danda():
    text = "আপনাকে স্বাগতম। দাম পাঁচশো টাকা। ধন্যবাদ।"
    assert _split_sentences(text) == ["আপনাকে স্বাগতম।", "দাম পাঁচশো টাকা।", "ধন্যবাদ।"]


def test_arabic_question_mark_and_urdu_full_stop_split():
    assert _split_sentences("هل المتجر مفتوح؟ نعم مفتوح.") == ["هل المتجر مفتوح؟", "نعم مفتوح."]
    assert _split_sentences("دکان کھلی ہے۔ آئیے۔") == ["دکان کھلی ہے۔", "آئیے۔"]


def test_long_hindi_text_chunks_end_at_a_danda():
    text = " ".join(f"यह वाक्य संख्या {i} है और उत्पाद के बारे में उपयोगी जानकारी देता है।" for i in range(80))
    chunks = chunk_text(text)
    assert len(chunks) > 2
    assert all(c.endswith("।") for c in chunks)
    assert all(len(c) <= 800 for c in chunks)


# ---------------------------------------------------------------- tables and rows

def test_spreadsheet_rows_are_never_split_and_stay_on_their_own_lines():
    rows = [f"Product: Item {i}; Size: 5 kg; Price: Rs {i}00.50; Stock: {i * 3}" for i in range(1, 60)]
    chunks = chunk_text("\n".join(rows))
    assert len(chunks) > 1
    seen: list[str] = []
    for chunk in chunks:
        lines = chunk.split("\n")
        assert all(line in rows for line in lines), "a row was cut"
        seen.extend(lines)
    assert [r for r in rows if r in seen] == rows  # every row is present, in order (an overlap row may repeat)


def test_paragraphs_keep_a_blank_line_between_them():
    chunks = chunk_text("First paragraph here.\n\nSecond paragraph here.")
    assert chunks == ["First paragraph here.\n\nSecond paragraph here."]


# ---------------------------------------------------------------- oversize sentences

def test_one_very_long_sentence_is_cut_at_spaces_not_mid_word():
    sentence = " ".join(f"word{i}" for i in range(500)) + "."
    assert len(sentence) > 2000
    chunks = chunk_text(sentence)
    assert len(chunks) >= 3
    assert all(len(c) <= 800 for c in chunks)
    original = set(_words(sentence))
    assert all(w in original for c in chunks for w in _words(c)), "a word was cut in half"


def test_text_with_no_spaces_is_hard_cut_at_the_limit():
    chunks = chunk_text("a" * 2000)
    assert all(len(c) <= 800 for c in chunks)
    assert sum(len(c) for c in chunks) == 2000
    assert len(chunks) == 3


def test_a_long_url_does_not_break_the_chunker():
    chunks = chunk_text("Visit https://example.com/" + "x" * 1500 + " today. Thank you.")
    assert all(len(c) <= 800 for c in chunks) and chunks


# ---------------------------------------------------------------- overlap

def test_overlap_repeats_whole_sentences_only():
    sentences = [f"Sentence {i:03d} is here." for i in range(120)]
    chunks = chunk_text(" ".join(sentences), chunk_size=200, overlap=60)
    assert len(chunks) > 4
    for earlier, later in zip(chunks, chunks[1:]):
        first = _split_sentences(later)[0]
        assert first in sentences, f"overlap started mid-sentence: {first!r}"
        assert first in earlier, "the next chunk does not start with a sentence from the previous one"
        shared = [s for s in _split_sentences(later) if s in _split_sentences(earlier)]
        assert 0 < len(" ".join(shared)) <= 60


def test_zero_overlap_repeats_nothing():
    sentences = [f"Sentence {i:03d} is here." for i in range(60)]
    chunks = chunk_text(" ".join(sentences), chunk_size=200, overlap=0)
    joined = " ".join(chunks)
    assert [s for s in sentences if joined.count(s) != 1] == []


def test_a_sentence_longer_than_the_overlap_is_not_carried():
    long_sentence = "This single sentence is deliberately made longer than the overlap allowance by a wide margin."
    chunks = chunk_text(f"{long_sentence} {long_sentence} {long_sentence}", chunk_size=200, overlap=20)
    assert all(_ends_at_sentence_end(c) for c in chunks)
    assert sum(c.count(long_sentence) for c in chunks) == 3  # nothing duplicated


# ---------------------------------------------------------------- guarantees

@pytest.mark.parametrize("chunk_size,overlap", [(800, 100), (300, 50), (120, 40), (50, 10), (1000, 0)])
def test_every_chunk_fits_none_is_empty_and_no_word_is_lost(chunk_size, overlap):
    text = (
        "Our shop opens at 9 a.m. and closes at 6 p.m. Dr. Rao handles refunds. A 5 kg bag costs Rs. 900.50!\n"
        "Delivery takes approx. five days.\n\n"
        "1. Introduction\n2.1. Scope of the plan, e.g. what is covered. Is it free? Yes. "
        "आपका स्वागत है। धन्यवाद। " + "Lorem ipsum dolor sit amet. " * 40 + "x" * 130
    )
    chunks = chunk_text(text, chunk_size=chunk_size, overlap=overlap)
    assert chunks and all(c and len(c) <= chunk_size for c in chunks)
    # Words are only ever cut when one is longer than the limit (the 130-character word above).
    covered = " ".join(chunks)
    for word in _words(text):
        if len(word) <= chunk_size:
            assert word in covered, f"lost: {word!r}"


def test_windows_line_endings_are_handled():
    assert chunk_text("Row one.\r\nRow two.\r\n\r\nRow three.") == ["Row one.\nRow two.\n\nRow three."]


def test_chunks_come_out_in_reading_order_and_never_repeat_a_whole_chunk():
    chunks = chunk_text(" ".join(f"Sentence {i} is here." for i in range(200)))
    assert len(chunks) == len(set(chunks))  # an overlap sentence may repeat, a whole chunk never does
    assert len(re.findall(r"Sentence 0 is here\.", chunks[0])) == 1
    first_numbers = [int(re.search(r"Sentence (\d+)", c).group(1)) for c in chunks]
    assert first_numbers == sorted(first_numbers)
