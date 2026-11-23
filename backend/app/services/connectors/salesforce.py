"""Salesforce — logs each call against a Lead.

Auth: the OAuth 2.0 *Client Credentials* flow of an External Client App / Connected App (server to
server: no user, no browser redirect). The admin enables "Client Credentials Flow", picks a "Run As"
user, and gives us the My Domain URL + consumer key + consumer secret.

Per event: find the Lead by phone (or create one when allowed), then create a completed call Task
on it carrying the summary. REST API only — nothing is deleted or overwritten.
"""

from datetime import date
from urllib.parse import urlsplit

from app.services.connectors.base import (
    Connector,
    ConnectorError,
    FieldSpec,
    event_title,
    new_client,
    request,
    summary_text,
)

API_VERSION = "v60.0"
# The instance URL is typed by a user and then fetched by this server, so it must be a Salesforce
# domain — never an arbitrary host (SSRF).
ALLOWED_SUFFIXES = (".salesforce.com", ".force.com", ".cloudforce.com", ".salesforce.mil", ".salesforce-setup.com")


def _soql_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def _instance(config: dict) -> str:
    return str(config.get("instance_url", "")).strip().rstrip("/")


class SalesforceConnector(Connector):
    kind = "salesforce"
    label = "Salesforce"
    description = "Logs each call as a Task on the matching Lead (creates the Lead if it doesn't exist)."
    fields = (
        FieldSpec("instance_url", "My Domain URL", required=True, placeholder="https://yourcompany.my.salesforce.com",
                  hint="Setup → My Domain. Sandbox: https://yourcompany--sandbox.sandbox.my.salesforce.com"),
        FieldSpec("client_id", "Consumer Key", required=True, secret=True,
                  hint="From the Connected App / External Client App with 'Client Credentials Flow' enabled."),
        FieldSpec("client_secret", "Consumer Secret", type="password", required=True, secret=True),
        FieldSpec("create_lead", "Create a Lead when none matches", type="select", default="yes",
                  options=(("yes", "Yes"), ("no", "No — only log on existing Leads"))),
        FieldSpec("default_company", "Company for new Leads", default="[Not provided]",
                  hint="Salesforce requires a Company on every Lead."),
        FieldSpec("lead_source", "Lead Source for new Leads", default="Voice AI"),
    )

    def validate(self, config: dict, secrets: dict) -> None:
        super().validate(config, secrets)
        parts = urlsplit(_instance(config))
        host = (parts.hostname or "").lower()
        if parts.scheme != "https" or not host.endswith(ALLOWED_SUFFIXES):
            raise ValueError("My Domain URL must be an https:// Salesforce address, e.g. https://yourcompany.my.salesforce.com")

    def display_url(self, config: dict) -> str:
        return f"Salesforce · {urlsplit(_instance(config)).hostname or '?'}"

    async def _login(self, client, config: dict, secrets: dict) -> tuple[str, str]:
        resp = await request(
            client, "POST", f"{_instance(config)}/services/oauth2/token", "Salesforce login",
            data={"grant_type": "client_credentials", "client_id": secrets["client_id"], "client_secret": secrets["client_secret"]},
        )
        body = resp.json()
        return body["access_token"], str(body.get("instance_url") or _instance(config)).rstrip("/")

    async def test(self, config: dict, secrets: dict) -> str:
        async with new_client() as client:
            token, base = await self._login(client, config, secrets)
            await request(client, "GET", f"{base}/services/data/{API_VERSION}/limits", "Salesforce API check",
                          headers={"Authorization": f"Bearer {token}"})
        return f"Connected to {urlsplit(base).hostname}"

    async def handle(self, config: dict, secrets: dict, envelope: dict) -> str:
        data = envelope.get("data", {})
        call = data.get("call", {})
        contact = data.get("contact") or {}
        phone = contact.get("phone") or call.get("callerPhone")
        name = contact.get("name") or call.get("callerName") or "Unknown caller"
        email = contact.get("email")
        if not phone and not email:
            raise ConnectorError("This call has no phone number or email to match a Salesforce Lead")

        async with new_client() as client:
            token, base = await self._login(client, config, secrets)
            auth = {"Authorization": f"Bearer {token}"}
            api = f"{base}/services/data/{API_VERSION}"

            lead_id = await self._find_lead(client, api, auth, phone, email)
            created = False
            if lead_id is None:
                if config.get("create_lead", "yes") != "yes":
                    raise ConnectorError("No matching Salesforce Lead, and creating Leads is turned off")
                body = {
                    "LastName": name,
                    "Company": config.get("default_company") or "[Not provided]",
                    "LeadSource": config.get("lead_source") or "Voice AI",
                }
                if phone:
                    body["Phone"] = phone
                if email:
                    body["Email"] = email
                lead = await request(client, "POST", f"{api}/sobjects/Lead", "Salesforce create Lead", json=body, headers=auth)
                lead_id, created = lead.json()["id"], True

            task = {
                "Subject": event_title(envelope)[:255],
                "Status": "Completed",
                "Priority": "Normal",
                "WhoId": lead_id,
                "ActivityDate": date.today().isoformat(),
                "Description": summary_text(envelope)[:32000],
                "CallType": "Inbound" if call.get("direction") == "inbound" else "Outbound",
            }
            if call.get("durationSec") is not None:
                task["CallDurationInSeconds"] = int(call["durationSec"])
            await request(client, "POST", f"{api}/sobjects/Task", "Salesforce create Task", json=task, headers=auth)
        return f"Task logged on {'new ' if created else ''}Lead {lead_id}"

    async def _find_lead(self, client, api: str, auth: dict, phone: str | None, email: str | None) -> str | None:
        clauses = []
        if phone:
            variants = {phone, phone.lstrip("+"), phone.replace(" ", "")}
            quoted = ",".join(f"'{_soql_escape(v)}'" for v in sorted(variants))
            clauses += [f"Phone IN ({quoted})", f"MobilePhone IN ({quoted})"]
        if email:
            clauses.append(f"Email = '{_soql_escape(email)}'")
        soql = f"SELECT Id FROM Lead WHERE IsConverted = false AND ({' OR '.join(clauses)}) ORDER BY LastModifiedDate DESC LIMIT 1"
        resp = await request(client, "GET", f"{api}/query", "Salesforce Lead lookup", params={"q": soql}, headers=auth)
        records = resp.json().get("records") or []
        return records[0]["Id"] if records else None
