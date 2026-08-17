def chunk_text(text: str, chunk_size: int = 800, overlap: int = 100) -> list[str]:
    """Simple character-based sliding-window chunker. Good enough for Phase 1 — no sentence/
    paragraph awareness, so it can split mid-sentence. Swap for a token-aware chunker later
    if retrieval quality on real documents needs it."""
    text = text.strip()
    if not text:
        return []

    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = start + chunk_size
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break
        start = end - overlap
    return chunks
