from fastapi import Depends, APIRouter, HTTPException

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.schemas.provider import LLMGenerateRequest, LLMGenerateResponse
from app.services.llm_text import get_llm_provider
from app.services.tenancy import Context, get_context, require_page

# Agent Studio page: these call paid providers on the platform's keys, so they need a login and the page.
router = APIRouter(prefix="/api/llm", tags=["llm"], dependencies=[Depends(require_page("agent_studio.agents"))])


@router.post("/generate", response_model=LLMGenerateResponse)
def generate(payload: LLMGenerateRequest, ctx: Context = Depends(get_context)):
    """Real replacement for the Prompt tab's old 'Sample-Utterance Preview', which used to
    return the same canned string regardless of provider or input."""
    try:
        provider = get_llm_provider(ctx.tenant_id, payload.provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    reply = provider.generate_reply(
        system_prompt=payload.system_prompt,
        messages=[{"role": m.role, "content": m.content} for m in payload.messages],
        temperature=payload.temperature,
        max_tokens=payload.max_tokens,
    )
    return LLMGenerateResponse(reply=reply)
