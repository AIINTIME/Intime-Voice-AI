"""Guards for webhook URLs a user types into Integrations — the server fetches them, so an
unchecked URL is a server-side request forgery (SSRF) hole: http://169.254.169.254/ (cloud
metadata), http://localhost:5432/, or any internal host on the network this backend sits in.
"""

import ipaddress
import socket
from urllib.parse import urlsplit

from app.config import settings


class WebhookUrlError(ValueError):
    """The URL isn't acceptable as a webhook destination. The message is safe to show to the user."""


def _is_blocked(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def validate_webhook_url(url: str) -> None:
    """Raises WebhookUrlError unless `url` is an http(s) URL whose host resolves only to public
    addresses (or the dev override is on). Does a real DNS lookup, so call it off the event loop
    (asyncio.to_thread) from async code.

    Known limit: the address is resolved here and again by the HTTP client when it connects, so a
    hostile DNS server could answer differently the second time (DNS rebinding). Closing that fully
    means pinning the connection to the vetted IP; this check stops the realistic cases — typing an
    internal address, or a hostname that points at one."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https"):
        raise WebhookUrlError("Webhook URL must start with http:// or https://")
    host = parts.hostname
    if not host:
        raise WebhookUrlError("Webhook URL has no host name")
    if parts.username or parts.password:
        raise WebhookUrlError("Put credentials in a header, not in the URL")
    try:
        port = parts.port or (443 if parts.scheme == "https" else 80)
    except ValueError as e:
        raise WebhookUrlError("Webhook URL has an invalid port") from e
    validate_public_host(host, port, what="URL")


def validate_public_host(host: str, port: int, *, what: str = "host") -> None:
    """Raises WebhookUrlError if `host` resolves to a loopback/private/link-local/metadata address
    (unless the dev override is on). Shared by webhook URLs and by the connectors that open their own
    connections (SQL servers, Salesforce instance URLs). Does a real DNS lookup — call it off the
    event loop (asyncio.to_thread) from async code."""
    if settings.integrations_allow_private_urls:
        return
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)}
    except (socket.gaierror, ValueError, UnicodeError) as e:
        raise WebhookUrlError(f"Couldn't resolve the host '{host}'") from e

    for raw in addresses:
        # Strip an IPv6 zone id ("fe80::1%eth0") before parsing.
        if _is_blocked(ipaddress.ip_address(raw.split("%", 1)[0])):
            raise WebhookUrlError(
                f"That {what} points at a private or internal address, which isn't allowed. "
                "It must be reachable on the public internet (for example your n8n, Make or Zapier "
                "webhook, or a database that allows this server's IP address)."
            )
