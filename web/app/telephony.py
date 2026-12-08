"""Outbound SIP trunk, configured from .env instead of the `lk` CLI.

Any SIP provider works (Twilio Elastic SIP Trunking, Stringee, Viettel, ...):
only the SIP_TRUNK_* values change. For Twilio they can also come from
data/sip.json, written by `python -m app.twilio_setup`. If SIP_OUTBOUND_TRUNK_ID is set, that
trunk is used as is and nothing is created.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path

from livekit import api

log = logging.getLogger("web.telephony")

TRUNK_NAME = "call-agent"
# written by `python -m app.twilio_setup`; values in .env win over it
SETTINGS_PATH = Path(os.getenv("SIP_SETTINGS_PATH", "/data/sip.json"))


def settings() -> dict:
    saved: dict = {}
    try:
        saved = json.loads(SETTINGS_PATH.read_text())
    except (OSError, ValueError):
        pass

    def pick(env: str, key: str, default: str = "") -> str:
        return (os.getenv(env, "").strip() or str(saved.get(key, "")).strip() or default)

    return {
        "trunk_id": os.getenv("SIP_OUTBOUND_TRUNK_ID", "").strip(),
        "address": pick("SIP_TRUNK_ADDRESS", "address"),
        "number": pick("SIP_CALLER_NUMBER", "number"),
        "username": pick("SIP_TRUNK_USERNAME", "username"),
        "password": pick("SIP_TRUNK_PASSWORD", "password"),
        "transport": pick("SIP_TRUNK_TRANSPORT", "transport", "udp").lower(),
    }


def configured(s: dict | None = None) -> bool:
    s = s or settings()
    return bool(s["trunk_id"] or (s["address"] and s["number"]))


def _wanted(s: dict) -> api.SIPOutboundTrunkInfo:
    transport = {
        "udp": api.SIPTransport.SIP_TRANSPORT_UDP,
        "tcp": api.SIPTransport.SIP_TRANSPORT_TCP,
        "tls": api.SIPTransport.SIP_TRANSPORT_TLS,
    }.get(s["transport"], api.SIPTransport.SIP_TRANSPORT_AUTO)
    return api.SIPOutboundTrunkInfo(
        name=TRUNK_NAME,
        address=s["address"],
        numbers=[s["number"]],
        auth_username=s["username"],
        auth_password=s["password"],
        transport=transport,
    )


def _same(a: api.SIPOutboundTrunkInfo, b: api.SIPOutboundTrunkInfo) -> bool:
    keys = ("address", "auth_username", "auth_password", "transport")
    return all(getattr(a, k) == getattr(b, k) for k in keys) and list(a.numbers) == list(b.numbers)


async def ensure_trunk(lk: api.LiveKitAPI) -> str:
    """Return the trunk id, creating or refreshing our trunk from .env if needed."""
    s = settings()
    if s["trunk_id"]:
        return s["trunk_id"]
    if not configured(s):
        return ""
    want = _wanted(s)
    res = await lk.sip.list_sip_outbound_trunk(api.ListSIPOutboundTrunkRequest())
    ours = [t for t in res.items if t.name == TRUNK_NAME]
    for t in ours:
        if _same(t, want) and t.sip_trunk_id:
            return t.sip_trunk_id
    for t in ours:  # settings changed in .env: replace the old trunk
        await lk.sip.delete_sip_trunk(api.DeleteSIPTrunkRequest(sip_trunk_id=t.sip_trunk_id))
    trunk = await lk.sip.create_sip_outbound_trunk(api.CreateSIPOutboundTrunkRequest(trunk=want))
    log.info("created outbound SIP trunk %s -> %s", trunk.sip_trunk_id, s["address"])
    return trunk.sip_trunk_id
