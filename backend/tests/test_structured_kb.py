"""Synthetic structured datasets. No external Pinecone, database or customer data."""

import io
import json
import uuid
from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from app.config import settings
from app.database import Base
from app.models.knowledge import (
    KnowledgeBase,
    KnowledgeDocument,
    StructuredKnowledgeRecord,
)
from app.models.tenant import Tenant
from app.routers import knowledge as kb
from app.schemas.knowledge import RetrievalRequest
from app.services import kb_retrieval
from app.services import structured_ingestion as ingestion
from app.services import structured_retrieval as retrieval
from app.services.text_extraction import UnreadableFile
from fastapi import UploadFile
from sqlalchemy import create_engine
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _flag(monkeypatch):
    monkeypatch.setattr(settings, "kb_structured_enabled", True)


def test_csv_keeps_each_row_typed_as_text_and_missing_distinct_from_zero():
    rows = ingestion.parse_structured("records.csv", b"code,amount,flag\n00123,0,yes\n00123,,no\n")
    assert len(rows) == 2
    assert rows[0].values == {"code": "00123", "amount": "0", "flag": "yes"}
    assert rows[1].values["amount"] == ""
    assert rows[0].row_number == 2 and rows[1].row_number == 3
    assert all("00123" in r.text for r in rows)
    assert retrieval.matches(rows[0].values, {"code": "00123"})
    assert not retrieval.matches(rows[0].values, {"code": 123})
    assert retrieval.matches(rows[0].values, {"amount": {"$gte": 0, "$lt": 1}})
    assert not retrieval.matches(rows[0].values, {"code": {"$gt": 100}})


def test_csv_rejects_duplicate_headers_and_header_only():
    with pytest.raises(UnreadableFile, match="duplicate"):
        ingestion.parse_structured("a.csv", b"name,name\na,b\n")
    with pytest.raises(UnreadableFile, match="no data records"):
        ingestion.parse_structured("a.csv", b"name,amount\n")


def test_excel_multiple_sheets_and_zero_padded_format():
    from openpyxl import Workbook
    book = Workbook()
    first = book.active
    first.title = "One"
    first.append(["account", "balance"])
    first.append([123, 0])
    first["A2"].number_format = "000000"
    second = book.create_sheet("Two")
    second.append(["account", "balance"])
    second.append(["000124", 42.5])
    out = io.BytesIO()
    book.save(out)
    rows = ingestion.parse_structured("a.xlsx", out.getvalue())
    assert [(r.sheet, r.row_number) for r in rows] == [("One", 2), ("Two", 2)]
    assert rows[0].values == {"account": "000123", "balance": 0}
    assert rows[1].values == {"account": "000124", "balance": 42.5}


def test_xls_reads_rows_and_formatted_identifier_without_extra_dependency():
    import xlrd

    def cell(kind, value, xf_index=0):
        return SimpleNamespace(ctype=kind, value=value, xf_index=xf_index)
    data = [
        [cell(xlrd.XL_CELL_TEXT, "account"), cell(xlrd.XL_CELL_TEXT, "amount")],
        [cell(xlrd.XL_CELL_NUMBER, 123, 1), cell(xlrd.XL_CELL_NUMBER, 0, 0)],
    ]
    sheet = SimpleNamespace(name="Legacy", nrows=2, row=lambda index: data[index])
    book = SimpleNamespace(sheets=lambda: [sheet], xf_list=[SimpleNamespace(format_key=0), SimpleNamespace(format_key=1)],
                           format_map={0: SimpleNamespace(format_str="General"), 1: SimpleNamespace(format_str="000000")},
                           release_resources=lambda: None, datemode=0)
    with patch("xlrd.open_workbook", return_value=book):
        rows = ingestion.parse_structured("data.xls", b"synthetic")
    assert len(rows) == 1 and rows[0].values == {"account": "000123", "amount": 0}
    assert rows[0].sheet == "Legacy" and rows[0].row_number == 2


def test_nested_json_keeps_parent_child_boundaries_and_native_values():
    value = {"region": "north", "customer": {"code": "0001", "orders": [
        {"item": "A", "qty": 0, "paid": False}, {"item": "B", "qty": None, "paid": True},
    ]}}
    rows = ingestion.parse_structured("data.json", json.dumps(value).encode())
    assert len(rows) == 3
    assert rows[0].values == {"region": "north", "customer": {"code": "0001"}}
    assert rows[1].values == {"item": "A", "qty": 0, "paid": False}
    assert rows[2].values["qty"] is None
    assert rows[1].parent["fields"]["customer"]["code"] == "0001"
    assert rows[1].path == "/customer/orders/0"
    assert retrieval.matches(rows[0].values, {"/customer/code": "0001"})


