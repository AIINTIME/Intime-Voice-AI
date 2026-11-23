from app.schemas.base import CamelModel


class PlaceCallRequest(CamelModel):
    to: str
    agent_id: str | None = None


class PlaceCallResponse(CamelModel):
    api_id: str | None = None
    message: str | None = None
    request_uuid: str | None = None
