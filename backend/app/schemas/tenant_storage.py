from datetime import datetime
from typing import Literal

from pydantic import ConfigDict, Field

from app.schemas.base import CamelModel


class CustomStorageIn(CamelModel):
    """The Settings > Database Setup form for "Use Your Own Services".

    The three secret fields may be left blank on a later save, which keeps the saved value (the API never sends a secret
    back, so the form cannot refill them)."""

    model_config = ConfigDict(extra="forbid")

    aws_access_key_id: str = Field(default="", max_length=128)
    aws_secret_access_key: str = Field(default="", max_length=256)
    aws_region: str = Field(max_length=32)
    s3_bucket: str = Field(max_length=100)
    pinecone_api_key: str = Field(default="", max_length=256)
    pinecone_host: str = Field(max_length=300)
    pinecone_index_name: str = Field(max_length=100)
    pinecone_namespace: str | None = Field(default=None, max_length=100)


class ManagedStorageIn(CamelModel):
    model_config = ConfigDict(extra="forbid")

    accept: bool


class ServiceCheckOut(CamelModel):
    ok: bool
    message: str


class StorageTestOut(CamelModel):
    aws: ServiceCheckOut
    pinecone: ServiceCheckOut


class StorageConsentOut(CamelModel):
    accepted: bool
    accepted_at: datetime | None = None
    accepted_by_email: str | None = None
    version: str | None = None


class StorageSettingsOut(CamelModel):
    # False while the server switch (TENANT_STORAGE_ENABLED) is off: the screen is a preview and changes are refused.
    enabled: bool
    # None: nothing chosen yet, the platform storage is in use (the same as "managed" for where files go).
    mode: Literal["managed", "custom"] | None = None
    aws_region: str | None = None
    s3_bucket: str | None = None
    pinecone_host: str | None = None
    pinecone_index_name: str | None = None
    pinecone_namespace: str | None = None
    # Names only, never values: which of aws_access_key_id, aws_secret_access_key, pinecone_api_key are saved.
    secret_fields_set: list[str] = []
    # True when the organisation already has Knowledge Base files. Moving them is not supported yet, so the location
    # cannot be changed while this is true.
    has_documents: bool
    consent: StorageConsentOut | None = None
    consent_version: str
    consent_wording: str