def test_heterogeneous_json_and_oversized_record():
    rows = ingestion.parse_structured("data.json", b'[{"a":1},{"b":null},{"a":1}]')
    assert len(rows) == 3 and rows[0].values == rows[2].values
    with pytest.raises(UnreadableFile, match="exceeds"):
        ingestion.parse_structured("a.json", json.dumps({"text": "x" * 9000}).encode())
    with pytest.raises(UnreadableFile, match="not valid JSON"):
        ingestion.parse_structured("a.json", b"{oops")
    with pytest.raises(UnreadableFile, match="duplicate object keys"):
        ingestion.parse_structured("a.json", b'{"a":1,"a":2}')


def test_exact_filter_operators_and_invalid_expressions():
    row = {"id": "0001", "amount": 5, "active": False, "tags": ["a", "b"], "nullable": None}
    assert retrieval.matches(row, {"$and": [{"amount": {"$gte": 5, "$lt": 6}}, {"id": "0001"}]})
    assert retrieval.matches(row, {"$or": [{"id": "other"}, {"active": False}]})
    assert retrieval.matches(row, {"tags": {"$in": ["b"]}})
    assert retrieval.matches(row, {"nullable": None})
    assert not retrieval.matches(row, {"missing": None})
    assert not retrieval.matches(row, {"amount": {"$ne": 5}})
    for bad in ({}, {"amount": {"$contains": 5}}, {"$or": []}, {"amount": {"$gte": "not a date"}}):
        with pytest.raises(retrieval.InvalidFilter):
            retrieval.validate(bad)


def test_postgres_equality_uses_indexable_jsonb_containment_without_field_interpolation():
    db = MagicMock()
    db.get_bind.return_value.dialect.name = "postgresql"
    retrieval._query(db, [uuid.uuid4()], uuid.uuid4(), {"arbitrary field": "001"})
    statement = db.scalars.call_args.args[0]
    compiled = statement.compile(dialect=postgresql.dialect())
    assert "@>" in str(compiled) and "kb_structured_records.tenant_id" in str(compiled)
    assert "arbitrary field" not in str(compiled)  # value is bound, never SQL syntax
    assert compiled.params["equality"] == {"arbitrary field": "001"}

    retrieval.unique_identifier_record(db, [uuid.uuid4()], uuid.uuid4(), "000001")
    compiled = db.scalars.call_args.args[0].compile(dialect=postgresql.dialect())
    assert "jsonb_path_exists" in str(compiled)
    assert compiled.params["identifier_vars"] == {"identifier": "000001"}


def _database():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    tables = [Tenant.__table__, KnowledgeBase.__table__, KnowledgeDocument.__table__, StructuredKnowledgeRecord.__table__]
    defaults = [(column, column.server_default) for table in tables for column in table.columns
                if column.server_default is not None and "gen_random_uuid" in str(column.server_default.arg)]
    try:
        for column, _ in defaults:
            column.server_default = None  # SQLite cannot parse PostgreSQL's UUID default
        Base.metadata.create_all(engine, tables=tables)
    finally:
        for column, default in defaults:
            column.server_default = default
    return engine


