"""Microsoft 365 — emails a call summary and/or saves it as a file in OneDrive, via Microsoft Graph.

Auth: an Entra ID (Azure AD) app registration using the OAuth 2.0 *client credentials* flow (no
user, no redirect) with APPLICATION permissions, admin-consented:
    Mail.Send                (email the summary)
    Files.ReadWrite.All      (save into the mailbox owner's OneDrive)
The signed-in-as mailbox is the user whose Outlook sends the mail and whose OneDrive receives files.
Microsoft's endpoints are fixed constants here, so a user can't point this connector at another host.
"""

import json
import re
from urllib.parse import quote

from app.services.connectors.base import (
    Connector,
    ConnectorError,
    FieldSpec,
    event_title,
    file_name,
    new_client,
    request,
    summary_text,
)

LOGIN = "https://login.microsoftonline.com"
GRAPH = "https://graph.microsoft.com/v1.0"
_TENANT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.\-]{2,100}$")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _yes(config: dict, key: str) -> bool:
    return str(config.get(key, "no")) == "yes"


def _recipients(config: dict) -> list[str]:
    return [a.strip() for a in str(config.get("email_to", "")).replace(";", ",").split(",") if a.strip()]


class Microsoft365Connector(Connector):
    kind = "microsoft365"
    label = "Microsoft 365 / OneDrive"
    description = "Emails a summary of each call from an Outlook mailbox and/or saves it to that user's OneDrive."
    fields = (
        FieldSpec("tenant_id", "Directory (tenant) ID", required=True, placeholder="00000000-0000-0000-0000-000000000000"),
        FieldSpec("client_id", "Application (client) ID", required=True, secret=True),
        FieldSpec("client_secret", "Client secret value", type="password", required=True, secret=True),
        FieldSpec("mailbox", "Mailbox / user", required=True, placeholder="ops@yourcompany.com",
                  hint="The user whose Outlook sends the email and whose OneDrive stores the files."),
        FieldSpec("send_email", "Email a summary", type="select", default="yes", options=(("yes", "Yes"), ("no", "No"))),
        FieldSpec("email_to", "Send emails to", placeholder="sales@yourcompany.com, manager@yourcompany.com",
                  hint="Comma-separated. Required when emailing."),
        FieldSpec("save_to_onedrive", "Save a file to OneDrive", type="select", default="yes", options=(("yes", "Yes"), ("no", "No"))),
        FieldSpec("onedrive_folder", "OneDrive folder", default="Omnibound Calls", hint="Created automatically if it doesn't exist."),
    )

    def validate(self, config: dict, secrets: dict) -> None:
        super().validate(config, secrets)
        if not _TENANT.match(str(config["tenant_id"]).strip()):
            raise ValueError("Directory (tenant) ID looks invalid")
        if not _EMAIL.match(str(config["mailbox"]).strip()):
            raise ValueError("Mailbox must be an email address / user principal name")
        if not _yes(config, "send_email") and not _yes(config, "save_to_onedrive"):
            raise ValueError("Turn on at least one action: email a summary or save to OneDrive")
        if _yes(config, "send_email"):
            recipients = _recipients(config)
            if not recipients:
                raise ValueError("Enter at least one email address to send to")
            if not all(_EMAIL.match(r) for r in recipients):
                raise ValueError("One of the 'Send emails to' addresses is not a valid email")

    def display_url(self, config: dict) -> str:
        return f"Microsoft 365 · {config.get('mailbox', '?')}"

    async def _token(self, client, config: dict, secrets: dict) -> dict:
        resp = await request(
            client, "POST", f"{LOGIN}/{quote(str(config['tenant_id']).strip(), safe='')}/oauth2/v2.0/token", "Microsoft login",
            data={
                "grant_type": "client_credentials",
                "client_id": secrets["client_id"],
                "client_secret": secrets["client_secret"],
                "scope": "https://graph.microsoft.com/.default",
            },
        )
        return {"Authorization": f"Bearer {resp.json()['access_token']}"}

    async def test(self, config: dict, secrets: dict) -> str:
        mailbox = str(config["mailbox"]).strip()
        async with new_client() as client:
            auth = await self._token(client, config, secrets)
            resp = await request(client, "GET", f"{GRAPH}/users/{quote(mailbox, safe='@')}", "Microsoft Graph user lookup",
                                 params={"$select": "displayName,mail"}, headers=auth)
        return f"Connected — {resp.json().get('displayName') or mailbox}"

    async def handle(self, config: dict, secrets: dict, envelope: dict) -> str:
        mailbox = quote(str(config["mailbox"]).strip(), safe="@")
        done = []
        async with new_client() as client:
            auth = await self._token(client, config, secrets)

            if _yes(config, "send_email"):
                message = {
                    "subject": event_title(envelope)[:250],
                    "body": {"contentType": "Text", "content": summary_text(envelope)},
                    "toRecipients": [{"emailAddress": {"address": a}} for a in _recipients(config)],
                }
                await request(client, "POST", f"{GRAPH}/users/{mailbox}/sendMail", "Microsoft send email",
                              json={"message": message, "saveToSentItems": False}, headers=auth)
                done.append("emailed")

            if _yes(config, "save_to_onedrive"):
                folder = "/".join(quote(p, safe="") for p in str(config.get("onedrive_folder") or "Omnibound Calls").strip("/").split("/") if p)
                name = quote(file_name(envelope), safe="")
                path = f"{folder}/{name}" if folder else name
                await request(
                    client, "PUT", f"{GRAPH}/users/{mailbox}/drive/root:/{path}:/content", "OneDrive upload",
                    content=json.dumps(envelope, indent=2, ensure_ascii=False).encode(),
                    headers={**auth, "Content-Type": "application/json"},
                )
                done.append("saved to OneDrive")
        if not done:
            raise ConnectorError("No action is enabled for this connector")
        return " and ".join(done)
