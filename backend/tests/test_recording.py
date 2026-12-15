"""Mock-based logic tests for the call recording feature (S3 presigning + Call.recording_url
repurposing) — no real DB or LiveKit/AWS network calls, mirrors tests/test_agent_routing_rules.py's
approach.
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from app.routers import calls as calls_router
from app.services import s3_storage


def _fake_call(**overrides):
    defaults = dict(
        id=uuid.uuid4(),
        direction="outbound",
        started_at=datetime.now(timezone.utc),
        ended_at=None,
        duration_sec=None,
        disposition="completed",
        breach_tags=[],
        recording_url=None,
        ad_hoc_caller_name=None,
        ad_hoc_caller_phone=None,
        transcript=None,
        evaluation_result=None,
        stt_provider=None,
        llm_provider=None,
        tts_provider=None,
        extracted_data=None,
        lead_temperature=None,
        lead_reason=None,
        lead_source=None,
        lead_converted_at=None,
        campaign_id=None,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    defaults.update(overrides)
    call = MagicMock()
    for k, v in defaults.items():
        setattr(call, k, v)
    return call


def test_recording_object_key_format():
    assert s3_storage.recording_object_key("abc-123") == "voiceai-recordings/abc-123.mp3"


def test_is_configured_false_when_any_field_missing(monkeypatch):
    monkeypatch.setattr(s3_storage.settings, "s3_bucket", None)
    monkeypatch.setattr(s3_storage.settings, "s3_region", "us-east-1")
    monkeypatch.setattr(s3_storage.settings, "s3_access_key_id", "x")
    monkeypatch.setattr(s3_storage.settings, "s3_secret_access_key", "y")
    assert s3_storage.is_configured() is False


def test_presigned_recording_url_returns_none_when_not_configured(monkeypatch):
    monkeypatch.setattr(s3_storage.settings, "s3_bucket", None)
    assert s3_storage.presigned_recording_url("voiceai-recordings/x.mp3") is None


def test_presigned_recording_url_sets_content_disposition_when_filename_given(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    fake_client = MagicMock()
    fake_client.generate_presigned_url.return_value = "https://signed.example/x"
    with patch.object(s3_storage, "_client", return_value=fake_client):
        s3_storage.presigned_recording_url("voiceai-recordings/x.mp3", download_filename="call.mp3")
    _, kwargs = fake_client.generate_presigned_url.call_args
    assert kwargs["Params"]["ResponseContentDisposition"] == 'attachment; filename="call.mp3"'


def test_presigned_recording_url_omits_content_disposition_without_filename(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    fake_client = MagicMock()
    fake_client.generate_presigned_url.return_value = "https://signed.example/x"
    with patch.object(s3_storage, "_client", return_value=fake_client):
        s3_storage.presigned_recording_url("voiceai-recordings/x.mp3")
    _, kwargs = fake_client.generate_presigned_url.call_args
    assert "ResponseContentDisposition" not in kwargs["Params"]


def test_presigned_recording_url_returns_none_on_client_error(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    broken_client = MagicMock()
    broken_client.generate_presigned_url.side_effect = RuntimeError("boom")
    with patch.object(s3_storage, "_client", return_value=broken_client):
        assert s3_storage.presigned_recording_url("voiceai-recordings/x.mp3") is None


def test_stream_recording_returns_none_when_not_configured(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: False)
    assert s3_storage.stream_recording("voiceai-recordings/x.mp3") is None


def test_stream_recording_returns_body_length_and_type(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    fake_body = MagicMock()
    fake_client = MagicMock()
    fake_client.get_object.return_value = {"Body": fake_body, "ContentLength": 1234, "ContentType": "audio/mpeg"}
    with patch.object(s3_storage, "_client", return_value=fake_client):
        result = s3_storage.stream_recording("voiceai-recordings/x.mp3")
    assert result == (fake_body, 1234, "audio/mpeg")
    fake_client.get_object.assert_called_once_with(Bucket=s3_storage.settings.s3_bucket, Key="voiceai-recordings/x.mp3")


def test_stream_recording_defaults_content_type_when_s3_omits_it(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    fake_body = MagicMock()
    fake_client = MagicMock()
    fake_client.get_object.return_value = {"Body": fake_body, "ContentLength": 1234}
    with patch.object(s3_storage, "_client", return_value=fake_client):
        _, _, content_type = s3_storage.stream_recording("voiceai-recordings/x.mp3")
    assert content_type == "audio/mpeg"


def test_stream_recording_returns_none_on_client_error(monkeypatch):
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    broken_client = MagicMock()
    broken_client.get_object.side_effect = RuntimeError("NoSuchKey")
    with patch.object(s3_storage, "_client", return_value=broken_client):
        assert s3_storage.stream_recording("voiceai-recordings/missing.mp3") is None


def test_to_call_out_points_at_this_app_s_own_recording_route_when_set():
    """Never an S3 URL, presigned or otherwise (2026-11-24) — the browser is handed this app's
    own backend path, authenticated the same way every other request is."""
    call = _fake_call(recording_url="voiceai-recordings/call-1.mp3")
    out = calls_router._to_call_out(call, contact=None, agent=None)
    assert out.recording_url == f"/api/calls/{call.id}/recording"
    assert out.has_recording is True  # true based on the stored key, independent of S3 reachability


def test_recording_download_filename_falls_back_to_deleted_contact_when_no_contact_and_no_ad_hoc_name():
    """No contact loaded and no ad-hoc caller name/phone on the call: the same signal contact_label() uses
    everywhere else to mean the contact was purged (app/services/contact_label.py)."""
    call = _fake_call(recording_url="voiceai-recordings/call-1.mp3")
    filename = calls_router._recording_download_filename(call, None)
    assert filename.startswith("Deleted_contact-")
    assert filename.endswith(".mp3")


def test_recording_download_filename_uses_contact_name_and_sanitizes_it():
    call = _fake_call(recording_url="voiceai-recordings/call-1.mp3")
    contact = MagicMock()
    contact.name = "Keshav Choudhary!"  # MagicMock(name=...) sets the mock's own repr name, not an attribute
    # Explicitly plain, not a (truthy) MagicMock auto-attribute — _recording_download_filename now
    # reads the name through app/services/contact_pii.py (Contact PII encryption), which would
    # otherwise treat this mock as "encrypted" and try to Fernet-decrypt a plain test string.
    contact.pii_encrypted = False
    filename = calls_router._recording_download_filename(call, contact)
    assert filename.startswith("Keshav_Choudhary-")
    assert filename.endswith(".mp3")


def test_to_call_out_no_recording_route_when_no_recording():
    call = _fake_call(recording_url=None)
    out = calls_router._to_call_out(call, contact=None, agent=None)
    assert out.recording_url is None
    assert out.has_recording is False


def test_finalize_sets_recording_url_only_when_key_provided(monkeypatch):
    from app.livekit import call_finalizer

    fake_call = MagicMock(started_at=None, transcript=None)
    fake_db = MagicMock()
    fake_db.get.return_value = fake_call
    monkeypatch.setattr(call_finalizer, "SessionLocal", lambda: fake_db)

    call_finalizer.finalize_livekit_call("call-1", [], recording_object_key="voiceai-recordings/call-1.mp3")
    assert fake_call.recording_url == "voiceai-recordings/call-1.mp3"


def test_finalize_leaves_recording_url_untouched_when_no_key(monkeypatch):
    from app.livekit import call_finalizer

    fake_call = MagicMock(started_at=None, transcript=None, recording_url="voiceai-recordings/existing.mp3")
    fake_db = MagicMock()
    fake_db.get.return_value = fake_call
    monkeypatch.setattr(call_finalizer, "SessionLocal", lambda: fake_db)

    call_finalizer.finalize_livekit_call("call-1", [], recording_object_key=None)
    assert fake_call.recording_url == "voiceai-recordings/existing.mp3"
