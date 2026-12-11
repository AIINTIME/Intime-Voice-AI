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
    # Set by the screen after the Admin read the warning. Moving from Hi & Hello Managed Services to own accounts deletes the
    # company's Knowledge Base from our storage for good; without this the server answers 409 with the numbers and changes nothing.
    confirm_delete: bool = False


class ManagedStorageIn(CamelModel):
    model_config = ConfigDict(extra="forbid")

    accept: bool
    # Not needed any more: moving from own accounts to Managed asks no confirmation (nothing of the company's is deleted). Still accepted
    # and ignored, so an older screen that sends it keeps working.
    confirm_delete: bool = False


class ServiceCheckOut(CamelModel):
    ok: bool
    message: str


class StorageTestOut(CamelModel):
    aws: ServiceCheckOut
    pinecone: ServiceCheckOut


class RestoreItemOut(CamelModel):
    """One collection found in the company's own accounts that the app does not show yet. The name comes from its name tag."""

    id: str
    name: str
    documents: int


class RestoreScanOut(CamelModel):
    """What the company's own accounts hold that the app does not show yet (read only)."""

    collections: int
    documents: int
    unmatched_files: int
    items: list[RestoreItemOut]


class RestoreResultOut(CamelModel):
    collections: int
    documents: int


class StorageStatusOut(CamelModel):
    """For the Knowledge Base screen (any person with that page): has the organisation chosen where files are stored?"""

    chosen: bool
    mode: Literal["managed", "custom"] | None = None


class StorageConsentOut(CamelModel):
    accepted: bool
    accepted_at: datetime | None = None
    accepted_by_email: str | None = None
    version: str | None = None


class StorageSettingsOut(CamelModel):
    # None: the organisation has not chosen yet. A Knowledge Base upload is refused until it does.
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
