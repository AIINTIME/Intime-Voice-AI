"""Exact, tenant-scoped structured lookup independent of Pinecone similarity.

Field names are literal top-level keys. JSON Pointer (/parent/key, with ~0 and
~1 escapes) addresses nested keys. $and/$or combine conditions; a field value
may be a scalar ($eq) or {"$gte": 10, "$lt": 20}. Missing is distinct from
null: a field condition never matches an absent field.
"""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import bindparam, cast, func, select
from sqlalchemy.dialects.postgresql import JSONB, JSONPATH
from sqlalchemy.orm import Session

from app.models.knowledge import (
    KnowledgeBase,
    KnowledgeDocument,
    StructuredKnowledgeRecord,
)
from app.services import vector_store

OPERATORS = frozenset({"$eq", "$ne", "$gt", "$gte", "$lt", "$lte", "$in"})
_MISSING = object()
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}(?:T.*)?$")
_NUMERIC_TEXT = re.compile(r"^-?(?:0|[1-9]\d*)(?:\.\d+)?$")


class InvalidFilter(ValueError):
    pass


class CombinedUnavailable(RuntimeError):
    pass


def _path(value: dict, name: str):
    if name.startswith("/"):
        parts = name[1:].split("/")
        if any("~" in re.sub(r"~[01]", "", p) for p in parts):
            raise InvalidFilter("Invalid JSON Pointer field path.")
        parts = [p.replace("~1", "/").replace("~0", "~") for p in parts]
    else:
        parts = [name]
    current: Any = value
    for part in parts:
        if not isinstance(current, dict) or part not in current:
            return _MISSING
        current = current[part]
    return current


def _compare(actual: Any, wanted: Any, operator: str) -> bool:
    if operator == "$eq":
        return type(actual) is type(wanted) and actual == wanted or (
            isinstance(actual, (int, float)) and not isinstance(actual, bool)
            and isinstance(wanted, (int, float)) and not isinstance(wanted, bool)
            and Decimal(str(actual)) == Decimal(str(wanted))
        )
    if operator == "$ne":
        return not _compare(actual, wanted, "$eq")
    if operator == "$in":
        return any(_compare(actual, item, "$eq") for item in wanted) if not isinstance(actual, list) else any(
            _compare(item, option, "$eq") for item in actual for option in wanted
        )
    try:
        if isinstance(actual, bool) or isinstance(wanted, bool):
            return False
        if isinstance(actual, str) and isinstance(wanted, (int, float)) and _NUMERIC_TEXT.fullmatch(actual):
            left, right = Decimal(actual), Decimal(str(wanted))
        elif isinstance(actual, (int, float)) and isinstance(wanted, (int, float)):
            left, right = Decimal(str(actual)), Decimal(str(wanted))
        elif isinstance(actual, str) and isinstance(wanted, str) and _ISO_DATE.fullmatch(actual) and _ISO_DATE.fullmatch(wanted):
            left, right = datetime.fromisoformat(actual.replace("Z", "+00:00")), datetime.fromisoformat(wanted.replace("Z", "+00:00"))
        else:
            return False
        return {"$gt": left > right, "$gte": left >= right, "$lt": left < right, "$lte": left <= right}[operator]
    except (InvalidOperation, ValueError, TypeError):
        return False


