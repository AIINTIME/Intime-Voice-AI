"""Real behavioral tests for Knowledge Base document storage moving to S3 (2026-10-15) — mirrors
tests/test_recording.py's mock-based approach (no real DB/AWS network calls).
"""

import uuid
from unittest.mock import MagicMock, patch

import pytest

from app.services import s3_storage, storage


def test_kb_document_object_key_format_and_sanitization():
    doc_id = uuid.uuid4()
    key = s3_storage.kb_document_object_key(doc_id, "My Brochure/v2\\final.pdf")
    assert key == f"voiceai-kb-documents/{doc_id}_My Brochure_v2_final.pdf"


def test_upload_kb_document_calls_put_object(monkeypatch):
    monkeypatch.setattr(s3_storage.settings, "s3_bucket", "shared-bucket")
    fake_client = MagicMock()
    with patch.object(s3_storage, "_client", return_value=fake_client):
        s3_storage.upload_kb_document("voiceai-kb-documents/x.pdf", b"hello")
    fake_client.put_object.assert_called_once_with(Bucket="shared-bucket", Key="voiceai-kb-documents/x.pdf", Body=b"hello")


def test_delete_kb_object_is_best_effort_on_failure(monkeypatch):
    monkeypatch.setattr(s3_storage.settings, "s3_bucket", "shared-bucket")
    broken_client = MagicMock()
    broken_client.delete_object.side_effect = RuntimeError("boom")
    with patch.object(s3_storage, "_client", return_value=broken_client):
        s3_storage.delete_kb_object("voiceai-kb-documents/x.pdf")  # must not raise


def test_save_kb_document_uploads_to_s3_when_configured():
    doc_id = uuid.uuid4()
    with (
        patch.object(storage.s3_storage, "is_configured", return_value=True),
        patch.object(storage.s3_storage, "kb_document_object_key", return_value="voiceai-kb-documents/key.pdf") as mock_key,
        patch.object(storage.s3_storage, "upload_kb_document") as mock_upload,
    ):
        result = storage.save_kb_document(doc_id, "brochure.pdf", b"file bytes")

    mock_key.assert_called_once_with(doc_id, "brochure.pdf", None)
    mock_upload.assert_called_once_with("voiceai-kb-documents/key.pdf", b"file bytes", tenant_id=None)
    assert result == "voiceai-kb-documents/key.pdf"


def test_save_kb_document_falls_back_to_local_disk_when_s3_not_configured(tmp_path, monkeypatch):
    monkeypatch.setattr(storage.settings, "storage_dir", str(tmp_path))
    doc_id = uuid.uuid4()
    with patch.object(storage.s3_storage, "is_configured", return_value=False):
        result = storage.save_kb_document(doc_id, "brochure.pdf", b"file bytes")

    assert result == str(tmp_path / "kb" / f"{doc_id}_brochure.pdf")
    assert (tmp_path / "kb" / f"{doc_id}_brochure.pdf").read_bytes() == b"file bytes"


def test_delete_kb_document_routes_s3_keys_to_s3(monkeypatch):
    monkeypatch.setattr(storage.settings, "s3_kb_documents_prefix", "voiceai-kb-documents")
    with patch.object(storage.s3_storage, "delete_kb_object") as mock_delete:
        storage.delete_kb_document("voiceai-kb-documents/abc_file.pdf")
    mock_delete.assert_called_once_with("voiceai-kb-documents/abc_file.pdf", tenant_id=None, strict=False)


def test_delete_kb_document_strict_is_handed_on_and_a_failure_is_not_swallowed(monkeypatch):
    """The switch to a company's own storage needs to know a file could not be removed (DPDP: no footprint left)."""
    monkeypatch.setattr(storage.settings, "s3_kb_documents_prefix", "voiceai-kb-documents")
    with patch.object(storage.s3_storage, "delete_kb_object") as mock_delete:
        storage.delete_kb_document("voiceai-kb-documents/abc_file.pdf", strict=True)
    mock_delete.assert_called_once_with("voiceai-kb-documents/abc_file.pdf", tenant_id=None, strict=True)
    client = MagicMock()
    client.delete_object.side_effect = RuntimeError("s3 down")
    monkeypatch.setattr(storage.s3_storage, "_kb_client_and_bucket", lambda tenant_id=None: (client, "b"))
    storage.s3_storage.delete_kb_object("k")  # the default stays best-effort
    with pytest.raises(RuntimeError):
        storage.s3_storage.delete_kb_object("k", strict=True)


def test_delete_kb_document_routes_local_paths_to_disk(tmp_path, monkeypatch):
    monkeypatch.setattr(storage.settings, "s3_kb_documents_prefix", "voiceai-kb-documents")
    local_file = tmp_path / "doc.pdf"
    local_file.write_bytes(b"x")
    with patch.object(storage.s3_storage, "delete_kb_object") as mock_delete:
        storage.delete_kb_document(str(local_file))
    mock_delete.assert_not_called()
    assert not local_file.exists()


def test_delete_kb_document_noop_for_empty_storage_url():
    with patch.object(storage.s3_storage, "delete_kb_object") as mock_delete:
        storage.delete_kb_document("")
    mock_delete.assert_not_called()
