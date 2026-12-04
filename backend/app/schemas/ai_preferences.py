from typing import Literal

from app.schemas.base import CamelModel

AiKind = Literal["llm", "stt", "tts"]


class AiOptionOut(CamelModel):
    id: str  # this application's provider id, the value an agent stores
    label: str
    provider: str


class AiKindOut(CamelModel):
    options: list[AiOptionOut]
    primary: str | None = None
    fallback: str | None = None
    # True when the saved choice is no longer allocated to the company. The page asks the Admin to choose again; nothing
    # is changed silently.
    primary_unavailable: bool = False
    fallback_unavailable: bool = False


class AgentLimitsOut(CamelModel):
    # None: the Super Admin has set no limit for this company.
    max_agents: int | None = None
    max_versions_per_agent: int | None = None
    agents_used: int = 0


class ModelAiOut(CamelModel):
    llm: AiKindOut
    stt: AiKindOut
    tts: AiKindOut
    limits: AgentLimitsOut


class ModelAiSaveIn(CamelModel):
    kind: AiKind
    primary: str
    fallback: str | None = None
