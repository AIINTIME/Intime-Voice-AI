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


# ------------------------------------------------------------------ recordings in the company folder


def test_recording_key_is_inside_the_company_folder(monkeypatch):
    import uuid

    tid = uuid.UUID("11111111-2222-3333-4444-555555abcdef")
    monkeypatch.setattr(s3_storage, "_folder_clashes", lambda t: False)
    assert s3_storage.recording_object_key("call-9", tid) == "voiceai-recordings/tenant_abcdef/call-9.mp3"


def test_recording_key_uses_the_whole_tenant_id_on_a_clash_and_the_flat_folder_only_without_a_company(monkeypatch):
    import uuid

    tid = uuid.UUID("11111111-2222-3333-4444-555555abcdef")
    assert s3_storage.recording_object_key("call-9") == "voiceai-recordings/call-9.mp3"  # no company: not expected from the app
    monkeypatch.setattr(s3_storage, "_folder_clashes", lambda t: True)
    assert s3_storage.recording_object_key("call-9", tid) == "voiceai-recordings/tenant_11111111222233334444555555abcdef/call-9.mp3"


def test_clash_check_failure_uses_the_whole_id_folder_and_a_result_is_remembered(monkeypatch):
    import uuid
    from unittest.mock import MagicMock, patch

    tid = uuid.uuid4()
    s3_storage._clash_cache.clear()
    with patch("app.database.SessionLocal", side_effect=RuntimeError("db down")):
        assert s3_storage._folder_clashes(tid) is True  # a failed check never writes into a possibly shared folder
    assert tid not in s3_storage._clash_cache  # a failure is not remembered

    calls = []
    monkeypatch.setattr(s3_storage.tenant_folder, "clashes", lambda db, t: calls.append(t) or False)
    with patch("app.database.SessionLocal", return_value=MagicMock()):
        assert s3_storage._folder_clashes(tid) is False
        assert s3_storage._folder_clashes(tid) is False
    assert len(calls) == 1  # the second call used the remembered answer
    s3_storage._clash_cache.clear()


def test_egress_writes_to_the_key_it_is_given(monkeypatch):
    import asyncio
    import uuid
    from unittest.mock import AsyncMock, MagicMock

    from app.services import livekit_dispatch

    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "ensure_recording_folders", lambda key, own=None: None)  # no real S3 in a unit test
    api_obj = MagicMock()
    api_obj.egress.start_room_composite_egress = AsyncMock(return_value=MagicMock(egress_id="e1"))
    api_obj.aclose = AsyncMock()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: api_obj)
    egress_id = asyncio.run(livekit_dispatch.start_call_recording("room", uuid.uuid4(), "voiceai-recordings/tenant_abcdef/c1.mp3"))
    assert egress_id == "e1"
    request = api_obj.egress.start_room_composite_egress.call_args.args[0]
    assert request.file_outputs[0].filepath == "voiceai-recordings/tenant_abcdef/c1.mp3"


# ------------------------------------------------------------------ company's own bucket (Use Your Own Services)


def _own_storage():
    from app.services.tenant_storage import CustomStorage

    return CustomStorage(
        aws_region="ap-south-1", s3_bucket="acme-own-bucket", aws_access_key_id="AKIA-OWN", aws_secret_access_key="own-secret",
        pinecone_api_key="pk", pinecone_host="h", pinecone_index_name="i",
    )


def test_destination_is_platform_without_a_custom_choice_and_custom_with_one(monkeypatch):
    tid = uuid.uuid4()
    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", lambda t: None)
    assert s3_storage.recording_destination(tid) == ("platform", None)
    own = _own_storage()
    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", lambda t: own)
    assert s3_storage.recording_destination(tid) == ("custom", own)


def test_destination_raises_when_own_storage_cannot_be_read_so_nothing_falls_back(monkeypatch):
    import pytest

    from app.services.tenant_storage import TenantStorageError

    def boom(t):
        raise TenantStorageError("unreadable")

    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", boom)
    with pytest.raises(TenantStorageError):
        s3_storage.recording_destination(uuid.uuid4())


