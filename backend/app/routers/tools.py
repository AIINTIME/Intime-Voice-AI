import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.catalogue import ACTION_DELETE_TOOL, ACTION_EDIT_TOOL, ACTION_NEW_TOOL, ACTION_TEST_TOOL
from app.models.tool import Tool
from app.schemas.tool import ToolCreate, ToolListResponse, ToolOut, ToolTestRequest, ToolTestResponse, ToolUpdate
from app.services.tenancy import Context, get_context, get_scoped, require_access, require_item, scope, stamp_new
from app.services.tool_webhook import call_tool_webhook
from app.services.webhook_security import WebhookUrlError, validate_webhook_url

# Agent Studio page; every route needs a login, the page, and only touches this tenant's tools (and, for a User, only
# the tools assigned to or created by them).
router = APIRouter(prefix="/api/tools", tags=["tools"], dependencies=[Depends(require_access(read=("agent_studio.tools", "agent_studio.agents"), write=("agent_studio.tools",)))])


@router.get("", response_model=ToolListResponse)
def list_tools(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    tools = db.scalars(scope(select(Tool), Tool, ctx).order_by(Tool.created_at.desc())).all()
    return ToolListResponse(tools=[ToolOut.model_validate(t) for t in tools])


@router.get("/{tool_id}", response_model=ToolOut)
def get_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool:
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
    db.commit()
    db.refresh(tool)
    return ToolOut.model_validate(tool)


@router.patch("/{tool_id}", response_model=ToolOut, dependencies=[Depends(require_item(ACTION_EDIT_TOOL))])
def update_tool(tool_id: uuid.UUID, payload: ToolUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool:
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
    if not tool:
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


@router.delete("/{tool_id}", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_TOOL))])
def delete_tool(tool_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Hard delete — unlike agents, a tool has no history that needs to survive it. An agent
    still referencing this id in its tool_configs just skips it at call time (see
    app/livekit/agent_session.py::build_custom_tools), the same "missing ref is skipped, not a
    crash" behavior as an agent's mcp_servers entries."""
    tool = get_scoped(db, Tool, tool_id, ctx)
    if not tool:
        raise HTTPException(status_code=404, detail="Tool not found")
    db.delete(tool)
    db.commit()
    return None
