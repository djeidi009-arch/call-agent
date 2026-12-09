import os
import re
import sys
import time
from pathlib import Path

import pytest

os.environ["CALL_AGENT_NO_APP"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "web"))

from fastapi.testclient import TestClient  # noqa: E402

from app.db import DB  # noqa: E402
from app.main import INTERNAL_TOKEN, create_app  # noqa: E402


class FakeRooms:
    def __init__(self):
        self.started, self.controls, self.stopped = [], [], []

    async def start(self, call_id, agents):
        self.started.append((call_id, agents))

    async def control(self, call_id, message):
        self.controls.append((call_id, message))

    async def stop(self, call_id):
        self.stopped.append(call_id)

    def listener_token(self, call_id):
        return "tok"

    async def outbound_trunk(self):
        return "ST_test"


class FakeTranslator:
    enabled = True

    async def translate(self, text, lang, context=None):
        return f"RU:{text}"

    async def read_image(self, data, mime):
        return ""

    async def summarize(self, goal, transcript, names):
        return "**Итог**: ok"


@pytest.fixture
def env(tmp_path):
    rooms = FakeRooms()
    app = create_app(DB(str(tmp_path / "t.db")), rooms, FakeTranslator())
    with TestClient(app) as client:
        yield client, rooms


H = {"X-Internal-Token": INTERNAL_TOKEN}