def test_exact_query_is_tenant_and_collection_scoped_and_ignores_failed_or_deleted_documents(monkeypatch):
    from app.services import prompt_context

    engine = _database()
    tenant_a, tenant_b = uuid.uuid4(), uuid.uuid4()
    collection_a, collection_b = uuid.uuid4(), uuid.uuid4()
    with Session(engine) as db:
        db.add_all([Tenant(id=tenant_a, name="A", slug="a"), Tenant(id=tenant_b, name="B", slug="b")])
        db.add_all([KnowledgeBase(id=collection_a, tenant_id=tenant_a, name="A", client=""),
                    KnowledgeBase(id=collection_b, tenant_id=tenant_b, name="B", client="")])
        documents = [(uuid.uuid4(), tenant_a, collection_a, "indexed"),
                     (uuid.uuid4(), tenant_a, collection_a, "failed"),
                     (uuid.uuid4(), tenant_b, collection_b, "indexed")]
        for doc_id, tenant_id, collection_id, status in documents:
            db.add(KnowledgeDocument(id=doc_id, tenant_id=tenant_id, collection_id=collection_id,
                                     filename="a.json", size_bytes=12, storage_url="x", status=status))
            db.add(StructuredKnowledgeRecord(id=f"{doc_id}#0", tenant_id=tenant_id, document_id=doc_id,
                collection_id=collection_id, values={"code": "000001", "amount": 3}, text='{"code":"000001","amount":3}',
                source="a.json", path="/0"))
        db.commit()
        hits = retrieval.exact(db, [collection_a, collection_b], tenant_a, {"code": "000001"}, top_k=5)
        assert len(hits) == 1 and hits[0]["id"].startswith(str(documents[0][0]))
        assert retrieval.exact(db, [collection_a], tenant_a, {"code": "999"}) == []
        with pytest.raises(retrieval.InvalidFilter, match="Unknown structured field"):
            retrieval.exact(db, [collection_a], tenant_a, {"unknown": "x"})
        assert retrieval.schema(db, [collection_a], tenant_a) == ["/amount", "/code", "amount", "code"]
        monkeypatch.setattr(kb_retrieval, "SessionLocal", lambda: nullcontext(db))
        semantic = MagicMock(return_value=[{"text": "semantic result", "score": 0.5}])
        monkeypatch.setattr(prompt_context.vector_store, "search", semantic)
        question = "What is the amount for code: 000001?"
        context, count = prompt_context.retrieve_kb_context(question, [collection_a], tenant_id=tenant_a)
        assert count == 1 and '"code":"000001","amount":3' in context
        semantic.assert_not_called()
        duplicate = StructuredKnowledgeRecord(id=f"{documents[0][0]}#1", tenant_id=tenant_a,
            document_id=documents[0][0], collection_id=collection_a, values={"other": "000001"},
            text='{"other":"000001"}', source="a.json", path="/1")
        db.add(duplicate)
        db.flush()
        context, _ = prompt_context.retrieve_kb_context(question, [collection_a], tenant_id=tenant_a)
        assert "semantic result" in context
        semantic.assert_called_once()
        db.get(KnowledgeBase, collection_a).deleted_at = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
        db.commit()
        assert retrieval.exact(db, [collection_a], tenant_a, {"code": "000001"}) == []
    engine.dispose()


def test_combined_never_returns_a_semantically_similar_nonmatch(monkeypatch):
    candidates = [
        {"id": "doc#0", "text": "first exact row", "source": "a.csv", "score": 1.0, "score_type": "exact"},
        {"id": "doc#1", "text": "second exact row", "source": "a.csv", "score": 1.0, "score_type": "exact"},
    ]
    monkeypatch.setattr(retrieval, "exact", lambda *a, **k: [dict(row) for row in candidates])
    monkeypatch.setattr(retrieval.vector_store, "search", lambda *a, **k: [
        {"id": "other#0", "score": 0.99}, {"id": "doc#1", "score": 0.3}, {"id": "doc#0", "score": 0.2}])
    out = retrieval.combined(MagicMock(), [uuid.uuid4()], uuid.uuid4(), {"id": "1"}, "question")
    assert [row["id"] for row in out] == ["doc#1", "doc#0"]
    assert [row["score"] for row in out] == [0.3, 0.2]
    assert all(row["score_type"] == "semantic" for row in out)
    monkeypatch.setattr(retrieval.vector_store, "search", lambda *a, **k: [{"id": "other#0", "score": 0.99}])
    with pytest.raises(retrieval.CombinedUnavailable):
        retrieval.combined(MagicMock(), [uuid.uuid4()], uuid.uuid4(), {"id": "1"}, "question")


def test_serialized_request_and_ordinary_text_stay_separate(monkeypatch):
    assert kb_retrieval.parse_structured_request("a normal question") is None
    assert kb_retrieval.parse_structured_request('{"mode":"structured","filters":{"id":"001"}}')["filters"] == {"id": "001"}
    with pytest.raises(retrieval.InvalidFilter):
        kb_retrieval.parse_structured_request('{"mode":"structured","filters":')
    monkeypatch.setattr(kb_retrieval, "search_collection", lambda *a, **k: [{"id": "a#0", "text": "ok", "source": "a.txt", "score": 0.8}])
    assert kb_retrieval.search_request(MagicMock(), [uuid.uuid4()], uuid.uuid4(), "question")[0]["text"] == "ok"


