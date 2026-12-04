"""Settings > Model & AI Preferences: what the organization may use (set by the Super Admin) and the Admin's chosen defaults.

Admin only, every route. The tenant is always the signed-in user's own, never read from the request.

  GET  /api/settings/model-ai   options per kind (LLM, STT, TTS), the saved choice, and the agent limits (display only)
  PUT  /api/settings/model-ai   save the default for one kind; refused (422) if it is not among the allocated options
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.ai_preferences import ModelAiOut, ModelAiSaveIn
from app.services import ai_preferences
from app.services.tenancy import Context, get_context, require_admin_page

router = APIRouter(prefix="/api/settings/model-ai", tags=["model-ai"], dependencies=[Depends(require_admin_page("settings.model_ai"))])


@router.get("", response_model=ModelAiOut)
def get_model_ai(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return ModelAiOut.model_validate(ai_preferences.get_preferences(db, ctx.tenant_id))


@router.put("", response_model=ModelAiOut)
def save_model_ai(payload: ModelAiSaveIn, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    ai_preferences.save_choice(db, ctx.tenant_id, ctx.user.id, payload.kind, payload.primary, payload.fallback)
    return ModelAiOut.model_validate(ai_preferences.get_preferences(db, ctx.tenant_id))