def test_key_in_the_companys_own_bucket_uses_the_short_folder_even_when_the_last_six_clash(monkeypatch):
    tid = uuid.UUID("11111111-2222-3333-4444-555555abcdef")
    monkeypatch.setattr(s3_storage, "_folder_clashes", lambda t: True)
    assert s3_storage.recording_object_key("c1", tid, True) == "voiceai-recordings/tenant_abcdef/c1.mp3"
    assert s3_storage.recording_object_key("c1", tid, False).startswith("voiceai-recordings/tenant_11111111")


def test_a_custom_recording_is_streamed_from_the_companys_bucket_never_ours(monkeypatch):
    tid = uuid.uuid4()
    own = _own_storage()
    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", lambda t: own)
    own_client = MagicMock()
    own_client.get_object.return_value = {"Body": MagicMock(), "ContentLength": 3, "ContentType": "audio/mpeg"}
    monkeypatch.setattr(s3_storage.tenant_storage, "_s3_client", lambda cfg: own_client)
    platform_client = MagicMock()
    monkeypatch.setattr(s3_storage, "_client", lambda: platform_client)
    assert s3_storage.stream_recording("voiceai-recordings/tenant_x/c1.mp3", "custom", tid) is not None
    own_client.get_object.assert_called_once_with(Bucket="acme-own-bucket", Key="voiceai-recordings/tenant_x/c1.mp3")
    platform_client.get_object.assert_not_called()


def test_a_custom_recording_whose_storage_is_gone_is_not_found_and_never_read_from_ours(monkeypatch):
    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", lambda t: None)  # e.g. the company went back to Managed
    platform_client = MagicMock()
    monkeypatch.setattr(s3_storage, "_client", lambda: platform_client)
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    assert s3_storage.stream_recording("k.mp3", "custom", uuid.uuid4()) is None
    assert s3_storage.presigned_recording_url("k.mp3", storage="custom", tenant_id=uuid.uuid4()) is None
    platform_client.get_object.assert_not_called()
    platform_client.generate_presigned_url.assert_not_called()


def test_a_custom_recording_link_is_signed_for_the_companys_bucket(monkeypatch):
    own = _own_storage()
    monkeypatch.setattr(s3_storage.tenant_storage, "get_custom_storage", lambda t: own)
    own_client = MagicMock()
    own_client.generate_presigned_url.return_value = "https://own/signed"
    monkeypatch.setattr(s3_storage.tenant_storage, "_s3_client", lambda cfg: own_client)
    assert s3_storage.presigned_recording_url("k.mp3", storage="custom", tenant_id=uuid.uuid4()) == "https://own/signed"
    assert own_client.generate_presigned_url.call_args.kwargs["Params"]["Bucket"] == "acme-own-bucket"


def test_the_egress_uploads_with_the_companys_own_keys_when_given_its_storage(monkeypatch):
    import asyncio
    from unittest.mock import AsyncMock

    from app.services import livekit_dispatch

    monkeypatch.setattr(s3_storage, "is_configured", lambda: False)  # platform S3 is not even needed for a Custom company
    monkeypatch.setattr(s3_storage, "ensure_recording_folders", lambda key, own=None: None)  # no real S3 in a unit test
    api_obj = MagicMock()
    api_obj.egress.start_room_composite_egress = AsyncMock(return_value=MagicMock(egress_id="e9"))
    api_obj.aclose = AsyncMock()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: api_obj)
    egress_id = asyncio.run(
        livekit_dispatch.start_call_recording("room", uuid.uuid4(), "voiceai-recordings/tenant_abcdef/c1.mp3", _own_storage())
    )
    assert egress_id == "e9"
    out = api_obj.egress.start_room_composite_egress.call_args.args[0].file_outputs[0]
    assert (out.s3.bucket, out.s3.region, out.s3.access_key) == ("acme-own-bucket", "ap-south-1", "AKIA-OWN")


def test_finalize_saves_which_bucket_holds_the_recording(monkeypatch):
    from app.livekit import call_finalizer

    fake_call = MagicMock(started_at=None, transcript=None)
    fake_db = MagicMock()
    fake_db.get.return_value = fake_call
    monkeypatch.setattr(call_finalizer, "SessionLocal", lambda: fake_db)
    call_finalizer.finalize_livekit_call("call-1", [], recording_object_key="k.mp3", recording_storage="custom")
    assert fake_call.recording_storage == "custom"


