"""Settings > Database Setup: where this organisation's Knowledge Base files (AWS S3) and search data (Pinecone) live.

Admin only, every route. The choice is a flag on the `consents` table (app/services/storage_choice.py): NULL until an Admin chooses, then
"managed" (Hi & Hello's own AWS and Pinecone) or "custom" (the organisation's own). A Knowledge Base upload is refused until it is chosen.

  GET    /api/organization/storage           current choice (never any secret value), consent, whether files exist
  POST   /api/organization/storage/test      really test a set of AWS and Pinecone details, saves nothing
  PUT    /api/organization/storage/custom    test, then save "Use Your Own Services" (refused if the test fails)
  POST   /api/organization/storage/managed   record consent, then use Hi & Hello Managed Services
  GET    /api/organization/storage/restore-scan   own accounts only: what the company's own AWS and Pinecone still hold (read only)
  POST   /api/organization/storage/restore        own accounts only: show that again in the app (collections, documents)

The organisation's own keys are encrypted with that organisation's own key (PII_ENCRYPTION_MASTER_KEY, app/services/pii_crypto.py) and
never returned. Each choice and each change of the own details writes an audit row (storage.choice_set, storage.custom_updated) in the
same transaction, with the non-secret location only.

Changing the location while the organisation has a Knowledge Base (app/services/storage_switch.py):
  Managed -> own accounts   after the own accounts pass the test and the Admin confirms, the organisation's collections (recycle bin and
                            kept ones too), documents, agent links, search vectors and files are deleted from OUR S3 and OUR Pinecone,
                            then the choice is saved. Without the confirmation: 409 storage_switch_confirm_required with the numbers.
  own accounts -> Managed   no confirmation. Our records of its collections, documents and agent links are removed and the saved details and
                            keys go too (nothing about its data or its keys stays with us). Its own accounts are NEVER touched: the files and
                            search data stay there until the organisation deletes them.
  own accounts -> another set of own accounts   refused (409) while documents exist: nothing of ours can say where they are.
Saving the same location again (for example new keys) never deletes anything."""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.kbcache import admin as kb_cache
from app.models.knowledge import KnowledgeDocument
from app.models.tenant_storage import STORAGE_MODE_CUSTOM, STORAGE_MODE_MANAGED, TenantStorageSettings
from app.schemas.tenant_storage import (
    CustomStorageIn,
    ManagedStorageIn,
    RestoreItemOut,
    RestoreResultOut,
    RestoreScanOut,
    ServiceCheckOut,
    StorageConsentOut,
    StorageSettingsOut,
    StorageTestOut,
)
from app.services import audit, kb_restore, storage_choice, storage_switch, tenant_storage
from app.services.tenancy import Context, get_context, require_admin_page

logger = logging.getLogger("organization_storage")

router = APIRouter(prefix="/api/organization/storage", tags=["organization-storage"], dependencies=[Depends(require_admin_page("settings.database_setup"))])

_SECRET_LABELS = {
    "aws_access_key_id": "the AWS access key ID",
    "aws_secret_access_key": "the AWS secret access key",
    "pinecone_api_key": "the Pinecone API key",
}


def _row(db: Session) -> TenantStorageSettings | None:
    return db.scalar(select(TenantStorageSettings))  # the session is bound to the caller's tenant (get_context)


def _choice(db: Session, ctx: Context) -> storage_choice.Choice:
    try:
        return storage_choice.get_choice(db, ctx.tenant_id)
    except storage_choice.StorageChoiceMissing as exc:
        raise HTTPException(status_code=503, detail="Choosing where files are stored is not available until the database update has been applied.") from exc


def _has_documents(db: Session) -> bool:
    return bool(db.scalar(select(func.count()).select_from(KnowledgeDocument)))


def _saved_secrets(row: TenantStorageSettings | None) -> dict:
    if row is None or not row.secrets_enc:
        return {}
    try:
        return tenant_storage.decrypt_secrets(row.tenant_id, row.secrets_enc)
    except tenant_storage.TenantStorageError:
        return {}  # cannot be read (key changed): shown as "not saved" so the Admin re-enters them


def _current_location(row: TenantStorageSettings | None, choice: storage_choice.Choice) -> tuple:
    if row is None or choice.value != STORAGE_MODE_CUSTOM:
        return tenant_storage.PLATFORM_LOCATION
    return ("custom", row.aws_region, row.s3_bucket, row.pinecone_host, row.pinecone_index_name, row.pinecone_namespace or "")


_PLAN_WIPE = "delete_from_platform"
_PLAN_CLEAR = "clear_records"


