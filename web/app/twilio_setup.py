"""One-time Twilio setup through the REST API (the new Twilio console has no
"create trunk" button).

Run on the Mac:
    docker compose run --rm web python -m app.twilio_setup +84XXXXXXXXX

Reads TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN from .env and:
  1. allows calls to Vietnam (Voice geo permissions),
  2. creates (or reuses) an Elastic SIP trunk "call-agent",
  3. creates a credential list with a generated login/password for it,
  4. checks that the caller number is a Verified Caller ID,
  5. saves address/login/password/number to data/sip.json, which the web app
     reads (values in .env still win). The password never leaves the Mac.

Safe to run again: it reuses what exists and only renews the password.
"""

from __future__ import annotations

import base64
import json
import os
import secrets
import string
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

NAME = "call-agent"
EDGE = os.getenv("TWILIO_EDGE", "singapore")  # closest Twilio edge to Vietnam
OUT = Path(os.getenv("SIP_SETTINGS_PATH", "/data/sip.json"))


class Twilio:
    def __init__(self, sid: str, token: str) -> None:
        self.sid = sid
        self.auth = "Basic " + base64.b64encode(f"{sid}:{token}".encode()).decode()

    def call(self, method: str, url: str, data: dict | list | None = None) -> dict:
        body = None
        if data is not None:
            body = urllib.parse.urlencode(data, doseq=True).encode()
        req = urllib.request.Request(url, data=body, method=method)
        req.add_header("Authorization", self.auth)
        if body is not None:
            req.add_header("Content-Type", "application/x-www-form-urlencoded")
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")
            raise SystemExit(f"Twilio {method} {url} -> {e.code}: {detail}") from None
        return json.loads(raw) if raw else {}

    def api(self, path: str) -> str:
        return f"https://api.twilio.com/2010-04-01/Accounts/{self.sid}/{path}"


def strong_password() -> str:
    # Twilio: 12+ chars, upper, lower and a digit.
    alphabet = string.ascii_letters + string.digits
    while True:
        p = "".join(secrets.choice(alphabet) for _ in range(24))
        if any(c.isupper() for c in p) and any(c.islower() for c in p) and any(c.isdigit() for c in p):
            return p


def main(argv: list[str]) -> None:
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    if not sid or not token:
        raise SystemExit("Нет TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN в .env")
    number = (argv[0] if argv else os.getenv("SIP_CALLER_NUMBER", "")).strip().replace(" ", "")
    if not number.startswith("+"):
        raise SystemExit("Укажите номер звонящего в формате +84...")
    tw = Twilio(sid, token)

    # 1. geo permissions: Vietnam
    try:
        tw.call(
            "POST", "https://voice.twilio.com/v1/DialingPermissions/BulkCountryUpdates",
            {"UpdateRequest": json.dumps([{
                "iso_code": "VN",
                "low_risk_numbers_enabled": "true",
                "high_risk_special_numbers_enabled": "false",
                "high_risk_tollfraud_numbers_enabled": "false",
            }])},
        )
        print("1/5 Звонки во Вьетнам разрешены")
    except SystemExit as e:
        print(f"1/5 ВНИМАНИЕ: не удалось включить Вьетнам через API ({e}). "
              "Включите вручную: Voice → Settings → Geo permissions → Vietnam.")

    # 2. trunk
    trunks = tw.call("GET", "https://trunking.twilio.com/v1/Trunks?PageSize=100")["trunks"]
    trunk = next((t for t in trunks if t["friendly_name"] == NAME), None)
    if not trunk:
        domain = f"{NAME}-{secrets.token_hex(3)}.pstn.twilio.com"
        trunk = tw.call("POST", "https://trunking.twilio.com/v1/Trunks",
                        {"FriendlyName": NAME, "DomainName": domain})
    domain = trunk["domain_name"]
    print(f"2/5 SIP-транк: {domain}")

    # 3. credential list + one credential with a fresh password
    lists = tw.call("GET", tw.api("SIP/CredentialLists.json?PageSize=100"))["credential_lists"]
    cl = next((c for c in lists if c["friendly_name"] == NAME), None)
    if not cl:
        cl = tw.call("POST", tw.api("SIP/CredentialLists.json"), {"FriendlyName": NAME})
    username = "callagent"
    password = strong_password()
    creds = tw.call("GET", tw.api(f"SIP/CredentialLists/{cl['sid']}/Credentials.json"))["credentials"]
    old = next((c for c in creds if c["username"] == username), None)
    if old:
        tw.call("POST", tw.api(f"SIP/CredentialLists/{cl['sid']}/Credentials/{old['sid']}.json"),
                {"Password": password})
    else:
        tw.call("POST", tw.api(f"SIP/CredentialLists/{cl['sid']}/Credentials.json"),
                {"Username": username, "Password": password})
    linked = tw.call("GET", f"https://trunking.twilio.com/v1/Trunks/{trunk['sid']}/CredentialLists")
    if not any(c["sid"] == cl["sid"] for c in linked.get("credential_lists", [])):
        tw.call("POST", f"https://trunking.twilio.com/v1/Trunks/{trunk['sid']}/CredentialLists",
                {"CredentialListSid": cl["sid"]})
    print("3/5 Логин и пароль для транка созданы")

    # 4. caller ID must be verified (or a Twilio number)
    q = urllib.parse.quote(number)
    verified = tw.call("GET", tw.api(f"OutgoingCallerIds.json?PhoneNumber={q}"))["outgoing_caller_ids"]
    owned = tw.call("GET", tw.api(f"IncomingPhoneNumbers.json?PhoneNumber={q}"))["incoming_phone_numbers"]
    if verified or owned:
        print(f"4/5 Номер {number} подтверждён в Twilio")
    else:
        print(f"4/5 ВНИМАНИЕ: {number} ещё не в Verified Caller IDs, Twilio не пропустит звонок")

    # 5. settings for the web app
    address = domain.replace(".pstn.twilio.com", f".pstn.{EDGE}.twilio.com") if EDGE else domain
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "address": address, "username": username, "password": password,
        "number": number, "transport": "udp",
    }, indent=2))
    os.chmod(OUT, 0o600)
    print(f"5/5 Настройки сохранены в {OUT}. Перезапустите: docker compose up -d")


if __name__ == "__main__":
    main(sys.argv[1:])
