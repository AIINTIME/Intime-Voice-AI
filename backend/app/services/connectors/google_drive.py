"""Google Drive — saves each call event as a JSON file in a folder.

Auth: a Google Cloud *service account* (server to server — no user, no consent screen). Create a
service account, download its JSON key, enable the Google Drive API on the project, and SHARE the
destination folder with the service account's email as an Editor. Scope is drive.file (only files
this account creates). Google's endpoints are fixed constants here; the key's own `token_uri` is
deliberately ignored so a pasted key can't redirect where we send requests.
"""

import json
import re
import time
import uuid

import jwt

from app.services.connectors.base import (
    Connector,
    FieldSpec,
    ConnectorError,
    file_name,
    new_client,
    request,
)

TOKEN_URL = "https://oauth2.googleapis.com/token"
DRIVE = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
SCOPE = "https://www.googleapis.com/auth/drive.file"
_FOLDER_ID = re.compile(r"^[A-Za-z0-9_\-]{10,}$")


def _parse_key(raw: str) -> dict:
    try:
        key = json.loads(raw)
    except ValueError as e:
        raise ValueError("Service account key must be the JSON file Google gave you") from e
    if not isinstance(key, dict) or not key.get("client_email") or not key.get("private_key"):
        raise ValueError("That JSON isn't a service account key (it needs client_email and private_key)")
    return key


class GoogleDriveConnector(Connector):
    kind = "google_drive"
    label = "Google Drive"
    description = "Saves each call event as a JSON file in a Drive folder you share with a service account."
    fields = (
        FieldSpec("folder_id", "Folder ID", required=True, placeholder="1AbC…",
                  hint="The last part of the folder's URL. Share that folder with the service account email as Editor."),
        FieldSpec("service_account_json", "Service account key (JSON)", type="textarea", required=True, secret=True,
                  placeholder='{ "type": "service_account", "client_email": "…", "private_key": "…" }'),
    )

    def validate(self, config: dict, secrets: dict) -> None:
        super().validate(config, secrets)
        if not _FOLDER_ID.match(str(config["folder_id"]).strip()):
            raise ValueError("Folder ID looks invalid — use the last part of the folder's URL")
        _parse_key(secrets["service_account_json"])

    def display_url(self, config: dict) -> str:
        return f"Google Drive · folder {str(config.get('folder_id', '?'))[:12]}…"

    async def _token(self, client, secrets: dict) -> dict:
        key = _parse_key(secrets["service_account_json"])
        now = int(time.time())
        try:
            assertion = jwt.encode(
                {"iss": key["client_email"], "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 3000},
                key["private_key"],
                algorithm="RS256",
            )
        except Exception as e:  # malformed private key
            raise ConnectorError("The service account's private key couldn't be used to sign a login") from e
        resp = await request(
            client, "POST", TOKEN_URL, "Google login",
            data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion},
        )
        return {"Authorization": f"Bearer {resp.json()['access_token']}"}

    async def test(self, config: dict, secrets: dict) -> str:
        folder = str(config["folder_id"]).strip()
        async with new_client() as client:
            auth = await self._token(client, secrets)
            resp = await request(client, "GET", f"{DRIVE}/files/{folder}", "Google Drive folder check",
                                 params={"fields": "id,name,mimeType", "supportsAllDrives": "true"}, headers=auth)
        info = resp.json()
        if info.get("mimeType") != "application/vnd.google-apps.folder":
            raise ConnectorError("That ID isn't a folder")
        return f"Connected — folder “{info.get('name')}”"

    async def handle(self, config: dict, secrets: dict, envelope: dict) -> str:
        folder = str(config["folder_id"]).strip()
        name = file_name(envelope)
        boundary = f"omnibound-{uuid.uuid4().hex}"
        metadata = json.dumps({"name": name, "parents": [folder], "mimeType": "application/json"})
        media = json.dumps(envelope, indent=2, ensure_ascii=False)
        body = (
            f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{metadata}\r\n"
            f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{media}\r\n"
            f"--{boundary}--"
        ).encode()
        async with new_client() as client:
            auth = await self._token(client, secrets)
            resp = await request(
                client, "POST", UPLOAD, "Google Drive upload",
                params={"uploadType": "multipart", "supportsAllDrives": "true"},
                content=body,
                headers={**auth, "Content-Type": f"multipart/related; boundary={boundary}"},
            )
        return f"Saved {name} ({resp.json().get('id', '?')})"