def _switch_plan(db: Session, ctx: Context, row: TenantStorageSettings | None, choice: storage_choice.Choice, new_location: tuple, confirmed: bool) -> str | None:
    """What the change of location must do to the Knowledge Base: None (nothing), _PLAN_WIPE or _PLAN_CLEAR. Refuses (409) when the
    Admin has not confirmed the deletion from OUR storage (Managed -> own accounts), or for own accounts -> other own accounts while
    documents exist. Own accounts -> Managed needs no confirmation: nothing of the organisation's is deleted. Changes nothing."""
    current = _current_location(row, choice)
    if new_location == current:
        return None
    counts = storage_switch.count_kb(db, ctx.tenant_id)
    if current == tenant_storage.PLATFORM_LOCATION:
        plan = _PLAN_WIPE if counts.collections else None
    elif new_location == tenant_storage.PLATFORM_LOCATION:
        plan = _PLAN_CLEAR if counts.collections else None
    else:
        if counts.documents:
            raise HTTPException(
                status_code=409,
                detail=(
                    "This organisation already has Knowledge Base files in its own accounts. Moving to different own accounts would leave them "
                    "behind and answers would stop finding them. Switch to Hi & Hello Managed Services first, or ask Hi & Hello support."
                ),
            )
        plan = None
    if plan == _PLAN_WIPE and not confirmed:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "storage_switch_confirm_required",
                "action": plan,
                "message": "Moving to your own services deletes this organisation's Knowledge Base from Hi & Hello storage for good. Confirm to continue.",
                **counts.as_dict(),
            },
        )
    return plan


def _run_plan(db: Session, ctx: Context, plan: str | None, leaving_platform: bool = False) -> dict | None:
    """Does what _switch_plan decided. The wipe commits per collection; the clear is committed by the caller with the switch.
    Leaving the platform storage always empties the company's own folder in our bucket too, even when no collection is left."""
    if plan == _PLAN_WIPE:
        try:
            return storage_switch.wipe_platform_data(db, ctx.tenant_id, ctx.user).as_dict()
        except storage_switch.StorageWipeFailed as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    if leaving_platform:
        try:
            storage_switch.sweep_platform_folder(db, ctx.tenant_id)
        except storage_switch.StorageWipeFailed as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    if plan == _PLAN_CLEAR:
        return storage_switch.clear_records(db, ctx.tenant_id).as_dict()
    return None