@pytest.mark.usefixtures("legacy_tenancy")
def test_retrieval_api_adds_optional_fields_without_changing_semantic_shape(monkeypatch):
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)
    hit = {"id": "doc#0", "text": '{"fields":{"code":"001"}}', "source": "a.csv", "score": 1.0,
           "score_type": "exact", "fields": {"code": "001"}, "path": "/rows/2"}
    monkeypatch.setattr(kb.structured_retrieval, "exact", lambda *a, **k: [hit])
    result = kb.retrieve(uuid.uuid4(), RetrievalRequest(mode="structured", filters={"code": "001"}), db=db)
    assert result.results[0].model_dump(by_alias=True, exclude_none=True)["fields"] == {"code": "001"}
    semantic_search = MagicMock(side_effect=AssertionError("a single exact row needs no Pinecone search"))
    monkeypatch.setattr(retrieval.vector_store, "search", semantic_search)
    combined = kb.retrieve(uuid.uuid4(), RetrievalRequest(mode="combined", filters={"code": "001"}, query="find code 001"), db=db)
    assert combined.results[0].model_dump(by_alias=True, exclude_none=True)["scoreType"] == "exact"
    assert combined.results[0].fields == {"code": "001"}
    semantic_search.assert_not_called()
    monkeypatch.setattr(kb, "search_collection", lambda *a, **k: [{"id": "old#0", "text": "plain", "source": "a.txt", "score": 0.8}])
    legacy = kb.retrieve(uuid.uuid4(), RetrievalRequest(query="question"), db=db)
    assert legacy.results[0].model_dump(by_alias=True, exclude_none=True) == {
        "id": "old#0", "text": "plain", "source": "a.txt", "score": 0.8,
    }


def test_voice_tool_is_only_offered_with_feature_and_attached_collection(monkeypatch):
    from app.livekit.agent_session import build_kb_query_tools
    tenant, collection = uuid.uuid4(), uuid.uuid4()
    assert len(build_kb_query_tools([collection], tenant)) == 2
    renamed = build_kb_query_tools([collection], tenant, {"query_knowledge_base", "get_knowledge_schema"})
    assert {tool.info.name for tool in renamed} == {"query_knowledge_base_2", "get_knowledge_schema_2"}
    assert build_kb_query_tools([], tenant) == []
    monkeypatch.setattr(settings, "kb_structured_enabled", False)
    assert build_kb_query_tools([collection], tenant) == []


async def test_voice_plain_question_uses_exact_identifier_before_semantic_search(monkeypatch):
    from app.livekit.agent_session import OmniBoundAgent

    tenant, collection = uuid.uuid4(), uuid.uuid4()
    lookup = MagicMock(return_value='Exact identifier match: {"code":"000001","amount":3}')
    monkeypatch.setattr(kb_retrieval, "exact_identifier_context", lookup)
    monkeypatch.setattr(settings, "kb_mid_call_revalidation_enabled", False)
    agent = SimpleNamespace(_kb_collection_ids=(collection,))
    result = await OmniBoundAgent._run_kb_search(agent, "What is the amount for code 000001?", tenant)
    lookup.assert_called_once_with("000001", (collection,), tenant)
    assert result == (lookup.return_value,)