def validate(filters: Any, _depth: int = 0) -> None:
    if _depth == 0:
        try:
            serialized = json.dumps(filters, ensure_ascii=False, allow_nan=False)
        except (TypeError, ValueError) as exc:
            raise InvalidFilter("Filters must contain JSON values only.") from exc
        if len(serialized) > 65536:
            raise InvalidFilter("Filters are too large.")
    if _depth > 16:
        raise InvalidFilter("Filters are nested too deeply.")
    if not isinstance(filters, dict) or not filters:
        raise InvalidFilter("Provide a non-empty filters object.")
    for name, condition in filters.items():
        if not isinstance(name, str) or not name or len(name) > 500:
            raise InvalidFilter("A filter field name is invalid.")
        if name in ("$and", "$or"):
            if not isinstance(condition, list) or not condition or len(condition) > 32:
                raise InvalidFilter(f"{name} must contain 1 to 32 filter objects.")
            for child in condition:
                validate(child, _depth + 1)
            continue
        if name.startswith("$"):
            raise InvalidFilter("Use a JSON Pointer (starting with /) for a field whose name starts with $.")
        if name.startswith("/"):
            _path({}, name)  # validates pointer syntax
        operators = condition if isinstance(condition, dict) and any(str(k).startswith("$") for k in condition) else {"$eq": condition}
        if not operators or any(op not in OPERATORS for op in operators):
            raise InvalidFilter("Unsupported filter operator.")
        for op, value in operators.items():
            if op == "$in" and (not isinstance(value, list) or not value or len(value) > 1000):
                raise InvalidFilter("$in requires 1 to 1000 values.")
            if op in ("$gt", "$gte", "$lt", "$lte") and not (
                isinstance(value, (int, float)) and not isinstance(value, bool)
                or isinstance(value, str) and _ISO_DATE.fullmatch(value)
            ):
                raise InvalidFilter("Range filters require a number or ISO date value.")
            if op in ("$gt", "$gte", "$lt", "$lte") and isinstance(value, str):
                try:
                    datetime.fromisoformat(value.replace("Z", "+00:00"))
                except ValueError as exc:
                    raise InvalidFilter("Range filters require a valid ISO date value.") from exc


def matches(values: dict, filters: dict) -> bool:
    for name, condition in filters.items():
        if name == "$and":
            if not all(matches(values, c) for c in condition):
                return False
        elif name == "$or":
            if not any(matches(values, c) for c in condition):
                return False
        else:
            actual = _path(values, name)
            if actual is _MISSING:
                return False
            operators = condition if isinstance(condition, dict) and any(str(k).startswith("$") for k in condition) else {"$eq": condition}
            if not all(_compare(actual, wanted, op) for op, wanted in operators.items()):
                return False
    return True


def _equality_prefilter(filters: dict) -> dict:
    """Safe indexed candidates from ANDed top-level equalities only."""
    result = {}
    for key, value in filters.items():
        if key == "$and":
            for child in value:
                result.update(_equality_prefilter(child))
        elif key.startswith(("$", "/")):
            continue
        elif isinstance(value, dict) and any(str(k).startswith("$") for k in value):
            if set(value) == {"$eq"} and (isinstance(value["$eq"], (str, bool)) or value["$eq"] is None):
                result[key] = value["$eq"]
        elif isinstance(value, (str, bool)) or value is None:
            result[key] = value
    return result


def _scoped_records(collection_ids: list[uuid.UUID], tenant_id: uuid.UUID):
    return (
        select(StructuredKnowledgeRecord)
        .join(KnowledgeDocument, KnowledgeDocument.id == StructuredKnowledgeRecord.document_id)
        .join(KnowledgeBase, KnowledgeBase.id == StructuredKnowledgeRecord.collection_id)
        .where(
            StructuredKnowledgeRecord.tenant_id == tenant_id,
            StructuredKnowledgeRecord.collection_id.in_(collection_ids),
            KnowledgeDocument.tenant_id == tenant_id,
            KnowledgeDocument.status == "indexed",
            KnowledgeBase.tenant_id == tenant_id,
            KnowledgeBase.deleted_at.is_(None),
            KnowledgeBase.purged_at.is_(None),
        )
        .order_by(StructuredKnowledgeRecord.id)
    )


def _query(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID, filters: dict | None = None):
    stmt = _scoped_records(collection_ids, tenant_id)
    if filters and db.get_bind().dialect.name == "postgresql":
        equality = _equality_prefilter(filters)
        if equality:
            # The GIN index narrows common exact searches. Full Python validation
            # below still checks every operator, type, and nested path exactly.
            stmt = stmt.where(StructuredKnowledgeRecord.values.op("@>")(bindparam("equality", equality, type_=JSONB)))
    return db.scalars(stmt).yield_per(500)


