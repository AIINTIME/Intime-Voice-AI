import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from livekit import api
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import LIVEKIT_AGENT_NAME, settings
from app.database import get_db
from app.models.agent import Agent
from app.models.agent_tabs import TAB_FIELDS, TAB_OF_FIELD
from app.models.app_audit_log import AppAuditLog
from app.models.call import Call
from app.models.catalogue import (
    ACTION_DELETE_AGENT,
    ACTION_EDIT_DETAILS,
    ACTION_NEW_AGENT,
    ACTION_PUBLISH,
    ACTION_REVERT,
    ACTION_TEST,
    EDIT_DETAILS_FIELDS,
    TAB_KEYS,
    TAB_TOOLS,
)
from app.models.evaluator import Evaluator
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase
from app.models.playground_session import PlaygroundSession
from app.models.tool import Tool
from app.schemas.agent import (
    AgentAnalyticsOut,
    AgentBase,
    AgentCreate,
    AgentLimitsOut,
    AgentListResponse,
    AgentOut,
    AgentStatusUpdate,
    AgentUpdate,
)
from app.schemas.agent_version import (
    AgentVersionDetail,
    AgentVersionListResponse,
    AgentVersionSummary,
    PublishVersionRequest,
    TestCallTokenResponse,
    TestChatRequest,
    TestChatResponse,
)
from app.schemas.playground_session import (
    PlaygroundSessionListResponse,
    PlaygroundSessionOut,
    PlaygroundSessionSummary,
)
from app.services import agent_limits, agent_purge, agent_versions, audit, livekit_dispatch, recycle_bin
from app.models.access import PAGE_KEYS
from app.services.tenancy import (
    Context,
    get_context,
    get_scoped,
    require_any_page,
    require_item,
    require_item_edit,
    require_page,
    scope,
    stamp_new,
    view_only_detail,
)
from app.services.test_reply import generate_test_reply

# Every route needs a login and only touches this tenant's agents (a User: only the agents assigned to or created by
# them). Changing or testing an agent needs the Agent Studio page. Reading the agent list or one agent is allowed with
# ANY page, because the Telephony, Dashboard, Campaigns and other screens fill their dropdowns from it. The public
# landing-page demo reuses build_test_call_token, not these routes.
router = APIRouter(prefix="/api/agents", tags=["agents"], dependencies=[Depends(get_context)])
_STUDIO = [Depends(require_page("agent_studio.agents"))]
_ANY_PAGE = [Depends(require_any_page(*PAGE_KEYS))]


def _auto_select_realtime_engine(stt_primary: str | None, stt_fallback: str | None) -> str:
    """LiveKit is the platform's only calling engine — the previous "custom" engine this used to
    be able to fall back to (when an STT provider had no LiveKit plugin) has been removed, so
    there's nowhere else to route a call regardless of provider choice. Kept as a real function
    (not inlined) so the write site stays obvious if a future STT provider without a LiveKit
    implementation needs a real decision (write a plugin, as was done for Smallest AI's Pulse —
    see app/livekit/smallest_stt.py — or reject that combination here at save time)."""
    return "livekit"


def _to_agent_out(db: Session, agent: Agent) -> AgentOut:
    out = AgentOut.model_validate(agent)
    next_version = (agent.live_version or 0) + 1
    out.latest_draft_version = f"v{next_version}"
    out.current_published_version = f"v{agent.live_version}" if agent.published_at and agent.live_version else None
    out.knowledge_collection_ids = list(
        db.scalars(
            select(AgentKnowledgeBase.collection_id).where(AgentKnowledgeBase.agent_id == agent.id)
        )
    )
    return out


