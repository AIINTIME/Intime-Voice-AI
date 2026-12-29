# Structured Knowledge Base

## Files

Created: `app/services/structured_ingestion.py`, `app/services/structured_retrieval.py`, `alembic/versions/u9c3e7a1b462_kb_structured_records.py`, `tests/test_structured_kb.py`, and this document.

Modified: `app/config.py`, `app/models/__init__.py`, `app/models/knowledge.py`, `app/routers/knowledge.py`, `app/schemas/knowledge.py`, `app/services/kb_retrieval.py`, `app/livekit/agent_session.py`, `.env.example`, `frontend/src/features/agent-studio/api/knowledge.ts`, and `frontend/src/features/agent-studio/components/test-retrieval-modal.tsx`.

## Architecture and integration points

The existing document path remains `knowledge.py` → `text_extraction.py` → `chunking.py` (800 characters, 100 overlap) → `vector_store.py` → Pinecone integrated embedding. The original file is saved through `storage.py`; document metadata is in PostgreSQL. Live calls search attached collection namespaces through `kb_retrieval.py` and may use the existing semantic cache and speculative search.

When `KB_STRUCTURED_ENABLED=true`, new JSON, CSV, XLSX and XLS uploads use `structured_ingestion.py` instead of the sentence chunker. Each logical row or JSON object becomes one text record (`document-uuid#ordinal`) in the same collection's Pinecone namespace. The text contains a JSON representation of the field/value pairs. The original typed values, source, location and parent context are also saved in `kb_structured_records` for exact lookup. User field names are inside the `values` object; no user field becomes a Pinecone metadata key, so `source`, `text` and other reserved names cannot collide. Pinecone still performs embedding server side. Both the legacy records API and Documents API use the existing `vector_store.upsert` adapter.

`structured_retrieval.py` reads only indexed documents in live, tenant scoped collections. Equality predicates on top level text, boolean and null fields use PostgreSQL JSONB GIN containment as a candidate filter; all operators are then evaluated exactly against typed records. Other predicates stream tenant/collection rows in batches. Exact lookup does not call Pinecone. The same tenant and collection restrictions apply to the schema endpoint, Query API and voice tool. Existing plain query strings still use the semantic path and its unchanged cache keys. Structured JSON in a live turn bypasses that cache and speculative reuse, since punctuation normalization would make operator expressions unsafe to cache. The optional voice tool performs on-demand schema discovery and exact search; it exposes at most 30 field names per schema call and accepts an optional prefix.

Combined mode finds exact candidates first and scores them with Pinecone's existing text search. Neither Pinecone adapter is assumed to support arbitrary field filters. The search window widens until every exact candidate has a score, up to 1000 Pinecone hits. If it cannot score every candidate, it returns a clear error; it never substitutes an unfiltered semantic hit. This mode may be slower than semantic or exact mode on large collections.

## Formats and boundaries

CSV cells remain strings, preserving leading zeros and the source text. Blank CSV cells are empty strings, distinct from the string `"0"`. Numeric range operators accept unambiguous numeric strings; zero padded strings remain identifiers and are never coerced for ranges. Excel keeps native numeric, boolean and date values (dates as ISO text), and supports simple zero padded integer formats such as `000000`. JSON keeps native strings, numbers, booleans, nulls, arrays and nested objects. Arrays of objects become separate child records with a JSON Pointer path and parent context. Duplicate CSV/Excel headers and duplicate JSON keys are rejected. Header only or empty datasets are rejected. A record above 8000 characters is rejected rather than truncated or split across unrelated records. Each tabular file can contain at most 20,000 data rows.

JSON Pointer (`/parent/field`, with `~1` for `/` and `~0` for `~`) addresses nested fields. A plain key addresses an exact top level name. For a top level field beginning with `$`, use its pointer (`/$field`). Missing fields do not match even a null condition.

## API

The existing `POST /api/kb/collections/{collection_id}/retrieve` with `{"query":"question","topK":5}` stays semantic and keeps the same response shape. New optional `fields`, `path`, `sheet`, `rowNumber` and `parent` properties appear only on structured results.

```json
{"mode":"structured","filters":{"account_code":"000123"},"topK":5}
```

```json
{"mode":"structured","filters":{"$and":[{"amount":{"$gte":100}},{"/details/status":{"$in":["open","pending"]}}]},"topK":10}
```

```json
{"mode":"combined","query":"recent payment details","filters":{"account_code":"000123"},"topK":5}
```

Supported operators are `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte` and `$in`, plus `$and` and `$or` over filter objects. `GET /api/kb/collections/{collection_id}/schema` lists the available field paths. A no match returns `{"results":[]}`. Unknown fields and invalid operators return 422.

## Deployment, reindex and rollback

1. Apply the additive Alembic revision `u9c3e7a1b462` to a checked database before enabling the flag. The Super Admin application shares the migration chain, so copy this migration there unchanged before it next migrates the shared database. Deploy the API and voice worker with the same `KB_STRUCTURED_ENABLED` value. Begin with `false`, then enable for a controlled deployment. This work does not run migrations against a production database or touch a live Pinecone index.
2. Files uploaded before the flag was enabled retain their original semantic chunks. To give one of those files exact lookup, obtain its original file, delete its existing document from the collection, then upload it again with the flag enabled. Deleting first avoids duplicate semantic hits. There is no automatic migration or reindex of customer files.
3. To stop new structured behavior, set `KB_STRUCTURED_ENABLED=false` on API and voice workers. Existing document ingestion and semantic retrieval then use the old path. Keep the new table and migration in place if any structured file may need exact lookup later. Downgrading the migration drops all structured lookup rows; export/reindex those files before doing that. The original stored files and Pinecone records are separate from the table.

The recycle bin leaves document and structured rows intact, so restoring a collection restores exact lookup. Permanent document and collection deletes cascade the lookup rows through `knowledge_documents`. A company storage reset also deletes document rows and their lookup rows. Restoring files only from a company's own S3/Pinecone accounts recreates document rows but does not rebuild exact lookup rows; reupload those files for exact retrieval.

## Verification and limits

`tests/test_structured_kb.py` covers arbitrary schemas, leading zeros, duplicate values, nested JSON, Excel sheets, exact operators, tenant isolation, deletion visibility, combined candidate safety, serialized requests and upload record boundaries. The existing Knowledge Base, Pinecone adapter and cache tests cover the legacy path. No live Pinecone or production database is used by those tests.

Exact equality on top level fields can use the GIN index. Nested, range and OR filters scan records within the permitted tenant and collections, so very large datasets should be profiled before enabling the flag widely. Combined mode is limited to 1000 Pinecone hits and returns an error if all exact candidates cannot be ranked. The local tests cannot establish live Pinecone retrieval latency or accuracy; measure those on a nonproduction legacy and Documents index before wide rollout.

If Pinecone accepts a partial batch and subsequently refuses prefix cleanup, the upload remains `failed` and no exact lookup rows are published, but orphaned vector records may remain in that collection's semantic index. `KB_UPLOAD_PARTIAL_CLEANUP_FAILED` identifies this case; delete the failed document to retry prefix cleanup before reuploading. This is a provider failure case, not an automatic silent fallback to exact matching.

A local five-run synthetic check on 1,000 CSV rows measured median extraction plus chunking at 21.05 ms, structured parsing at 25.11 ms, and an exact SQLite lookup at 37.87 ms (one correct leading-zero match). The old path made 37 multi-row chunks, while the new path made 1,000 independent records. This measures only local parsing and database lookup; it excludes file storage, Pinecone embedding/search, network latency and voice-call timing. It is not an end-to-end before/after accuracy or latency result.
