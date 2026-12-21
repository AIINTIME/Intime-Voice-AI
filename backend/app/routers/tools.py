import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.catalogue import ACTION_DELETE_TOOL, ACTION_EDIT_TOOL, ACTION_NEW_TOOL, ACTION_TEST_TOOL
from app.models.tool import Tool
from app.schemas.tool import ToolCreate, ToolListResponse, ToolOut, ToolTestRequest, ToolTestResponse, ToolUpdate
from app.services import audit, recycle_bin, retention
from app.services.tenancy import Context, get_context, get_scoped, require_access, require_item, scope, stamp_new
from app.services.tool_webhook import call_tool_webhook
from app.services.webhook_security import WebhookUrlError, validate_webhook_url

# Agent Studio page; every route needs a login, the page, and only touches this tenant's tools (and, for a User, only
# the tools assigned to or created by them).
router = APIRouter(prefix="/api/tools", tags=["tools"], dependencies=[Depends(require_access(read=("agent_studio.tools", "agent_studio.agents"), write=("agent_studio.tools",)))])


def _in_deleted_tools(tool) -> bool:
    """In the Deleted tools view: moved there by a Delete, not yet removed. A removed tool is hidden from this application."""
    return tool.deleted_at is not None and tool.removed_at is None


@router.get("", response_model=ToolListResponse)
def list_tools(
    state: Literal["active", "deleted"] = Query(default="active"),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    """`state=active` (default): the tools in use. `state=deleted`: the Deleted tools view. A removed tool is in neither."""
    stmt = scope(select(Tool), Tool, ctx).where(Tool.removed_at.is_(None))
    stmt = stmt.where(Tool.deleted_at.is_not(None)) if state == "deleted" else stmt.where(Tool.deleted_at.is_(None))
    order = Tool.deleted_at.desc() if state == "deleted" else Tool.created_at.desc()
    tools = db.scalars(stmt.order_by(order)).all()
    return ToolListResponse(tools=[ToolOut.model_validate(t) for t in tools])


@router.get("/{tool_id}", response_model=ToolOut)
def get_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not tool.is_active:
        raise HTTPException(status_code=404, detail="Tool not found")
    return ToolOut.model_validate(tool)


@router.post("", response_model=ToolOut, status_code=201, dependencies=[Depends(require_item(ACTION_NEW_TOOL))])
def create_tool(payload: ToolCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    try:
        validate_webhook_url(payload.url)
    except WebhookUrlError as e:
        raise HTTPException(status_code=422, detail=str(e))
    tool = stamp_new(ctx, Tool(**payload.model_dump()))
    db.add(tool)
    db.flush()
    audit.record(db, "tool.created", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="tool", entity_id=tool.id, details={"name": tool.name})
    db.commit()
    db.refresh(tool)
    return ToolOut.model_validate(tool)


@router.patch("/{tool_id}", response_model=ToolOut, dependencies=[Depends(require_item(ACTION_EDIT_TOOL))])
def update_tool(tool_id: uuid.UUID, payload: ToolUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not tool.is_active:
        raise HTTPException(status_code=404, detail="Tool not found")

    fields = payload.model_dump(exclude_unset=True)
    new_url = fields.get("url", tool.url)
    if new_url != tool.url:
        try:
            validate_webhook_url(new_url)
        except WebhookUrlError as e:
            raise HTTPException(status_code=422, detail=str(e))

    for field, value in fields.items():
        setattr(tool, field, value)

    # Field names only: a tool's headers and URL can carry a secret, so their values are not copied into the log.
    audit.record(db, "tool.updated", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="tool", entity_id=tool.id, details={"name": tool.name, "fields": sorted(fields)})
    db.commit()
    db.refresh(tool)
    return ToolOut.model_validate(tool)


@router.post("/{tool_id}/test", response_model=ToolTestResponse, dependencies=[Depends(require_item(ACTION_TEST_TOOL))])
async def test_tool(
    tool_id: uuid.UUID, payload: ToolTestRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)
):
    """Fires the exact same HTTP request a real call would make (see
    app/services/tool_webhook.py) with builder-supplied sample arguments, so a green result here
    means the tool will really work mid-call — not a fabricated response."""
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not tool.is_active:
        raise HTTPException(status_code=404, detail="Tool not found")

    headers = {h["key"]: h["value"] for h in (tool.headers or []) if h.get("key")}
    try:
        result = await call_tool_webhook(
            url=tool.url,
            http_method=tool.http_method,
            headers=headers,
            timeout_ms=tool.timeout_ms,
            arguments=payload.arguments,
        )
        ok = 200 <= result["status"] < 300
        return ToolTestResponse(ok=ok, status=result["status"], latency_ms=result["latency_ms"], body=result["body"])
    except Exception as e:
        return ToolTestResponse(ok=False, latency_ms=0, error=str(e))


# A tool is never deleted from the database (see app/models/tool.py for the three states). The three routes below all follow the
# delete_tool button of the Super Admin catalogue, so a company whose delete_tool is at View cannot move, restore or remove a tool.
@router.delete("/{tool_id}", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_TOOL))])
def delete_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Delete on an active tool: it moves to the Deleted tools view (the row stays, and its company can restore it). An agent that
    still lists the tool in tool_configs skips it at call time (app/livekit/agent_session.py::build_custom_tools); a restore
    makes it work for that agent again.

    Unless the company has turned the Tools recycle bin off (Settings > Recycle Bin): then this immediately follows with the
    same removal `remove_tool` does, in one request."""
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not tool.is_active:
        raise HTTPException(status_code=404, detail="Tool not found")
    # Read before any mutation: on a missing-table rollback (see app/services/recycle_bin.py) there is nothing yet
    # in this transaction to lose.
    skip_bin = not recycle_bin.enabled(db, ctx.tenant_id, recycle_bin.KIND_TOOLS)
    tool.deleted_at = datetime.now(timezone.utc)
    audit.record(db, "tool.deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="tool", entity_id=tool.id, details={"name": tool.name, "to": "deleted_tools"})
    if skip_bin:
        _remove_tool(db, ctx, tool)
    db.commit()
    return None


@router.post("/{tool_id}/restore", response_model=ToolOut, dependencies=[Depends(require_item(ACTION_DELETE_TOOL))])
def restore_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """From the Deleted tools view back to the active tools."""
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not _in_deleted_tools(tool):
        raise HTTPException(status_code=404, detail="Tool not found")
    tool.deleted_at = None
    audit.record(db, "tool.restored", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="tool", entity_id=tool.id, details={"name": tool.name})
    db.commit()
    db.refresh(tool)
    return ToolOut.model_validate(tool)


def _remove_tool(db: Session, ctx: Context, tool: Tool) -> None:
    """Shared by the Deleted tools view's own remove button and, when the company's Tools recycle bin is off, by
    delete_tool itself. Caller commits.

    What happens to the row follows the company's Tools retention box (Settings > Personalization, app/services/retention.py), read
    at this moment: on, the row stays in the database and only the Super Admin application can give it back; off, the row is deleted
    for real and nobody can."""
    kept = retention.keep_after_purge(db, ctx.tenant_id, retention.KIND_TOOLS)
    name, tool_key = tool.name, tool.id
    if kept:
        tool.removed_at = datetime.now(timezone.utc)
    else:
        retention.delete_tool_for_good(db, tool)
    audit.record(db, "tool.removed", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="tool", entity_id=tool_key, details={"name": name, "keptForSuperAdmin": kept, "destroyed": not kept})


@router.post("/{tool_id}/remove", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_TOOL))])
def remove_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Delete from the Deleted tools view: the tool disappears from this company and all its users. A separate route from DELETE, so a
    double click on Delete can never remove a tool by accident."""
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool or not _in_deleted_tools(tool):
        raise HTTPException(status_code=404, detail="Tool not found")
    _remove_tool(db, ctx, tool)
    db.commit()
    return None
