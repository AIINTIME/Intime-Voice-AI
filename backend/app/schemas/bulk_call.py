import uuid

from app.schemas.base import CamelModel


class CountryOut(CamelModel):
    iso: str
    name: str
    dial_code: str


class CountryListResponse(CamelModel):
    countries: list[CountryOut]


class BulkCallRowValidation(CamelModel):
    row_index: int
    phone: str
    name: str | None = None
    valid: bool
    error: str | None = None


class BulkCallValidationResponse(CamelModel):
    all_valid: bool
    results: list[BulkCallRowValidation]


class BulkCallRowResult(CamelModel):
    row_index: int
    phone: str
    name: str | None = None
    status: str  # "placed" | "queued" | "failed"
    call_id: uuid.UUID | None = None
    scheduled_call_id: uuid.UUID | None = None
    error: str | None = None


class BulkCallResponse(CamelModel):
    results: list[BulkCallRowResult]
