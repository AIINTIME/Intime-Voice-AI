from app.schemas.base import CamelModel


class AiOptionOut(CamelModel):
    id: str  # this application's provider id, the value an agent stores
    label: str
    provider: str


class AiKindOut(CamelModel):
    options: list[AiOptionOut]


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

