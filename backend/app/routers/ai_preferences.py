"""Settings > Model & AI Preferences: what the organization may use (set by the Super Admin). Read only.

Admin only, every route. The tenant is always the signed-in user's own, never read from the request.

  GET  /api/settings/model-ai   options per kind (LLM, STT, TTS) and the agent limits (display only), read live on every call
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.ai_preferences import ModelAiOut
from app.services import ai_preferences
from app.services.tenancy import Context, get_context, require_admin_page

router = APIRouter(prefix="/api/settings/model-ai", tags=["model-ai"], dependencies=[Depends(require_admin_page("settings.model_ai"))])


@router.get("", response_model=ModelAiOut)
def get_model_ai(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return ModelAiOut.model_validate(ai_preferences.get_preferences(db, ctx.tenant_id))

