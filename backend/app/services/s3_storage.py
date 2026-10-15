"""S3 access for call recordings — LiveKit's own Egress uploads the recording file directly to
this bucket (app/services/livekit_dispatch.py::start_call_recording); this module only ever reads
it back, by generating short-lived presigned GET URLs for playback in the frontend. The bucket is
kept private (no public read access) per the real security decision made when scoping this
feature (2026-09-30) — call audio is sensitive candidate/customer data — so a presigned URL,
generated fresh on each request rather than stored, is the only way the browser can play it back.
"""

import logging

import boto3

from app.config import settings

logger = logging.getLogger("s3_storage")

_PRESIGNED_URL_EXPIRY_SECONDS = 3600


def _client():
    return boto3.client(
        "s3",
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
    )


def is_configured() -> bool:
    return bool(settings.s3_bucket and settings.s3_region and settings.s3_access_key_id and settings.s3_secret_access_key)


def recording_object_key(call_id: str) -> str:
    """The deterministic S3 key a given call's recording is (or will be) stored at — computed
    the same way at both write time (start_call_recording, before the call even starts) and read
    time (here), so nothing needs to track or look up a mapping between the two."""
    return f"{settings.s3_recordings_prefix}/{call_id}.mp3"

def presigned_recording_url(object_key: str, *, download_filename: str | None = None) -> str | None:
    """Returns None (not a raised exception) on any failure — a missing/misconfigured bucket, or
    an object that doesn't exist yet (e.g. Egress hasn't finished uploading), must not break
    loading the rest of a call's details. Logged, not raised.

    download_filename, when given, asks S3 to echo back a Content-Disposition: attachment header
    naming this file — what makes the frontend's Download button actually save a file with a real
    name instead of just opening/streaming the audio inline. Safe to set on the same URL used for
    in-page playback too: the waveform player (wavesurfer.js, via a native <audio> element) and any
    other resource-level fetch of this URL ignore Content-Disposition entirely — only a direct
    top-level navigation (clicking a link) honors it, which is exactly the one case this is for."""
    if not is_configured():
        return None
    try:
        params: dict[str, str] = {"Bucket": settings.s3_bucket, "Key": object_key}
        if download_filename:
            params["ResponseContentDisposition"] = f'attachment; filename="{download_filename}"'
        return _client().generate_presigned_url("get_object", Params=params, ExpiresIn=_PRESIGNED_URL_EXPIRY_SECONDS)
    except Exception:
        logger.exception("S3_PRESIGN_FAILED key=%s", object_key)
        return None
