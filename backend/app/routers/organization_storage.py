"""Settings > Database Setup: where this organisation's Knowledge Base files (AWS S3) and search data (Pinecone) live.

Admin only, every route. Own-storage changes are refused until the server switch TENANT_STORAGE_ENABLED is on.

  GET    /api/organization/storage           current choice (never any secret value), consent, whether files exist
  POST   /api/organization/storage/test      really test a set of AWS and Pinecone details, saves nothing
  PUT    /api/organization/storage/custom    test, then save "Use Your Own Services" (refused if the test fails)
  POST   /api/organization/storage/managed   record consent, then use Hi & Hello Managed Services

Moving existing files between places is not built. While the organisation has Knowledge Base files, the location
cannot change (a 409 says why), because the old files would be left behind and answers would stop finding them."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.knowledge import KnowledgeDocument
from app.models.tenant_storage import (
    CONSENT_ACCEPTED,
    STORAGE_MODE_CUSTOM,
    STORAGE_MODE_MANAGED,
    TenantStorageConsent,
    TenantStorageSettings,
)
from app.schemas.tenant_storage import (
    CustomStorageIn,
    ManagedStorageIn,
    ServiceCheckOut,
    StorageConsentOut,
    StorageSettingsOut,
    StorageTestOut,
)
from app.services import secret_box, tenant_storage
from app.services.tenancy import Context, get_context, require_admin_page

logger = logging.getLogger("organization_storage")

router = APIRouter(prefix="/api/organization/storage", tags=["organization-storage"], dependencies=[Depends(require_admin_page("settings.database_setup"))])

_SECRET_LABELS = {
    "aws_access_key_id": "the AWS access key ID",
    "aws_secret_access_key": "the AWS secret access key",
    "pinecone_api_key": "the Pinecone API key",
}


def _require_enabled() -> None:
    if not settings.tenant_storage_enabled:
        raise HTTPException(status_code=503, detail="Own-storage setup is not switched on for this server yet.")


def _row(db: Session) -> TenantStorageSettings | None:
    return db.scalar(select(TenantStorageSettings))  # the session is bound to the caller's tenant (get_context)


def _has_documents(db: Session) -> bool:
    return bool(db.scalar(select(func.count()).select_from(KnowledgeDocument)))


def _saved_secrets(row: TenantStorageSettings | None) -> dict:
    if row is None or not row.secrets_enc:
        return {}
    try:
        return secret_box.decrypt_json(row.secrets_enc)
    except secret_box.SecretBoxError:
        return {}  # key changed: shown as "not saved" so the Admin re-enters them


def _current_location(row: TenantStorageSettings | None) -> tuple:
    if row is None or row.mode != STORAGE_MODE_CUSTOM:
        return tenant_storage.PLATFORM_LOCATION
    return ("custom", row.aws_region, row.s3_bucket, row.pinecone_host, row.pinecone_index_name, row.pinecone_namespace or "")


def _refuse_if_files_would_be_left_behind(db: Session, row: TenantStorageSettings | None, new_location: tuple) -> None:
    if new_location != _current_location(row) and _has_documents(db):
        raise HTTPException(
            status_code=409,
            detail=(
                "This organisation already has Knowledge Base files. Changing where they are stored would leave them behind "
                "and answers would stop finding them. Delete those files first, or ask Hi & Hello support to move them."
            ),
        )


def _latest_consent(db: Session) -> TenantStorageConsent | None:
    return db.scalar(select(TenantStorageConsent).order_by(TenantStorageConsent.created_at.desc()).limit(1))


def _to_out(db: Session, row: TenantStorageSettings | None) -> StorageSettingsOut:
    consent = _latest_consent(db)
    return StorageSettingsOut(
        enabled=settings.tenant_storage_enabled,
        mode=row.mode if row is not None else None,  # type: ignore[arg-type]
        aws_region=row.aws_region if row is not None else None,
        s3_bucket=row.s3_bucket if row is not None else None,
        pinecone_host=row.pinecone_host if row is not None else None,
        pinecone_index_name=row.pinecone_index_name if row is not None else None,
        pinecone_namespace=row.pinecone_namespace if row is not None else None,
        secret_fields_set=sorted(k for k, v in _saved_secrets(row).items() if v),
        has_documents=_has_documents(db),
        consent=(
            StorageConsentOut(
                accepted=consent.action == CONSENT_ACCEPTED,
                accepted_at=consent.created_at,
                accepted_by_email=consent.email,
                version=consent.version,
            )
            if consent is not None
            else None
        ),
        consent_version=tenant_storage.CONSENT_VERSION,
        consent_wording=tenant_storage.CONSENT_WORDING,
    )


def _build_config(payload: CustomStorageIn, row: TenantStorageSettings | None) -> tenant_storage.CustomStorage:
    """The submitted form merged with what is saved (a blank secret keeps the saved one). 422 for a bad or missing value."""
    try:
        fields = tenant_storage.validate_fields(
            aws_region=payload.aws_region,
            s3_bucket=payload.s3_bucket,
            pinecone_host=payload.pinecone_host,
            pinecone_index_name=payload.pinecone_index_name,
            pinecone_namespace=payload.pinecone_namespace,
        )
    except tenant_storage.InvalidStorageConfig as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    saved = _saved_secrets(row)
    secrets: dict[str, str] = {}
    for name in tenant_storage.SECRET_FIELDS:
        supplied = (getattr(payload, name) or "").strip()
        value = supplied or saved.get(name) or ""
        if not value:
            raise HTTPException(status_code=422, detail=f"Enter {_SECRET_LABELS[name]}.")
        secrets[name] = value
    return tenant_storage.CustomStorage(**fields, **secrets)


@router.get("", response_model=StorageSettingsOut)
def get_storage(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _to_out(db, _row(db))


@router.post("/test", response_model=StorageTestOut)
def test_storage(payload: CustomStorageIn, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Really connects to AWS and Pinecone with these details. Saves nothing."""
    _require_enabled()
    cfg = _build_config(payload, _row(db))
    aws = tenant_storage.check_aws(cfg)
    pinecone = tenant_storage.check_pinecone(cfg)
    return StorageTestOut(
        aws=ServiceCheckOut(ok=aws.ok, message=aws.message),
        pinecone=ServiceCheckOut(ok=pinecone.ok, message=pinecone.message),
    )


