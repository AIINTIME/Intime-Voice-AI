"""Post-call structured data extraction — pulls exactly the fields declared in an agent's
Post-Call Analysis tab (Agent.extraction_schema) out of the call's transcript, and nothing
else, even if the conversation touched on other {{}}-style variables from the prompt that
aren't declared here. Runs once, after the call ends (see conversation_turn.py::finalize_call).
"""

import json
import logging

from app.models.agent import Agent
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import get_llm_provider

logger = logging.getLogger("post_call_analysis")


def _transcript_to_text(transcript: list[dict]) -> str:
    lines = []
    for turn in transcript or []:
        role = "Agent" if turn.get("role") == "assistant" else "Caller"
        content = turn.get("content", "")
        if content:
            lines.append(f"{role}: {content}")
    return "\n".join(lines)


def _build_extraction_system_prompt(fields: list[dict]) -> str:
    field_lines = []
    for f in fields:
        name = f.get("name")
        if not name:
            continue
        ftype = f.get("type", "string")
        desc = (f.get("description") or "").strip()
        enum_values = f.get("enumValues") or []
        line = f'- "{name}" ({ftype}): {desc}'.rstrip(": ")
        if enum_values:
            line += f" Allowed values: {', '.join(str(v) for v in enum_values)}."
        field_lines.append(line)

    return (
        "You are a post-call data extraction assistant. You will be given a transcript of a "
        "phone conversation between an AI agent and a caller. Extract ONLY the following fields, "
        "based strictly on what was actually said in the conversation:\n\n"
        + "\n".join(field_lines)
        + "\n\nRules:\n"
        "- Return a single JSON object with exactly these keys, nothing else — no markdown, no code fences, no commentary.\n"
        "- If a field's value cannot be determined from the conversation, set it to null. Never guess or invent a value.\n"
        "- For boolean fields use true/false, for number fields use a plain number, for array fields use a JSON array.\n"
        "- Do not include any keys other than the ones listed above."
    )


def _parse_json_object(raw: str) -> dict | None:
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text[:4].lower() == "json":
            text = text[4:]
    text = text.strip()
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def extract_post_call_fields(agent: Agent, transcript: list[dict]) -> dict | None:
    """Returns {fieldName: value, ...} for every field declared in agent.extraction_schema, or
    None if there's no schema to extract, no real conversation to extract from, or every
    configured LLM provider failed. Missing/unresolvable fields are explicitly null, not
    omitted, so the shape is always predictable for CSV export."""
    fields = agent.extraction_schema or []
    if not fields:
        return None

    transcript_text = _transcript_to_text(transcript)
    if not transcript_text.strip():
        return None

    system_prompt = _build_extraction_system_prompt(fields)
    declared_names = [f["name"] for f in fields if f.get("name")]
    if not declared_names:
        return None

    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(provider_id)
            raw = provider.generate_reply(
                system_prompt=system_prompt,
                messages=[{"role": "user", "content": transcript_text}],
                temperature=0.0,
                max_tokens=1024,
            )
            parsed = _parse_json_object(raw)
            if parsed is not None:
                return {name: parsed.get(name) for name in declared_names}
            logger.warning("Post-call extraction: provider %s returned unparseable output, trying next", provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("Post-call extraction: provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("Post-call extraction: provider %s failed, trying next", provider_id)

    return None
