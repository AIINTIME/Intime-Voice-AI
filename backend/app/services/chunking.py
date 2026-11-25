"""Cuts Knowledge Base text into chunks for Pinecone, along sentence boundaries.

Pinecone only embeds the text we send it, so where a chunk starts and ends is our job. The old chunker cut every 800
characters, so a chunk could end mid-sentence ("... a 5 kg bag costs" / "Rs 900 ..."), and the search then found half an
answer. This one keeps whole sentences together:

  * blank lines split paragraphs, single newlines split rows, list items and headings (a spreadsheet row arrives as one
    line, so a row is never cut in two),
  * inside a line, a sentence ends at . ! ? ... or the Hindi/Bengali danda, Urdu full stop or Arabic question mark,
    followed by a space,
  * a full stop that is not a sentence end is left alone: decimals (900.50), initials and dotted words (B.Tech,
    A. K. Sharma, U.S.A.), common abbreviations (Dr. Rs. No. e.g.), list numbers (1. 2.1.), and a Latin sentence that
    carries on in lower case,
  * whole sentences are packed into a chunk up to `chunk_size` characters; the next chunk starts with the last whole
    sentences of the previous one (up to `overlap` characters), never half a sentence,
  * a single sentence longer than `chunk_size` is cut at a space, or hard cut when it has none (a long URL, Chinese text).

Every chunk is at most `chunk_size` characters and none is empty. No dependency beyond the standard library, so it works
the same for every language we serve and adds nothing to the Docker image.
"""

import re

_STRONG_ENDS = "!?…।॥۔؟"  # always end a sentence
_ENDS = ".!?…।॥۔؟"
_CLOSERS = "\"'”’)]}»"
_OPENERS = "([{\"'“‘«"

# A full stop after one of these is not a sentence end ("Dr. Rao", "Rs. 900", "No. 5", "e.g. this").
_ABBREVIATIONS = frozenset(
    {
        "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "rs", "inr", "no", "nos", "vs", "fig", "vol",
        "approx", "inc", "ltd", "pvt", "co", "dept", "e.g", "i.e",
    }
)

_PARAGRAPH_BREAK = re.compile(r"\n\s*\n")
_LIST_NUMBER = re.compile(r"\d+(\.\d+)*")


def _is_sentence_end(line: str, run_start: int, after_run: int) -> bool:
    """Does the run of end marks at line[run_start:after_run], followed by a space, finish a sentence?"""
    run = line[run_start:after_run]
    if any(ch in _STRONG_ENDS for ch in run):
        return True

    # It is a full stop. Look at the word in front of it.
    before = line[:run_start]
    match = re.search(r"(\S+)$", before)
    raw = match.group(1) if match else ""
    word = raw.lstrip(_OPENERS).lower()
    if word in _ABBREVIATIONS:
        return False
    parts = word.split(".")
    if len(parts) > 1 and all(len(p) == 1 and p.isalpha() for p in parts):
        return False  # U.S.A  e.g  i.e
    if len(word) == 1 and word.isalpha():
        return False  # an initial: "A. K. Sharma"
    if _LIST_NUMBER.fullmatch(word) and not before[: len(before) - len(raw)].strip():
        return False  # "1. Introduction", "2.1. Scope" at the start of a line

    # A Latin sentence that carries on in lower case ("approx. five days") is the same sentence.
    k = after_run
    while k < len(line) and line[k].isspace():
        k += 1
    nxt = line[k] if k < len(line) else ""
    return not (nxt.isalpha() and nxt.islower())


def _split_sentences(line: str) -> list[str]:
    sentences: list[str] = []
    n = len(line)
    start = 0
    i = 0
    while i < n:
        if line[i] not in _ENDS:
            i += 1
            continue
        j = i + 1
        while j < n and (line[j] in _ENDS or line[j] in _CLOSERS):
            j += 1
        if j >= n:
            break  # the line ends here: the tail below picks it up
        if not line[j].isspace():
            i = j  # 900.50, B.Tech, www.example.com: not a sentence end
            continue
        if _is_sentence_end(line, i, j):
            sentences.append(line[start:j].strip())
            k = j
            while k < n and line[k].isspace():
                k += 1
            start = i = k
            continue
        i = j
    tail = line[start:].strip()
    if tail:
        sentences.append(tail)
    return [s for s in sentences if s]


def _split_long(unit: str, limit: int) -> list[str]:
    """A unit longer than `limit`: cut at the last whitespace before the limit, hard cut when there is none."""
    pieces: list[str] = []
    rest = unit
    while len(rest) > limit:
        spaces = list(re.finditer(r"\s", rest[: limit + 1]))
        cut = spaces[-1].start() if spaces else 0
        if cut <= 0:
            cut = limit
        piece = rest[:cut].strip()
        if piece:
            pieces.append(piece)
        rest = rest[cut:].strip()
    if rest:
        pieces.append(rest)
    return pieces


def _units(text: str, limit: int) -> list[tuple[str, str]]:
    """The text as (separator before it, sentence). The separator is what to put between this unit and the one before."""
    units: list[tuple[str, str]] = []
    for paragraph in _PARAGRAPH_BREAK.split(text):
        lines = [ln.strip() for ln in paragraph.split("\n") if ln.strip()]
        for line_index, line in enumerate(lines):
            for sentence_index, sentence in enumerate(_split_sentences(line)):
                if not units:
                    sep = ""
                elif sentence_index > 0:
                    sep = " "
                elif line_index > 0:
                    sep = "\n"
                else:
                    sep = "\n\n"
                pieces = _split_long(sentence, limit) if len(sentence) > limit else [sentence]
                for piece_index, piece in enumerate(pieces):
                    units.append((sep if piece_index == 0 else " ", piece))
    return units


def _render(units: list[tuple[str, str]]) -> str:
    return units[0][1] + "".join(sep + text for sep, text in units[1:])


def chunk_text(text: str, chunk_size: int = 800, overlap: int = 100) -> list[str]:
    """Sentence-aware chunker. Same signature as before, so callers do not change. See the module docstring."""
    if chunk_size < 1:
        raise ValueError("chunk_size must be at least 1")
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        return []

    chunks: list[str] = []
    current: list[tuple[str, str]] = []
    for sep, sentence in _units(text, chunk_size):
        if current and len(_render(current)) + len(sep) + len(sentence) > chunk_size:
            chunks.append(_render(current))
            # Start the next chunk with the last whole sentences of this one, up to `overlap` characters.
            carry: list[tuple[str, str]] = []
            for k in range(1, len(current)):  # never carry everything: the new sentence must make progress
                candidate = current[-k:]
                if len(_render(candidate)) > overlap:
                    break
                carry = candidate
            if carry and len(_render(carry)) + len(sep) + len(sentence) > chunk_size:
                carry = []
            current = carry
        current.append((sep, sentence))
    if current:
        chunks.append(_render(current))
    return [c for c in chunks if c]