def _to_out(db: Session, row: TenantStorageSettings | None, choice: storage_choice.Choice) -> StorageSettingsOut:
    proof = choice.proof or {}
    managed = choice.value == STORAGE_MODE_MANAGED
    return StorageSettingsOut(
        mode=choice.value,  # type: ignore[arg-type]
        aws_region=row.aws_region if row is not None else None,
        s3_bucket=row.s3_bucket if row is not None else None,
        pinecone_host=row.pinecone_host if row is not None else None,
        pinecone_index_name=row.pinecone_index_name if row is not None else None,
        pinecone_namespace=row.pinecone_namespace if row is not None else None,
        secret_fields_set=sorted(k for k, v in _saved_secrets(row).items() if v),
        has_documents=_has_documents(db),
        consent=(
            StorageConsentOut(accepted=True, accepted_at=choice.updated_at, accepted_by_email=proof.get("email"), version=proof.get("version"))
            if managed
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


def _location(cfg: tenant_storage.CustomStorage) -> dict:
    """Where the data goes, without any secret. Safe for the proof and the audit row."""
    return {
        "awsRegion": cfg.aws_region, "s3Bucket": cfg.s3_bucket, "pineconeHost": cfg.pinecone_host,
        "pineconeIndexName": cfg.pinecone_index_name, "pineconeNamespace": cfg.pinecone_namespace,
    }


def _audit_location(cfg: tenant_storage.CustomStorage) -> dict:
    """The same, for the audit row. Neutral key names on purpose: the audit log hides any key that contains "pin" (it could be a PIN),
    and the Pinecone host, index and namespace are not secret."""
    return {
        "awsRegion": cfg.aws_region, "s3Bucket": cfg.s3_bucket, "searchHost": cfg.pinecone_host,
        "searchIndex": cfg.pinecone_index_name, "searchNamespace": cfg.pinecone_namespace,
    }


def _who(request: Request, ctx: Context, now: datetime) -> dict:
    return {
        "at": now.isoformat(), "email": ctx.user.email, "userId": str(ctx.user.id),
        "ip": audit.mask_ip(request.client.host if request.client else None),  # masked, as in the audit log
        "userAgent": (request.headers.get("user-agent") or "")[:300] or None,
    }


def _write_choice(db: Session, ctx: Context, value: str, proof: dict, now: datetime) -> None:
    try:
        storage_choice.set_choice(db, ctx.tenant_id, value, proof, now)
    except storage_choice.StorageNoAgreementRecord as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="No signed agreement was found for this organisation's Admin, so the choice cannot be recorded.") from exc


@router.get("", response_model=StorageSettingsOut)
def get_storage(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _to_out(db, _row(db), _choice(db, ctx))


@router.post("/test", response_model=StorageTestOut)
def test_storage(payload: CustomStorageIn, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Really connects to AWS and Pinecone with these details. Saves nothing."""
    cfg = _build_config(payload, _row(db))
    aws = tenant_storage.check_aws(cfg)
    pinecone = tenant_storage.check_pinecone(cfg)
    return StorageTestOut(
        aws=ServiceCheckOut(ok=aws.ok, message=aws.message),
        pinecone=ServiceCheckOut(ok=pinecone.ok, message=pinecone.message),
    )


@router.put("/custom", response_model=StorageSettingsOut)
def save_custom_storage(payload: CustomStorageIn, request: Request, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Tests the details for real and saves them only if both pass, so "Saved" always means "connected"."""
    row = _row(db)
    choice = _choice(db, ctx)
    cfg = _build_config(payload, row)
    plan = _switch_plan(db, ctx, row, choice, cfg.location(), payload.confirm_delete)

    aws = tenant_storage.check_aws(cfg)
    pinecone = tenant_storage.check_pinecone(cfg)
    if not (aws.ok and pinecone.ok):
        problems = [f"{name}: {result.message}" for name, result in (("AWS", aws), ("Pinecone", pinecone)) if not result.ok]
        raise HTTPException(status_code=422, detail="Not saved. " + " ".join(problems))

    try:
        token = tenant_storage.encrypt_secrets(ctx.tenant_id, {name: getattr(cfg, name) for name in tenant_storage.SECRET_FIELDS})
    except tenant_storage.TenantStorageError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    # Only now, with the own accounts proven and the Admin's confirmation in hand, is anything of ours deleted. Deleting comes BEFORE
    # saving the switch: if it fails the company stays on Managed Services and can try again.
    removed = _run_plan(db, ctx, plan, leaving_platform=_current_location(row, choice) == tenant_storage.PLATFORM_LOCATION)
    if plan == _PLAN_WIPE and storage_switch.count_kb(db, ctx.tenant_id).collections:
        raise HTTPException(status_code=409, detail="Files were added while the switch was running. Nothing was switched. Try again.")
    row = _row(db)  # the wipe committed: read the row again
    now = datetime.now(timezone.utc)
    if row is None:
        row = TenantStorageSettings(tenant_id=ctx.tenant_id)
        db.add(row)
    row.mode = STORAGE_MODE_CUSTOM  # a mirror of the flag on consents, which is the one that counts
    row.aws_region = cfg.aws_region
    row.s3_bucket = cfg.s3_bucket
    row.pinecone_host = cfg.pinecone_host
    row.pinecone_index_name = cfg.pinecone_index_name
    row.pinecone_namespace = cfg.pinecone_namespace
    row.secrets_enc = token
    row.updated_by_user_id = ctx.user.id
    location = _location(cfg)
    _write_choice(db, ctx, STORAGE_MODE_CUSTOM, {"state": STORAGE_MODE_CUSTOM, **_who(request, ctx, now), "location": location}, now)
    replaced = sorted(name for name in tenant_storage.SECRET_FIELDS if (getattr(payload, name) or "").strip())  # the field NAMES typed this time, never values
    if choice.value == STORAGE_MODE_CUSTOM:
        audit.record(
            db, "storage.custom_updated", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="company", entity_id=ctx.tenant_id,
            details={"location": _audit_location(cfg), "fieldsReplaced": replaced},
        )
    else:
        audit.record(
            db, "storage.choice_set", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="company", entity_id=ctx.tenant_id,
            details={"from": choice.value, "to": STORAGE_MODE_CUSTOM, "location": _audit_location(cfg), "fieldsSet": replaced, **({"removed": removed} if removed else {})},
        )
    kb_cache.bump_tenant(db, ctx.tenant_id)  # search cache: the company's knowledge may now live somewhere else
    db.commit()
    db.refresh(row)
    tenant_storage.invalidate(ctx.tenant_id)
    kb_cache.purge_tenant(ctx.tenant_id)  # clean up: the key already changed, this removes the old entries from Redis
    logger.info("TENANT_STORAGE_CUSTOM_SAVED tenant=%s user=%s bucket=%s index=%s", ctx.tenant_id, ctx.user.id, cfg.s3_bucket, cfg.pinecone_index_name)
    return _to_out(db, row, _choice(db, ctx))


@router.post("/managed", response_model=StorageSettingsOut)
def choose_managed_storage(
    payload: ManagedStorageIn, request: Request, db: Session = Depends(get_db), ctx: Context = Depends(get_context)
):
    """Records the Admin's consent (who, when, from where, the exact words) on the consents table and uses Hi & Hello Managed Services.
    Any saved own-storage details are removed."""
    if not payload.accept:
        raise HTTPException(status_code=422, detail="You must accept to use Hi & Hello Managed Services.")
    row = _row(db)
    choice = _choice(db, ctx)
    plan = _switch_plan(db, ctx, row, choice, tenant_storage.PLATFORM_LOCATION, payload.confirm_delete)

    already = choice.value == STORAGE_MODE_MANAGED and (choice.proof or {}).get("version") == tenant_storage.CONSENT_VERSION
    if not already:
        removed = _run_plan(db, ctx, plan)
        now = datetime.now(timezone.utc)
        if row is None:
            row = TenantStorageSettings(tenant_id=ctx.tenant_id)
            db.add(row)
        row.mode = STORAGE_MODE_MANAGED
        row.aws_region = row.s3_bucket = row.pinecone_host = row.pinecone_index_name = row.pinecone_namespace = None
        row.secrets_enc = None
        row.updated_by_user_id = ctx.user.id
        proof = {"state": STORAGE_MODE_MANAGED, **_who(request, ctx, now), "version": tenant_storage.CONSENT_VERSION, "wording": tenant_storage.CONSENT_WORDING}
        _write_choice(db, ctx, STORAGE_MODE_MANAGED, proof, now)
        audit.record(
            db, "storage.choice_set", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="company", entity_id=ctx.tenant_id,
            details={"from": choice.value, "to": STORAGE_MODE_MANAGED, "consentVersion": tenant_storage.CONSENT_VERSION, **({"removed": removed} if removed else {})},
        )
        kb_cache.bump_tenant(db, ctx.tenant_id)  # search cache: the company's knowledge may now live somewhere else
        db.commit()
        db.refresh(row)
        tenant_storage.invalidate(ctx.tenant_id)
        kb_cache.purge_tenant(ctx.tenant_id)  # clean up: the key already changed, this removes the old entries from Redis
        logger.info("TENANT_STORAGE_MANAGED_ACCEPTED tenant=%s user=%s", ctx.tenant_id, ctx.user.id)
    return _to_out(db, row, _choice(db, ctx))


def _require_custom(db: Session, ctx: Context) -> None:
    if _choice(db, ctx).value != STORAGE_MODE_CUSTOM:
        raise HTTPException(status_code=409, detail="This is only available while the organisation uses its own AWS and Pinecone.")


def _own_accounts_error(exc: Exception) -> HTTPException:
    if isinstance(exc, tenant_storage.TenantStorageError):
        return HTTPException(status_code=409, detail=str(exc))
    logger.exception("KB_RESTORE_FAILED")
    return HTTPException(status_code=502, detail="Your own AWS or Pinecone could not be read just now. Check the details and try again.")


@router.get("/restore-scan", response_model=RestoreScanOut)
def restore_scan(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Looks in the organisation's OWN bucket and Pinecone index for Knowledge Base data from an earlier time that the app does not show
    (for example after a stay on Managed Services). Read only toward their accounts; saves nothing."""
    _require_custom(db, ctx)
    try:
        found = kb_restore.scan(db, ctx.tenant_id)
    except Exception as exc:  # noqa: BLE001
        raise _own_accounts_error(exc) from exc
    return RestoreScanOut(
        collections=len(found.collections),
        documents=found.document_count,
        unmatched_files=found.unmatched_files,
        items=[RestoreItemOut(id=str(c.id), name=c.name, documents=len(c.documents)) for c in found.collections],
    )


@router.post("/restore", response_model=RestoreResultOut)
def restore_from_own_accounts(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Writes our records again for what restore-scan found, with the old names from the name tags. Nothing is written to the
    organisation's accounts. Agent links are not restored: the Admin links the agents again."""
    _require_custom(db, ctx)
    try:
        counts = kb_restore.restore(db, ctx)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        raise _own_accounts_error(exc) from exc
    return RestoreResultOut(**counts)
