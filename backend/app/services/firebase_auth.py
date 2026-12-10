"""Firebase Authentication as the password credential backend (Identity Toolkit REST API).

Reached over plain HTTPS with FIREBASE_API_KEY (the same web API key the frontend's Firebase config
already carries) — there is no service-account / Admin SDK key on this backend, so every call here is
one a signed-in end user could make themselves (sign in, sign up, change their own password with a
fresh idToken). That is a deliberate scope limit, not an oversight: it means this module can never
force-set a Firebase password without first proving the OLD one, which is why app/services/auth.py
keeps the local scrypt hash as a permanent fallback (never deleted) rather than making Firebase the
single point of failure for login.
"""

import httpx

from app.config import settings

FIREBASE_PROVIDER = "firebase"

_BASE_URL = "https://identitytoolkit.googleapis.com/v1/accounts"
_TIMEOUT = httpx.Timeout(5.0)


class FirebaseAuthError(Exception):
    """Firebase understood the request and refused it (wrong password, unknown account, email already
    taken, weak password, ...). The caller decides what to do next (e.g. fall back to the local hash);
    this is never shown to the end user directly."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


class FirebaseUnavailable(Exception):
    """Firebase could not be reached or reported a server error — distinct from a real rejection, so a
    caller can fail open to the local password hash instead of locking everyone out during an outage."""


def configured() -> bool:
    return bool(settings.firebase_api_key)


def _post(path: str, payload: dict) -> dict:
    if not configured():
        raise FirebaseUnavailable("FIREBASE_API_KEY is not set")
    url = f"{_BASE_URL}:{path}?key={settings.firebase_api_key}"
    try:
        resp = httpx.post(url, json=payload, timeout=_TIMEOUT)
    except httpx.HTTPError as e:
        raise FirebaseUnavailable(str(e)) from e
    if resp.status_code == 200:
        return resp.json()
    try:
        code = (resp.json().get("error") or {}).get("message", "UNKNOWN_ERROR")
    except ValueError:
        code = "UNKNOWN_ERROR"
    if resp.status_code >= 500:
        raise FirebaseUnavailable(code)
    raise FirebaseAuthError(code)


def sign_in_with_password(email: str, password: str) -> dict:
    """Raises FirebaseAuthError (e.g. EMAIL_NOT_FOUND, INVALID_PASSWORD, INVALID_LOGIN_CREDENTIALS) if
    Firebase does not accept it, or FirebaseUnavailable if Firebase could not be reached. On success
    the dict carries at least "localId" (Firebase's uid) and "idToken"."""
    return _post("signInWithPassword", {"email": email, "password": password, "returnSecureToken": True})


def sign_up(email: str, password: str) -> dict:
    """Creates a new Firebase account. Raises FirebaseAuthError (EMAIL_EXISTS if one is already there,
    WEAK_PASSWORD, ...) or FirebaseUnavailable. On success the dict carries "localId" and "idToken"."""
    return _post("signUp", {"email": email, "password": password, "returnSecureToken": True})


def update_password(id_token: str, new_password: str) -> None:
    """Sets a new password on the Firebase account the idToken belongs to. Requires a fresh idToken
    (from sign_in_with_password with the CURRENT password) — there is no way to force a password without
    one, since this backend holds no service-account credential."""
    _post("update", {"idToken": id_token, "password": new_password, "returnSecureToken": False})