def unique_identifier_record(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID,
                             identifier: str) -> StructuredKnowledgeRecord | None:
    """Find a unique top-level string value without guessing a dataset field name."""
    stmt = _scoped_records(collection_ids, tenant_id)
    if db.get_bind().dialect.name == "postgresql":
        stmt = stmt.where(func.jsonb_path_exists(
            StructuredKnowledgeRecord.values,
            cast("strict $.* ? (@ == $identifier)", JSONPATH),
            bindparam("identifier_vars", {"identifier": identifier}, type_=JSONB),
        )).limit(2)
    rows = db.scalars(stmt).yield_per(500)
    match = None
    for row in rows:
        if identifier not in row.values.values():
            continue
        if match is not None:
            return None
        match = row
    return match


def _field_names(values: dict, prefix: str = "") -> set[str]:
    names = set()
    for name, value in values.items():
        pointer = prefix + "/" + name.replace("~", "~0").replace("/", "~1")
        if not prefix and not name.startswith("$"):
            names.add(name)
        names.add(pointer)
        if isinstance(value, dict):
            names.update(_field_names(value, pointer))
    return names


def schema(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID) -> list[str]:
    names: set[str] = set()
    for row in _query(db, collection_ids, tenant_id):
        names.update(_field_names(row.values))
    return sorted(names)


def exact(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID, filters: dict,
          top_k: int = 5) -> list[dict]:
    validate(filters)
    if not 1 <= top_k <= 1001:
        raise InvalidFilter("topK must be between 1 and 1001.")
    available: set[str] = set()
    hits: list[dict] = []
    for row in _query(db, collection_ids, tenant_id, filters):
        available.update(_field_names(row.values))
        if matches(row.values, filters) and len(hits) < top_k:
            hits.append({"id": row.id, "text": row.text, "source": row.source, "score": 1.0, "score_type": "exact",
                         "fields": row.values, "path": row.path, "sheet": row.sheet, "row_number": row.row_number,
                         "parent": row.parent_values})
    def used(expr: dict) -> set[str]:
        names = set()
        for key, value in expr.items():
            if key in ("$and", "$or"):
                for part in value:
                    names.update(used(part))
            else:
                names.add(key)
        return names
    unknown = used(filters) - available
    if unknown:
        all_fields = set(schema(db, collection_ids, tenant_id))
        if not all_fields:
            return hits  # no live structured records in this scope
        unknown -= all_fields
    if unknown:
        raise InvalidFilter("Unknown structured field: " + ", ".join(sorted(unknown)[:3]))
    return hits


def combined(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID, filters: dict,
             query: str, top_k: int = 5) -> list[dict]:
    """Rank the exact result set with Pinecone, never substitute an unfiltered hit.

    A single exact match is already the only eligible result. With multiple
    matches, both Pinecone backends accept our existing text-search operation,
    but their arbitrary metadata-filter support differs. We therefore widen a
    normal search until every exact candidate has a similarity score. If the
    index cannot return the complete candidate set, fail explicitly instead of
    reporting a potentially wrong top result. This is bounded at 1000 hits.
    """
    if not query.strip():
        raise InvalidFilter("Combined retrieval requires a query.")
    if not 1 <= top_k <= 100:
        raise InvalidFilter("topK must be between 1 and 100.")
    candidates = exact(db, collection_ids, tenant_id, filters, top_k=1001)
    if len(candidates) <= 1:
        return candidates
    if len(candidates) > 1000:
        raise CombinedUnavailable("Combined retrieval has more than 1000 exact matches. Narrow the filters.")
    wanted = {item["id"] for item in candidates}
    size = min(1000, max(20, top_k * 5, len(wanted)))
    found: dict[str, float] = {}
    while True:
        for collection_id in collection_ids:
            for hit in vector_store.search(query, top_k=size, namespace=str(collection_id), tenant_id=tenant_id):
                if hit["id"] in wanted:
                    found[hit["id"]] = hit.get("score", 0.0)
        if len(found) == len(wanted):
            break
        if size >= 1000:
            raise CombinedUnavailable("Pinecone could not rank every exact match within its 1000-result search window. Narrow the filters.")
        size = min(1000, size * 2)
    for item in candidates:
        item["score"] = found[item["id"]]
        item["score_type"] = "semantic"
    candidates.sort(key=lambda item: item["score"], reverse=True)
    return candidates[:top_k]
