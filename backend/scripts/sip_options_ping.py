"""One-off connectivity spike: send a raw SIP OPTIONS request to the Vobiz trunk host.

This does NOT place a call and costs nothing — OPTIONS is a standard SIP "ping" used to check
that a host is reachable and speaking SIP at all, before attempting anything stateful (REGISTER,
INVITE). Run with: python scripts/sip_options_ping.py
"""

import socket
import sys
import uuid

from dotenv import load_dotenv

load_dotenv()

import os

HOST = os.environ.get("VOBIZ_OUTBOUND_SIP_HOST", "")
PORT = 5060
LOCAL_PORT = 5070


def build_options_request(host: str, local_ip: str, local_port: int) -> str:
    call_id = f"{uuid.uuid4()}@{local_ip}"
    branch = f"z9hG4bK{uuid.uuid4().hex[:12]}"
    tag = uuid.uuid4().hex[:8]
    return (
        f"OPTIONS sip:{host} SIP/2.0\r\n"
        f"Via: SIP/2.0/UDP {local_ip}:{local_port};branch={branch}\r\n"
        f"Max-Forwards: 70\r\n"
        f"From: <sip:probe@{local_ip}>;tag={tag}\r\n"
        f"To: <sip:{host}>\r\n"
        f"Call-ID: {call_id}\r\n"
        f"CSeq: 1 OPTIONS\r\n"
        f"Contact: <sip:probe@{local_ip}:{local_port}>\r\n"
        f"Content-Length: 0\r\n"
        f"\r\n"
    )


def main():
    if not HOST:
        print("VOBIZ_OUTBOUND_SIP_HOST is not set in .env")
        sys.exit(1)

    print(f"Resolving {HOST}...")
    try:
        resolved_ip = socket.gethostbyname(HOST)
    except socket.gaierror as e:
        print(f"DNS resolution FAILED: {e}")
        sys.exit(1)
    print(f"Resolved to {resolved_ip}")

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(5.0)
    sock.bind(("0.0.0.0", LOCAL_PORT))

    local_ip = socket.gethostbyname(socket.gethostname())
    request = build_options_request(HOST, local_ip, LOCAL_PORT)

    print(f"\nSending SIP OPTIONS to {resolved_ip}:{PORT} ...")
    print("--- request ---")
    print(request)

    try:
        sock.sendto(request.encode(), (resolved_ip, PORT))
        data, addr = sock.recvfrom(4096)
        print(f"--- response from {addr} ---")
        print(data.decode(errors="replace"))
        status_line = data.decode(errors="replace").splitlines()[0]
        print(f"\nRESULT: got a SIP response — status line: {status_line}")
    except socket.timeout:
        print("\nRESULT: TIMEOUT — no response received within 5s.")
        print("This means either the host is unreachable (firewall/network), the port is wrong,")
        print("or the trunk only accepts requests from an IP-whitelisted source (common for SIP trunks).")
    finally:
        sock.close()


if __name__ == "__main__":
    main()
