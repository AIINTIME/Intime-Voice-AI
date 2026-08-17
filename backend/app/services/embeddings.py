from openai import OpenAI

from app.config import settings
from app.providers.errors import ProviderNotConfigured

EMBEDDING_MODEL = "text-embedding-3-small"  # 1536 dims — must match knowledge_chunks.embedding's Vector(1536)

_client: OpenAI | None = None


def _get_client() -> OpenAI:
    global _client
    if not settings.openai_api_key:
        raise ProviderNotConfigured("openai-embeddings")
    if _client is None:
        _client = OpenAI(api_key=settings.openai_api_key)
    return _client


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    response = _get_client().embeddings.create(model=EMBEDDING_MODEL, input=texts)
    return [item.embedding for item in response.data]


def embed_query(query: str) -> list[float]:
    return embed_texts([query])[0]