@router.get("", response_model=AgentListResponse, dependencies=_ANY_PAGE)
def list_agents(
    search: str | None = None,
    client: str | None = None,
    status: str | None = None,
    trash: bool = Query(default=False, description="true: the Recycle bin (agents deleted but not yet deleted permanently)"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    stmt = scope(select(Agent), Agent, ctx).where(Agent.deleted_at.is_not(None) if trash else Agent.deleted_at.is_(None))
    if client:
        stmt = stmt.where(Agent.client == client)
    if status:
        stmt = stmt.where(Agent.status == status)
    if search:
        stmt = stmt.where(Agent.name.ilike(f"%{search}%"))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    stmt = stmt.order_by(Agent.deleted_at.desc() if trash else Agent.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
    agents = db.scalars(stmt).all()

    return AgentListResponse(
        agents=[_to_agent_out(db, a) for a in agents],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/limits", response_model=AgentLimitsOut, dependencies=_ANY_PAGE)
def get_agent_limits(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """What the platform allows this company (all its users together) and how much it has used. `enforced` is false only on a
    database without the Super Admin's limits table: then nothing is capped."""
    limits = agent_limits.get_limits(db, ctx.tenant_id)
    return AgentLimitsOut(
        enforced=limits.enforced,
        max_agents=limits.max_agents,
        max_versions_per_agent=limits.max_versions_per_agent,
        agents_used=agent_limits.count_agents(db, ctx.tenant_id),
    )


def _require_agent_slot(db: Session, ctx: Context) -> None:
    """409 `agent_limit_reached` when the company already has its maximum of agents (the Recycle bin does not count). The company
    lock makes two creations at the same moment wait for each other, so both cannot pass the count."""
    limits = agent_limits.get_limits(db, ctx.tenant_id)
    if not limits.enforced:
        return
    agent_limits.lock_company(db, ctx.tenant_id)
    if agent_limits.count_agents(db, ctx.tenant_id) >= limits.max_agents:
        raise HTTPException(status_code=409, detail=agent_limits.agent_limit_reached(limits))


@router.get("/languages", response_model=list[str], dependencies=_ANY_PAGE)
def list_agent_languages(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Real, distinct Agent.primary_language values actually set by someone in the builder —
    powers the Executive Dashboard's language filter dropdown. Returns an empty list until at
    least one agent has a language configured (see basic-settings-tab.tsx's Primary Language
    field); never a hardcoded guess at what languages "should" exist."""
    values = db.scalars(
        scope(select(Agent.primary_language), Agent, ctx)
        .where(Agent.deleted_at.is_(None), Agent.primary_language.is_not(None))
        .distinct()
    ).all()
    return sorted(values)


@router.get("/{agent_id}", response_model=AgentOut, dependencies=_ANY_PAGE)
def get_agent(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent or agent.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return _to_agent_out(db, agent)


def _check_references(db: Session, ctx: Context, data: dict) -> None:
    """An agent stores the ids of its default evaluator, its tools and its knowledge collections. Each one must be a record
    the caller can see in their own tenant: otherwise a User could save another company's tool id (a webhook URL and its
    secret headers) on their agent and the voice worker would call it. 404 for anything else, like every other lookup."""
    evaluator_id = data.get("default_evaluator_id")
    if evaluator_id and not get_scoped(db, Evaluator, evaluator_id, ctx):
        raise HTTPException(status_code=404, detail="Evaluator not found")
    for config in data.get("tool_configs") or []:
        raw = config.get("toolId") if isinstance(config, dict) else None
        if not raw:
            continue
        try:
            tool_id = uuid.UUID(str(raw))
        except ValueError:
            raise HTTPException(status_code=422, detail="A tool id is not valid")
        tool = get_scoped(db, Tool, tool_id, ctx)
        if not tool or not tool.is_active:  # a tool in Deleted tools or removed cannot be put on an agent
            raise HTTPException(status_code=404, detail="Tool not found")
    for config in data.get("kb_tools") or []:
        raw = config.get("collectionId") if isinstance(config, dict) else None
        if not raw:
            continue
        try:
            collection_id = uuid.UUID(str(raw))
        except ValueError:
            raise HTTPException(status_code=422, detail="A knowledge collection id is not valid")
        collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
        if not collection or collection.deleted_at is not None:
            raise HTTPException(status_code=404, detail="Collection not found")


def _dump_call_transfers(call_transfers: list | None) -> list[dict] | None:
    """`AgentCreate`/`AgentUpdate.model_dump()` (no by_alias) would otherwise store this JSON
    column's nested objects with snake_case keys, silently diverging from every other JSON column
    on this model (mcp_servers, kb_tools, ...), which are untyped dicts that keep whatever
    camelCase shape the frontend sent. Re-dumped with by_alias=True so call_transfers' on-disk
    shape stays camelCase too, matching frontend's CallTransfer TS type unchanged."""
    if call_transfers is None:
        return None
    return [ct.model_dump(by_alias=True) for ct in call_transfers]


def _reset_capped_tabs(ctx: Context, data: dict) -> None:
    """A tab the platform lowered to View cannot be filled in by the person creating the agent: its settings start at the server
    defaults, whatever the request carries. (Refusing instead would stop that company creating any agent, because the builder
    sends every tab's starting values with the first save.)"""
    for tab in TAB_KEYS:
        if not ctx.is_view_only(tab):
            continue
        for field in TAB_FIELDS[tab]:
            if field in AgentBase.model_fields:
                data[field] = AgentBase.model_fields[field].get_default(call_default_factory=True)


def _refuse_capped_tab_changes(ctx: Context, agent: Agent, updates: dict) -> None:
    """403 if the save would CHANGE a setting of a tab the platform lowered to View, or the name, category or client while
    "Edit name and category" is View. A value equal to the stored one is not a change, so a client that sends the whole agent is
    not refused for the parts it did not touch. Nothing has been written yet."""
    if not ctx.caps:
        return
    changed = {
        TAB_OF_FIELD[field]
        for field, value in updates.items()
        if field in TAB_OF_FIELD and ctx.is_view_only(TAB_OF_FIELD[field]) and getattr(agent, field, None) != value
    }
    # None and "" are the same here (an empty category is no category), so a screen that sends "" for an unset field is not refused.
    if any(field in EDIT_DETAILS_FIELDS and (getattr(agent, field, None) or None) != (value or None) for field, value in updates.items()):
        changed.add(ACTION_EDIT_DETAILS)
    require_item_edit(ctx, *changed)


_UPDATE_AUDIT_WINDOW = timedelta(minutes=10)


def _audit_agent_update(db: Session, ctx: Context, agent: Agent, fields: set[str]) -> None:
    """`agent.updated`: which settings a person changed, by FIELD NAME only (never the values: a prompt can be long and is business
    information). The builder autosaves every few seconds, so a field is written once per person per agent per 10 minutes: a field already
    named in that window is not named again. The caller passes only fields whose value really changed."""
    if not audit.ENABLED or not fields:
        return
    already: set[str] = set()
    try:
        with db.begin_nested():  # a failed look-up must not poison the save
            rows = db.execute(
                select(AppAuditLog.details).where(
                    AppAuditLog.action == "agent.updated",
                    AppAuditLog.entity_id == str(agent.id),
                    AppAuditLog.actor_user_id == ctx.user.id,
                    AppAuditLog.occurred_at >= datetime.now(timezone.utc) - _UPDATE_AUDIT_WINDOW,
                )
            ).scalars().all()
        for details in rows:
            already.update((details or {}).get("fields") or [])
    except Exception:
        already = set()
    new = sorted(fields - already)
    if new:
        audit.record(db, "agent.updated", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "fields": new})


@router.post("", response_model=AgentOut, status_code=201, dependencies=[*_STUDIO, Depends(require_item(ACTION_NEW_AGENT))])
def create_agent(payload: AgentCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    data = payload.model_dump()
    data["call_transfers"] = _dump_call_transfers(payload.call_transfers)
    _reset_capped_tabs(ctx, data)
    data["realtime_engine"] = _auto_select_realtime_engine(data.get("stt_primary"), data.get("stt_fallback"))
    _check_references(db, ctx, data)
    _require_agent_slot(db, ctx)
    agent = stamp_new(ctx, Agent(**data))
    db.add(agent)
    db.flush()
    audit.record(db, "agent.created", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "type": agent.type})
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.patch("/{agent_id}", response_model=AgentOut, dependencies=_STUDIO)
def update_agent(agent_id: uuid.UUID, payload: AgentUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Every builder tab calls this with just the fields it owns — e.g. the LLM tab PATCHes
    only llmPrimary/llmFallback/temperature/maxTokens, replacing the old local-useState-only
    editing where every tab's changes vanished on refresh."""
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    updates = payload.model_dump(exclude_unset=True)
    updates.pop("realtime_engine", None)  # not a client-settable field — always derived below
    if "call_transfers" in updates:
        updates["call_transfers"] = _dump_call_transfers(payload.call_transfers)
    _refuse_capped_tab_changes(ctx, agent, updates)  # a tab the platform set to View cannot be changed, even by a direct call
    _check_references(db, ctx, updates)

    changed = {field for field, value in updates.items() if getattr(agent, field, None) != value}  # the builder sends every field on each save
    for field, value in updates.items():
        setattr(agent, field, value)

    agent.realtime_engine = _auto_select_realtime_engine(agent.stt_primary, agent.stt_fallback)

    _audit_agent_update(db, ctx, agent, changed)
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.patch("/{agent_id}/status", response_model=AgentOut, dependencies=_STUDIO)
def update_agent_status(agent_id: uuid.UUID, payload: AgentStatusUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    require_item_edit(ctx, ACTION_PUBLISH)  # Publish, Unpublish and the status menu are one control for the platform
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    before = agent.status
    agent.status = payload.status
    if before != payload.status:
        audit.record(db, "agent.status_changed", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "from": before, "to": payload.status})
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.get("/{agent_id}/analytics", response_model=AgentAnalyticsOut, dependencies=_STUDIO)
def get_agent_analytics(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    calls = db.scalars(select(Call).where(Call.agent_id == agent_id)).all()

    total_calls = len(calls)
    answered_calls = sum(1 for c in calls if c.ended_at is not None)
    durations = [c.duration_sec for c in calls if c.duration_sec is not None]
    avg_duration_sec = sum(durations) / len(durations) if durations else None
    last_call_at = max((c.started_at for c in calls), default=None)

    disposition_breakdown: dict[str, int] = {}
    for c in calls:
        disposition_breakdown[c.disposition] = disposition_breakdown.get(c.disposition, 0) + 1

    return AgentAnalyticsOut(
        total_calls=total_calls,
        answered_calls=answered_calls,
        avg_duration_sec=avg_duration_sec,
        last_call_at=last_call_at,
        disposition_breakdown=disposition_breakdown,
    )


@router.delete("/{agent_id}", status_code=204, dependencies=[*_STUDIO, Depends(require_item(ACTION_DELETE_AGENT))])
async def delete_agent(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Soft delete, not a real row delete — agents.id is referenced by agent_versions and
    agent_knowledge_collections (no ondelete, so a real DELETE would 500 on Postgres's FK
    constraint the moment either has a row for this agent, which every real/test agent does) and
    by calls/scheduled_calls, whose history should keep showing the agent's real name (see
    app/routers/calls.py::_to_call_out), not lose it to a nulled-out foreign key. list_agents
    filters deleted_at IS NULL; get_agent 404s once this is set.

    Unless the company has turned the Agents recycle bin off (Settings > Recycle Bin): then this
    does the same soft delete and immediately follows it with the same purge
    `delete_agent_permanently` does, in one request."""
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent or agent.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Agent not found")

    # Read before any mutation: on a missing-table rollback (see app/services/recycle_bin.py) there is nothing yet
    # in this transaction to lose.
    skip_bin = not recycle_bin.enabled(db, ctx.tenant_id, recycle_bin.KIND_AGENT)
    agent.deleted_at = datetime.now(timezone.utc)
    audit.record(db, "agent.deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name})
    if skip_bin:
        name, key = agent.name, agent.id
        counts = await agent_purge.purge_agent(db, agent)
        audit.record(db, "agent.purged", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=key, details={"name": name, **counts})
    db.commit()
    return None


@router.post("/{agent_id}/restore", response_model=AgentOut, dependencies=[*_STUDIO, Depends(require_item(ACTION_DELETE_AGENT))])
def restore_agent(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Takes an agent out of the Recycle bin, with its versions, links and settings as they were. Refused (409 `agent_limit_reached`)
    while the company is at its agent limit, because the agent counts again once it is back."""
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent or agent.deleted_at is None:
        raise HTTPException(status_code=404, detail="Agent not found in the Recycle bin")
    _require_agent_slot(db, ctx)
    agent.deleted_at = None
    audit.record(db, "agent.restored", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name})
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.delete("/{agent_id}/permanent", status_code=204, dependencies=[*_STUDIO, Depends(require_item(ACTION_DELETE_AGENT))])
async def delete_agent_permanently(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Deletes an agent that is in the Recycle bin from the database for good. It cannot be undone. Its calls, campaigns, scheduled calls
    and Test Agent chats stay and show "Deleted agent" (app/services/agent_purge.py says exactly what goes and what stays)."""
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent or agent.deleted_at is None:
        raise HTTPException(status_code=404, detail="Agent not found in the Recycle bin")
    name, key = agent.name, agent.id
    counts = await agent_purge.purge_agent(db, agent)
    audit.record(db, "agent.purged", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=key, details={"name": name, **counts})
    db.commit()
    return None


@router.get("/{agent_id}/knowledge-collections", response_model=list[uuid.UUID], dependencies=_STUDIO)
def list_agent_knowledge_collections(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return list(
        db.scalars(select(AgentKnowledgeBase.collection_id).where(AgentKnowledgeBase.agent_id == agent_id))
    )


@router.post("/{agent_id}/knowledge-collections/{collection_id}", status_code=204, dependencies=_STUDIO)
def attach_knowledge_collection(agent_id: uuid.UUID, collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Persists which Knowledge Base collections an agent uses on a live call — previously the
    Knowledge tab's attach toggle was local UI state only and reset on every page refresh."""
    require_item_edit(ctx, TAB_TOOLS)
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")

    if not db.get(AgentKnowledgeBase, (agent_id, collection_id)):
        db.add(AgentKnowledgeBase(agent_id=agent_id, collection_id=collection_id))
        db.commit()
    return None


@router.delete("/{agent_id}/knowledge-collections/{collection_id}", status_code=204, dependencies=_STUDIO)
def detach_knowledge_collection(agent_id: uuid.UUID, collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    require_item_edit(ctx, TAB_TOOLS)
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    link = db.get(AgentKnowledgeBase, (agent_id, collection_id))
    if link:
        db.delete(link)
        db.commit()
    return None


def _to_version_summary(version, live_version: int | None) -> AgentVersionSummary:
    return AgentVersionSummary(
        id=version.id,
        version_number=version.version_number,
        notes=version.notes,
        created_at=version.created_at,
        is_live=version.version_number == live_version,
    )


@router.get("/{agent_id}/versions", response_model=AgentVersionListResponse, dependencies=_STUDIO)
def list_versions(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    versions = agent_versions.list_versions(db, agent_id)
    return AgentVersionListResponse(versions=[_to_version_summary(v, agent.live_version) for v in versions])


@router.get("/{agent_id}/versions/{version_number}", response_model=AgentVersionDetail, dependencies=_STUDIO)
def get_version(agent_id: uuid.UUID, version_number: int, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    version = agent_versions.get_version(db, agent_id, version_number)
    if not version:
        raise HTTPException(status_code=404, detail="Version not found")
    return AgentVersionDetail(
        **_to_version_summary(version, agent.live_version).model_dump(),
        snapshot=version.snapshot,
    )


@router.post("/{agent_id}/versions", response_model=AgentVersionSummary, status_code=201, dependencies=_STUDIO)
def publish_version(agent_id: uuid.UUID, payload: PublishVersionRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Snapshots the agent's current draft state (everything the builder tabs have autosaved
    so far) as a new immutable version and makes it the one real calls / Test Agent use — see
    app/services/agent_versions.py for why edits alone don't affect live behavior until this
    is called."""
    require_item_edit(ctx, ACTION_PUBLISH)
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    # At the limit the oldest version(s) make room (first in, first out), but only the ones the person confirmed. The delete and the
    # publish are one transaction, so a failed publish deletes nothing. The oldest may be the live one: the new version replaces it.
    replaced = []
    limits = agent_limits.get_limits(db, ctx.tenant_id)
    if limits.enforced:
        agent_limits.lock_company(db, ctx.tenant_id)
        oldest_first = agent_versions.list_versions(db, agent.id)[::-1]
        excess = len(oldest_first) - limits.max_versions_per_agent + 1
        if excess > 0:
            if not payload.replace_versions:
                raise HTTPException(status_code=409, detail=agent_limits.version_limit_reached(limits))
            replaced = oldest_first[:excess]
            if sorted(payload.replace_versions) != [v.version_number for v in replaced]:
                raise HTTPException(status_code=409, detail=agent_limits.version_list_changed())

    status_before = agent.status
    version = agent_versions.publish_version(db, agent, payload.notes)
    agent.status = "active"
    for old in replaced:
        db.delete(old)
        audit.record(
            db, "agent.version_deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id,
            details={"name": agent.name, "version": old.version_number, "replacedBy": version.version_number},
        )
    audit.record(
        db, "agent.published", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id,
        details={"name": agent.name, "version": version.version_number, "notes": payload.notes, "statusBefore": status_before},
    )
    db.commit()
    db.refresh(agent)
    db.refresh(version)
    return _to_version_summary(version, agent.live_version)


@router.delete("/{agent_id}/versions/{version_number}", status_code=204, dependencies=_STUDIO)
def delete_version(agent_id: uuid.UUID, version_number: int, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Frees a place under the company's versions-per-agent limit. The live version cannot be deleted (calls and Test Agent use it).
    Needs the same access as Publish, because it is what lets a full agent publish again."""
    require_item_edit(ctx, ACTION_PUBLISH)
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent or agent.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Agent not found")
    if version_number == agent.live_version:
        raise HTTPException(
            status_code=409,
            detail={"code": "live_version_protected", "message": "The live version cannot be deleted. Publish or revert to another version first."},
        )
    version = agent_versions.get_version(db, agent.id, version_number)
    if not version:
        raise HTTPException(status_code=404, detail="Version not found")
    db.delete(version)
    audit.record(db, "agent.version_deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "version": version_number})
    db.commit()
    return None


@router.post("/{agent_id}/versions/{version_number}/revert", response_model=AgentOut, dependencies=_STUDIO)
def revert_to_version(agent_id: uuid.UUID, version_number: int, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Restores a past version's config onto the live draft row and makes it the published
    version again — both the builder and real calls go back to exactly that state, and the agent is Active."""
    require_item_edit(ctx, ACTION_REVERT)
    # A revert rewrites every tab from the old version, so it cannot run while any tab is View only.
    capped_tabs = [t for t in TAB_KEYS if ctx.is_view_only(t)]
    if capped_tabs:
        raise HTTPException(status_code=403, detail=f"A version cannot be restored while a tab is View only. {view_only_detail(capped_tabs)}")
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    version = agent_versions.revert_to_version(db, agent, version_number)
    if not version:
        raise HTTPException(status_code=404, detail="Version not found")

    # A live version means Active. Not when Publish and Unpublish is View only: that lock covers the status too.
    if agent.status != "active" and not ctx.is_view_only(ACTION_PUBLISH):
        audit.record(db, "agent.status_changed", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "from": agent.status, "to": "active"})
        agent.status = "active"
    audit.record(db, "agent.reverted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="agent", entity_id=agent.id, details={"name": agent.name, "version": version_number})
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.post("/{agent_id}/test-chat", response_model=TestChatResponse, dependencies=_STUDIO)
def test_chat(agent_id: uuid.UUID, payload: TestChatRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Text-only sanity check of the agent's *published* configuration (prompt, LLM, Knowledge
    Base) without placing a real phone call — app/services/test_reply.py::generate_test_reply,
    driven by typed messages instead of transcribed speech, with no TTS/audio involved.

    Persists the conversation to a PlaygroundSession row (session_id is None on the first turn,
    then echoed back on every later turn of the same conversation). `messages` is overwritten
    with the full accumulated history on every call rather than appended to, since the client
    already resends the whole history each turn — overwriting sidesteps any duplicate-append risk
    entirely."""
    require_item_edit(ctx, ACTION_TEST)
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    agent_versions.resolve_effective_agent(db, agent)

    history = [{"role": m.role, "content": m.content} for m in payload.messages]
    last_user_message = next((m.content for m in reversed(payload.messages) if m.role == "user"), "")

    reply, llm_provider = generate_test_reply(agent, last_user_message, history)

    if payload.session_id:
        session = db.get(PlaygroundSession, payload.session_id)
        if not session or session.agent_id != agent_id:
            raise HTTPException(status_code=404, detail="Playground session not found")
    else:
        session = stamp_new(ctx, PlaygroundSession(agent_id=agent_id, messages=[]))
        db.add(session)

    session.messages = history + [{"role": "assistant", "content": reply}]
    db.commit()
    db.refresh(session)

    return TestChatResponse(
        reply=reply, used_version=agent.live_version, llm_provider=llm_provider, session_id=session.id
    )


def _session_preview(messages: list[dict]) -> str:
    first_user = next((m["content"] for m in messages if m.get("role") == "user"), "")
    return first_user[:80]


@router.get("/{agent_id}/playground-sessions", response_model=PlaygroundSessionListResponse, dependencies=_STUDIO)
def list_playground_sessions(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    sessions = db.scalars(
        select(PlaygroundSession)
        .where(PlaygroundSession.agent_id == agent_id)
        .order_by(PlaygroundSession.updated_at.desc())
        .limit(50)
    ).all()
    return PlaygroundSessionListResponse(
        sessions=[
            PlaygroundSessionSummary(
                id=s.id,
                message_count=len(s.messages or []),
                preview=_session_preview(s.messages or []),
                created_at=s.created_at,
                updated_at=s.updated_at,
            )
            for s in sessions
        ]
    )


@router.get("/{agent_id}/playground-sessions/{session_id}", response_model=PlaygroundSessionOut, dependencies=_STUDIO)
def get_playground_session(agent_id: uuid.UUID, session_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    session = db.get(PlaygroundSession, session_id)
    if not session or session.agent_id != agent_id:
        raise HTTPException(status_code=404, detail="Playground session not found")
    return PlaygroundSessionOut(
        id=session.id,
        message_count=len(session.messages or []),
        preview=_session_preview(session.messages or []),
        messages=session.messages or [],
        created_at=session.created_at,
        updated_at=session.updated_at,
    )


@router.delete("/{agent_id}/playground-sessions/{session_id}", status_code=204, dependencies=_STUDIO)
def delete_playground_session(agent_id: uuid.UUID, session_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    require_item_edit(ctx, ACTION_TEST)
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    session = db.get(PlaygroundSession, session_id)
    if not session or session.agent_id != agent_id:
        raise HTTPException(status_code=404, detail="Playground session not found")
    db.delete(session)
    db.commit()
    return None


async def build_test_call_token(
    agent_id: uuid.UUID, *, empty_timeout: int = 120, ttl_seconds: int | None = None, user_id: uuid.UUID | None = None
) -> TestCallTokenResponse:
    """Creates the LiveKit test room (production worker dispatched into it) and a join token for
    the browser. Shared by the authenticated Test Agent endpoint below and the public landing-page
    voice demo (app/routers/public_demo.py), so both run the exact same pipeline.

    `user_id` is the logged-in person who started the test (the authenticated endpoint passes it; the public demo has no
    user and leaves it out). It goes into the dispatch metadata so the worker can store it with the call's usage."""
    livekit_dispatch._require_configured()
    metadata: dict[str, str] = {"test_agent_id": str(agent_id)}
    if user_id is not None:
        metadata["test_user_id"] = str(user_id)

    room_name = f"test-{uuid.uuid4()}"
    identity = f"tester-{uuid.uuid4()}"

    lk_api = livekit_dispatch.build_lk_api()
    try:
        await lk_api.room.create_room(
            api.CreateRoomRequest(
                name=room_name,
                empty_timeout=empty_timeout,
                agents=[
                    api.RoomAgentDispatch(
                        agent_name=LIVEKIT_AGENT_NAME,
                        metadata=json.dumps(metadata),
                    )
                ],
            )
        )
    finally:
        await lk_api.aclose()

    builder = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name("Tester")
        .with_grants(
            api.VideoGrants(room_join=True, room=room_name, can_publish=True, can_subscribe=True)
        )
    )
    if ttl_seconds:
        from datetime import timedelta

        builder = builder.with_ttl(timedelta(seconds=ttl_seconds))
    return TestCallTokenResponse(url=settings.livekit_url, token=builder.to_jwt(), room_name=room_name)


@router.post("/{agent_id}/test-call/token", response_model=TestCallTokenResponse, dependencies=_STUDIO)
async def create_test_call_token(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Real-time VOICE sanity check of the agent's *published* configuration — unlike
    `test-chat` (text only), this dispatches the exact same production worker
    (app/livekit/worker.py::entrypoint) into a real LiveKit room that the browser joins over
    WebRTC, so STT/LLM/TTS/interruption handling/noise cancellation all run exactly as they
    would on a real call. No phone number or SIP leg is involved anywhere — this never reaches
    Vobiz. The room is created here (not left to the browser's own join to create it) with the
    agent dispatch embedded directly in `CreateRoomRequest.agents` — the same real,
    already-proven mechanism app/services/livekit_inbound.py uses for inbound SIP dispatch
    (`RoomConfiguration.agents` / `RoomAgentDispatch`), just attached to an explicit room-create
    call instead of a SIP dispatch rule, so the agent is guaranteed to be dispatched before (or
    exactly as) the browser connects rather than racing a separate dispatch call against the
    client's own join. `empty_timeout` ensures a token that's generated but never used by the
    browser doesn't leave an orphaned room running the agent indefinitely."""
    require_item_edit(ctx, ACTION_TEST)
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return await build_test_call_token(agent_id, user_id=ctx.user.id)