def new_call(client, **kw):
    body = {"goal": "Узнать про ремонт", "company": "Vinhomes", "language": "vi", **kw}
    r = client.post("/api/calls", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def test_dialog_dispatches_caller_and_callee(env):
    client, rooms = env
    call = new_call(client, callee_persona="busy")
    (cid, agents), = rooms.started
    assert cid == call["id"]
    assert [a["role"] for a in agents] == ["caller", "callee"]
    assert agents[0]["goal"] == "Узнать про ремонт"
    assert agents[1]["callee_persona"] == "busy"
    assert client.get("/api/calls").json()[0]["status"] == "starting"


def test_phone_mode_requires_trunk(env):
    client, _ = env
    r = client.post("/api/calls", json={"goal": "abc", "mode": "phone", "phone_number": "+84123"})
    assert r.status_code == 400


def test_lines_are_translated_and_streamed(env):
    client, _ = env
    call = new_call(client)
    cid = call["id"]
    with client.websocket_connect(f"/ws?call={cid}") as ws:
        r = client.post(f"/internal/calls/{cid}/events", headers=H,
                        json={"type": "line", "role": "callee", "speaker": "callee", "text": "Alo, Vinhomes"})
        assert r.status_code == 200
        ev = ws.receive_json()
        assert ev["type"] == "line" and ev["line"]["text"] == "Alo, Vinhomes"
        ev = ws.receive_json()
        assert ev == {"type": "translation", "id": ev["id"], "translation": "RU:Alo, Vinhomes"}
    lines = client.get(f"/api/calls/{cid}").json()["lines"]
    assert lines[0]["translation"] == "RU:Alo, Vinhomes"


def test_internal_events_need_token(env):
    client, _ = env
    cid = new_call(client)["id"]
    r = client.post(f"/internal/calls/{cid}/events", json={"type": "line", "text": "x"})
    assert r.status_code == 401


def test_hint_and_action_go_to_room(env):
    client, rooms = env
    cid = new_call(client)["id"]
    client.post(f"/internal/calls/{cid}/events", headers=H, json={"type": "status", "role": "caller", "status": "live"})
    r = client.post(f"/api/calls/{cid}/hint", json={"text": "спроси про субботу", "now": True})
    assert r.status_code == 200
    r = client.post(f"/api/calls/{cid}/action", json={"action": "ask_price"})
    assert r.status_code == 200
    assert rooms.controls == [
        (cid, {"type": "hint", "target": "caller", "text": "спроси про субботу", "now": True}),
        (cid, {"type": "action", "target": "caller", "action": "ask_price"}),
    ]
    assert len(client.get(f"/api/calls/{cid}").json()["hints"]) == 2


def test_caller_end_finishes_call_and_summarizes(env):
    client, rooms = env
    cid = new_call(client)["id"]
    client.post(f"/internal/calls/{cid}/events", headers=H,
                json={"type": "line", "role": "caller", "speaker": "caller", "text": "Hi"})
    # callee leaving does not end the call
    client.post(f"/internal/calls/{cid}/events", headers=H, json={"type": "status", "role": "callee", "status": "ended"})
    assert client.get(f"/api/calls/{cid}").json()["status"] == "starting"
    client.post(f"/internal/calls/{cid}/events", headers=H, json={"type": "status", "role": "caller", "status": "ended"})
    assert client.get(f"/api/calls/{cid}").json()["status"] == "ended"
    assert cid in rooms.stopped
    for _ in range(40):
        if client.get(f"/api/calls/{cid}").json()["summary"]:
            break
        time.sleep(0.1)
    assert client.get(f"/api/calls/{cid}").json()["summary"] == "**Итог**: ok"
    # ended calls refuse hints
    assert client.post(f"/api/calls/{cid}/hint", json={"text": "x"}).status_code == 409


def test_index_served(env):
    client, _ = env
    r = client.get("/")
    assert r.status_code == 200 and "Решала" in r.text
    # React build (web/ui -> web/static): index points at hashed bundles under /static/assets.
    js = re.search(r'src="(/static/assets/[^"]+\.js)"', r.text)
    assert js and client.get(js.group(1)).status_code == 200


def test_turn_timer_measures_pause_between_sides():
    from app.main import TurnTimer
    t = TurnTimer()
    assert t.update("c", "callee", "speaking", 0.0) is None
    assert t.update("c", "callee", "listening", 2.0) is None
    assert t.update("c", "caller", "thinking", 2.3) is None
    assert t.update("c", "caller", "speaking", 3.5) == 1.5
    # a second "speaking" without the other side stopping is not a new gap
    assert t.update("c", "caller", "speaking", 4.0) is None


def test_translator_falls_back_when_model_missing():
    import asyncio
    from google.genai import errors
    from app import llm

    calls = []

    class Models:
        async def generate_content(self, model, contents, config=None):
            calls.append(model)
            if model != llm.FALLBACK_MODEL:
                raise errors.ClientError(404, {"error": {"message": "not found"}})
            return type("R", (), {"text": " Привет "})()

    tr = llm.Translator(api_key="x")
    tr._client = type("C", (), {"aio": type("A", (), {"models": Models()})()})()
    tr.models["translate"] = "gemini-flash-lite-latest"
    assert asyncio.run(tr.translate("Hi", "en")) == "Привет"
    assert calls == ["gemini-flash-lite-latest", llm.FALLBACK_MODEL]
    assert tr.models["translate"] == llm.FALLBACK_MODEL


def test_phone_call_needs_telephony(env, monkeypatch):
    client, _ = env
    for k in ("SIP_OUTBOUND_TRUNK_ID", "SIP_TRUNK_ADDRESS", "SIP_CALLER_NUMBER"):
        monkeypatch.delenv(k, raising=False)
    assert client.get("/api/meta").json()["telephony"] is False
    r = client.post("/api/calls", json={"goal": "Узнать цену", "mode": "phone", "phone_number": "+84901234567"})
    assert r.status_code == 400


def test_phone_call_uses_trunk_from_env(env, monkeypatch):
    client, rooms = env
    monkeypatch.delenv("SIP_OUTBOUND_TRUNK_ID", raising=False)
    monkeypatch.setenv("SIP_TRUNK_ADDRESS", "x.pstn.twilio.com")
    monkeypatch.setenv("SIP_CALLER_NUMBER", "+84900000000")
    assert client.get("/api/meta").json()["telephony"] is True
    call = new_call(client, mode="phone", phone_number="+84 90 123-45-67")
    (call_id, agents), = rooms.started
    assert call_id == call["id"] and len(agents) == 1
    assert agents[0]["sip_trunk_id"] == "ST_test"
    assert agents[0]["phone_number"] == "+84901234567"


def test_telephony_reads_saved_settings(tmp_path, monkeypatch):
    import json as _json

    from app import telephony

    for k in ("SIP_OUTBOUND_TRUNK_ID", "SIP_TRUNK_ADDRESS", "SIP_CALLER_NUMBER", "SIP_TRUNK_PASSWORD"):
        monkeypatch.delenv(k, raising=False)
    path = tmp_path / "sip.json"
    path.write_text(_json.dumps({"address": "a.pstn.singapore.twilio.com", "number": "+8490",
                                 "username": "u", "password": "p"}))
    monkeypatch.setattr(telephony, "SETTINGS_PATH", path)
    s = telephony.settings()
    assert telephony.configured(s) and s["address"].startswith("a.pstn") and s["transport"] == "udp"
    monkeypatch.setenv("SIP_CALLER_NUMBER", "+8411")
    assert telephony.settings()["number"] == "+8411"


def make_docx(text: str) -> bytes:
    import io
    import zipfile

    xml = (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
        f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def upload(client, name, data):
    return client.post("/api/uploads", files={"file": (name, data)})


def test_upload_text_and_docx(env):
    client, _ = env
    r = upload(client, "prices.txt", "Стрижка 200 000 VND".encode())
    assert r.status_code == 200
    assert r.json()["name"] == "prices.txt" and r.json()["chars"] == len("Стрижка 200 000 VND")
    r = upload(client, "menu.docx", make_docx("Массаж 60 минут: 500 000"))
    assert r.status_code == 200 and r.json()["chars"] > 10


def test_upload_rejects_unknown_format_and_empty(env):
    client, _ = env
    assert upload(client, "a.exe", b"MZ").status_code == 400
    assert upload(client, "empty.txt", b"   ").status_code == 400
    assert upload(client, "pic.png", b"x" * 10).status_code == 400  # Gemini read nothing


def test_docs_reach_agent_context_and_transcript(env):
    client, rooms = env
    doc = upload(client, "prices.txt", "Стрижка 200 000 VND".encode()).json()
    call = new_call(client, context="Квартира 1205", doc_ids=[doc["id"]])
    (_, agents), = rooms.started
    ctx = agents[0]["context"]
    assert "Квартира 1205" in ctx and "Стрижка 200 000 VND" in ctx and "prices.txt" in ctx
    hints = client.get(f"/api/calls/{call['id']}").json()["hints"]
    assert hints[0]["files"] == [{"name": "prices.txt", "size": doc["size"]}]


def test_hint_with_document(env):
    client, rooms = env
    cid = new_call(client)["id"]
    client.post(f"/internal/calls/{cid}/events", headers=H, json={"type": "status", "role": "caller", "status": "live"})
    doc = upload(client, "price.md", "Кофе 50 000".encode()).json()
    r = client.post(f"/api/calls/{cid}/hint", json={"text": "", "doc_ids": [doc["id"]]})
    assert r.status_code == 200 and r.json()["files"][0]["name"] == "price.md"
    (_, msg), = rooms.controls
    assert "Кофе 50 000" in msg["text"]
    assert client.post(f"/api/calls/{cid}/hint", json={"text": ""}).status_code == 422