async def test_voice_lookup_reuses_all_exact_record_fields_on_follow_up(monkeypatch, caplog):
    from app.guard.evidence import Evidence
    from app.guard.output_guard import check_reply
    from app.livekit import agent_session

    tenant, collection = uuid.uuid4(), uuid.uuid4()
    db = MagicMock()
    db.scalars.return_value.all.return_value = [collection]
    monkeypatch.setattr(agent_session, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(agent_session.agents.llm, "function_tool", lambda fn, **kwargs: fn)
    record = {"outstanding": 90000, "previous": 21250, "details": {"credit": 1200}, "state": "open"}
    other_record = {"outstanding": 15000}
    lookup = MagicMock(side_effect=[
        [{"text": json.dumps(record), "fields": record}],
        [{"text": json.dumps(other_record), "fields": other_record}],
        [],
    ])
    monkeypatch.setattr(retrieval, "exact", lookup)
    evidence = Evidence()
    query, _ = agent_session.build_kb_query_tools([collection], tenant, guard=SimpleNamespace(evidence=evidence))
    assert not check_reply("Your outstanding amount is 90000 rupees.", evidence).allowed

    with caplog.at_level("INFO"):
        response = await query({"request": '{"mode":"structured","filters":{"code":"000001"}}'})
    assert json.loads(response)["results"][0]["fields"] == record
    assert "LIVEKIT_KB_TOOL_CALLED tool=query_knowledge_base" in caplog.messages
    assert "KB_REQUEST_RESULT mode=structured backend=postgresql matches=1" in caplog.messages
    assert "LIVEKIT_KB_TOOL_RESULT matches=1" in caplog.messages
    assert "000001" not in caplog.text and "90000" not in caplog.text
    assert check_reply("Your outstanding amount is 90000 rupees.", evidence).allowed
    assert not check_reply("Your outstanding amount is 95000 rupees.", evidence).allowed
    evidence.begin_turn()
    assert check_reply("Your previous balance was 21250 rupees and your credit was 1200 rupees.", evidence).allowed
    assert lookup.call_count == 1

    await query({"request": '{"mode":"structured","filters":{"code":"000002"}}'})
    assert check_reply("The outstanding amount is 15000 rupees.", evidence).allowed
    assert not check_reply("Your outstanding amount is 90000 rupees.", evidence).allowed
    assert not check_reply("Your previous balance was 21250 rupees.", evidence).allowed

    await query({"request": '{"mode":"structured","filters":{"code":"000003"}}'})
    assert not check_reply("The outstanding amount is 15000 rupees.", evidence).allowed


@pytest.mark.usefixtures("legacy_tenancy")
async def test_structured_upload_uses_one_record_per_row_and_keeps_document_prefix(monkeypatch):
    monkeypatch.setattr(kb.storage_choice, "get_choice", lambda *a: kb.storage_choice.Choice("managed"))
    monkeypatch.setattr(kb.tenant_folder, "assert_unique", lambda *a: None)
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)
    def refresh(row):
        row.id = row.id or uuid.uuid4()
        row.updated_at = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
    db.refresh.side_effect = refresh
    file = UploadFile(file=io.BytesIO(b"id,amount\n001,0\n002,4\n"), filename="data.csv")
    with patch.object(kb.storage, "save_kb_document", return_value="s3-key"), patch.object(kb.vector_store, "upsert") as upsert:
        await kb.upload_document(uuid.uuid4(), file=file, db=db)
    records = upsert.call_args.args[0]
    assert len(records) == 2
    assert records[0]["_id"].split("#")[0] == records[1]["_id"].split("#")[0]
    assert records[0]["text"] != records[1]["text"]
    assert records[0]["source"] == "data.csv"
    assert len(db.add_all.call_args.args[0]) == 2


@pytest.mark.usefixtures("legacy_tenancy")
async def test_partial_structured_index_failure_marks_failed_and_removes_document_prefix(monkeypatch):
    monkeypatch.setattr(kb.storage_choice, "get_choice", lambda *a: kb.storage_choice.Choice("managed"))
    monkeypatch.setattr(kb.tenant_folder, "assert_unique", lambda *a: None)
    db = MagicMock()
    collection = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)
    added = []
    db.add.side_effect = lambda row: added.append(row)
    db.get.side_effect = lambda model, _: added[0] if model is KnowledgeDocument and added else collection
    def refresh(row):
        row.id = row.id or uuid.uuid4()
        row.updated_at = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
    db.refresh.side_effect = refresh
    file = UploadFile(file=io.BytesIO(b"id\n001\n"), filename="data.csv")
    with (
        patch.object(kb.storage, "save_kb_document", return_value="s3-key"),
        patch.object(kb.vector_store, "upsert", side_effect=RuntimeError("synthetic failure")),
        patch.object(kb.vector_store, "delete_by_prefix") as cleanup,
        pytest.raises(kb.HTTPException) as error,
    ):
        await kb.upload_document(collection.id, file=file, db=db)
    assert error.value.status_code == 502
    assert added[0].status == "failed"
    assert added[0].storage_url == "s3-key"
    cleanup.assert_called_once()
    assert cleanup.call_args.args[0] == f"{added[0].id}#"