@router.put("/custom", response_model=StorageSettingsOut)
def save_custom_storage(payload: CustomStorageIn, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Tests the details for real and saves them only if both pass, so "Saved" always means "connected"."""
    _require_enabled()
    row = _row(db)
    cfg = _build_config(payload, row)
    _refuse_if_files_would_be_left_behind(db, row, cfg.location())

    aws = tenant_storage.check_aws(cfg)
    pinecone = tenant_storage.check_pinecone(cfg)
    if not (aws.ok and pinecone.ok):
        problems = [f"{name}: {result.message}" for name, result in (("AWS", aws), ("Pinecone", pinecone)) if not result.ok]
        raise HTTPException(status_code=422, detail="Not saved. " + " ".join(problems))

    try:
        token = secret_box.encrypt_json(
            {name: getattr(cfg, name) for name in tenant_storage.SECRET_FIELDS}
        )
    except secret_box.SecretBoxError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if row is None:
        row = TenantStorageSettings(tenant_id=ctx.tenant_id)
        db.add(row)
    row.mode = STORAGE_MODE_CUSTOM
    row.aws_region = cfg.aws_region
    row.s3_bucket = cfg.s3_bucket
    row.pinecone_host = cfg.pinecone_host
    row.pinecone_index_name = cfg.pinecone_index_name
    row.pinecone_namespace = cfg.pinecone_namespace
    row.secrets_enc = token
    row.updated_by_user_id = ctx.user.id
    db.commit()
    db.refresh(row)
    tenant_storage.invalidate(ctx.tenant_id)
    logger.info("TENANT_STORAGE_CUSTOM_SAVED tenant=%s user=%s bucket=%s index=%s", ctx.tenant_id, ctx.user.id, cfg.s3_bucket, cfg.pinecone_index_name)
    return _to_out(db, row)


@router.post("/managed", response_model=StorageSettingsOut)
def choose_managed_storage(
    payload: ManagedStorageIn, request: Request, db: Session = Depends(get_db), ctx: Context = Depends(get_context)
):
    """Records the Admin's consent (who, when, the exact words) and uses Hi & Hello Managed Services. Any saved own-storage
    details are removed."""
    _require_enabled()
    if not payload.accept:
        raise HTTPException(status_code=422, detail="You must accept to use Hi & Hello Managed Services.")
    row = _row(db)
    _refuse_if_files_would_be_left_behind(db, row, tenant_storage.PLATFORM_LOCATION)

    latest = _latest_consent(db)
    already = (
        row is not None
        and row.mode == STORAGE_MODE_MANAGED
        and latest is not None
        and latest.action == CONSENT_ACCEPTED
        and latest.version == tenant_storage.CONSENT_VERSION
    )
    if not already:
        if row is None:
            row = TenantStorageSettings(tenant_id=ctx.tenant_id)
            db.add(row)
        row.mode = STORAGE_MODE_MANAGED
        row.aws_region = row.s3_bucket = row.pinecone_host = row.pinecone_index_name = row.pinecone_namespace = None
        row.secrets_enc = None
        row.updated_by_user_id = ctx.user.id
        db.add(
            TenantStorageConsent(
                tenant_id=ctx.tenant_id,
                user_id=ctx.user.id,
                email=ctx.user.email,
                action=CONSENT_ACCEPTED,
                version=tenant_storage.CONSENT_VERSION,
                wording=tenant_storage.CONSENT_WORDING,
                ip=request.client.host if request.client else None,
                user_agent=(request.headers.get("user-agent") or "")[:300] or None,
            )
        )
        db.commit()
        db.refresh(row)
        tenant_storage.invalidate(ctx.tenant_id)
        logger.info("TENANT_STORAGE_MANAGED_ACCEPTED tenant=%s user=%s", ctx.tenant_id, ctx.user.id)
    return _to_out(db, row)