# ------------------------------------------------------------------ recordings folders are created when missing


def _fresh_folder_cache():
    s3_storage._folders_made.clear()


def test_recording_key_never_uses_the_knowledge_base_folder(monkeypatch):
    tid = uuid.UUID("11111111-2222-3333-4444-555555abcdef")
    for clash in (False, True):
        monkeypatch.setattr(s3_storage, "_folder_clashes", lambda t, c=clash: c)
        for own in (False, True):
            assert not s3_storage.recording_object_key("c1", tid, own).startswith("voiceai-kb-documents")


def test_missing_recording_folders_are_created_in_the_platform_bucket(monkeypatch):
    _fresh_folder_cache()
    client = MagicMock()
    client.head_object.side_effect = Exception("404")  # neither folder exists yet
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    monkeypatch.setattr(s3_storage.settings, "s3_bucket", "platform-bucket")
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_abcdef/c1.mp3")
    keys = [c.kwargs["Key"] for c in client.put_object.call_args_list]
    assert keys == ["voiceai-recordings/", "voiceai-recordings/tenant_abcdef/"]
    assert all(c.kwargs["Bucket"] == "platform-bucket" and c.kwargs["Body"] == b"" for c in client.put_object.call_args_list)
    # Remembered: the next recording of the same company makes no request at all.
    client.reset_mock()
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_abcdef/c2.mp3")
    client.head_object.assert_not_called()
    client.put_object.assert_not_called()
    _fresh_folder_cache()


def test_existing_recording_folders_are_left_alone(monkeypatch):
    _fresh_folder_cache()
    client = MagicMock()  # head_object succeeds: the folders are already there
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_abcdef/c1.mp3")
    client.put_object.assert_not_called()
    _fresh_folder_cache()


def test_a_second_company_only_adds_its_own_folder(monkeypatch):
    _fresh_folder_cache()
    client = MagicMock()
    client.head_object.side_effect = Exception("404")
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_aaaaaa/c1.mp3")
    client.reset_mock()
    client.head_object.side_effect = Exception("404")
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_bbbbbb/c1.mp3")
    assert [c.kwargs["Key"] for c in client.put_object.call_args_list] == ["voiceai-recordings/tenant_bbbbbb/"]
    _fresh_folder_cache()


def test_missing_recording_folders_are_created_in_the_companys_own_bucket_never_ours(monkeypatch):
    _fresh_folder_cache()
    own_client = MagicMock()
    own_client.head_object.side_effect = Exception("404")
    monkeypatch.setattr(s3_storage.tenant_storage, "_s3_client", lambda cfg: own_client)
    platform_client = MagicMock()
    monkeypatch.setattr(s3_storage, "_client", lambda: platform_client)
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_abcdef/c1.mp3", _own_storage())
    assert [(c.kwargs["Bucket"], c.kwargs["Key"]) for c in own_client.put_object.call_args_list] == [
        ("acme-own-bucket", "voiceai-recordings/"), ("acme-own-bucket", "voiceai-recordings/tenant_abcdef/"),
    ]
    platform_client.put_object.assert_not_called()
    platform_client.head_object.assert_not_called()
    _fresh_folder_cache()


def test_a_folder_failure_never_stops_the_recording(monkeypatch):
    import asyncio
    from unittest.mock import AsyncMock

    from app.services import livekit_dispatch

    _fresh_folder_cache()
    client = MagicMock()
    client.head_object.side_effect = Exception("404")
    client.put_object.side_effect = Exception("AccessDenied")
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    s3_storage.ensure_recording_folders("voiceai-recordings/tenant_abcdef/c1.mp3")  # does not raise

    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    api_obj = MagicMock()
    api_obj.egress.start_room_composite_egress = AsyncMock(return_value=MagicMock(egress_id="e5"))
    api_obj.aclose = AsyncMock()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: api_obj)
    assert asyncio.run(livekit_dispatch.start_call_recording("room", uuid.uuid4(), "voiceai-recordings/tenant_abcdef/c1.mp3")) == "e5"
    _fresh_folder_cache()
