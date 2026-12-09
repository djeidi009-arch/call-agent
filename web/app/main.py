"""Web backend: REST + WebSocket for the browser, internal events from agents."""

from __future__ import annotations

import asyncio
import logging
import os
import time
from collections import defaultdict
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Header, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import docs as docslib
from . import telephony
from .db import ACTIVE, DB
from .llm import Translator
from .rooms import LIVEKIT_PUBLIC_URL, Rooms

log = logging.getLogger("web")
logging.basicConfig(level=logging.INFO)

INTERNAL_TOKEN = os.getenv("INTERNAL_TOKEN", "dev-internal-token")
DB_PATH = os.getenv("DB_PATH", "data/calls.db")
STATIC = Path(__file__).resolve().parent.parent / "static"

VOICES = [
    "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Aoede", "Autonoe", "Callirrhoe",
    "Charon", "Despina", "Enceladus", "Erinome", "Fenrir", "Gacrux", "Iapetus", "Kore",
    "Laomedeia", "Leda", "Orus", "Pulcherrima", "Puck", "Rasalgethi", "Sadachbia",
    "Sadaltager", "Schedar", "Sulafat", "Umbriel", "Vindemiatrix", "Zephyr", "Zubenelgenubi",
]
QUICK_ACTIONS = {
    "ask_price": "Спросить цену",
    "ask_callback": "Попросить перезвонить",
    "repeat": "Попросить повторить",
    "summarize": "Подтвердить договорённости",
    "end_call": "Вежливо завершить",
    "hangup": "Положить трубку",
}


class Hub:
    """Fan-out of events to browser sockets. Key "*" = everyone (history list)."""

    def __init__(self) -> None:
        self.subs: dict[str, set[WebSocket]] = defaultdict(set)

    async def publish(self, call_id: str, event: dict) -> None:
        for key in (call_id, "*"):
            for ws in list(self.subs.get(key, ())):
                if key == "*" and event.get("type") not in ("call", "call_list"):
                    continue
                try:
                    await ws.send_json(event)
                except Exception:
                    self.subs[key].discard(ws)


class TurnTimer:
    """Measures the pause between one side finishing and the other starting to speak."""

    def __init__(self) -> None:
        self.state: dict[tuple[str, str], str] = {}
        self.stopped_at: dict[tuple[str, str], float] = {}

    def update(self, call_id: str, role: str, state: str, now: float | None = None) -> float | None:
        now = time.monotonic() if now is None else now
        prev = self.state.get((call_id, role))
        self.state[(call_id, role)] = state
        if prev == "speaking" and state != "speaking":
            self.stopped_at[(call_id, role)] = now
            return None
        if state == "speaking" and prev != "speaking":
            other = "callee" if role == "caller" else "caller"
            t = self.stopped_at.pop((call_id, other), None)
            if t is not None:
                return now - t
        return None


class CallIn(BaseModel):
    mode: Literal["dialog", "phone"] = "dialog"
    language: Literal["vi", "en"] = "vi"
    company: str = ""
    goal: str = Field(..., min_length=3)
    context: str = ""
    caller_name: str = "Nikita"
    caller_voice: str = "Puck"
    callee_voice: str = "Kore"
    callee_persona: str = ""
    phone_number: str = ""
    doc_ids: list[str] = []  # ids from /api/uploads: documents the agent may use
    title: str = ""  # human-readable heading built by the UI, e.g. «Звоним в клинику Винмек записаться к врачу»


class HintIn(BaseModel):
    text: str = ""
    doc_ids: list[str] = []
    target: Literal["caller", "callee"] = "caller"
    now: bool = False


class ActionIn(BaseModel):
    action: str


class EventIn(BaseModel):
    type: str
    role: str = "caller"
    speaker: str | None = None
    text: str | None = None
    status: str | None = None
    state: str | None = None
    detail: str | None = None


def create_app(db: DB | None = None, rooms: Rooms | None = None, translator: Translator | None = None) -> FastAPI:
    app = FastAPI(title="Call Agent")
    app.state.db = db or DB(DB_PATH)
    app.state.rooms = rooms or Rooms()
    app.state.tr = translator or Translator()
    app.state.hub = Hub()
    app.state.summarizing = set()
    app.state.turns = TurnTimer()

    def get_call_or_404(call_id: str) -> dict:
        call = app.state.db.get_call(call_id)
        if not call:
            raise HTTPException(404, "Звонок не найден")
        return call

    async def publish_call(call_id: str) -> None:
        call = app.state.db.get_call(call_id)
        if call:
            call.pop("params", None)
            await app.state.hub.publish(call_id, {"type": "call", "call": call})

    # ---------------- browser API ----------------
    @app.get("/api/meta")
    def meta() -> dict:
        return {
            "voices": VOICES,
            "languages": {"vi": "Вьетнамский", "en": "Английский"},
            "quick_actions": QUICK_ACTIONS,
            "doc_formats": docslib.SUPPORTED,
            "gemini_key": app.state.tr.enabled,
            "telephony": telephony.configured(),
            "livekit_url": LIVEKIT_PUBLIC_URL,
        }

    @app.get("/api/calls")
    def list_calls() -> list[dict]:
        return app.state.db.list_calls()

    @app.post("/api/uploads")
    async def upload(file: UploadFile = File(...)) -> dict:
        """Read a document into text; the id then goes into a new call (doc_ids) or a hint."""
        data = await file.read(docslib.MAX_UPLOAD_BYTES + 1)
        name = (file.filename or "файл").strip()[:120]
        try:
            text, truncated = await docslib.extract_text(name, data, app.state.tr)
        except docslib.UnsupportedFile as e:
            raise HTTPException(400, str(e)) from e
        return app.state.db.add_doc(name, len(data), text, truncated)

    @app.post("/api/calls")
    async def create_call(body: CallIn) -> dict:
        if body.mode == "phone":
            if not telephony.configured():
                raise HTTPException(400, "Телефония ещё не настроена (нет SIP_TRUNK_ADDRESS в .env).")
            body.phone_number = "".join(c for c in body.phone_number if c.isdigit() or c == "+")
            if not body.phone_number.startswith("+") or len(body.phone_number) < 8:
                raise HTTPException(400, "Номер нужен в формате +84..., +1...")
            try:
                trunk_id = await app.state.rooms.outbound_trunk()
            except Exception as e:
                log.exception("trunk setup failed")
                raise HTTPException(502, f"SIP-транк не настроился: {e}") from e
        params = body.model_dump()
        title = body.title.strip()[:90] or body.company or body.goal[:60]
        call = app.state.db.create_call(body.mode, body.language, title, params)
        attached = app.state.db.take_docs(body.doc_ids, call["id"])
        if attached:
            app.state.db.add_hint(
                call["id"], "caller", "hint", "Документы для звонка",
                [{"name": d["name"], "size": d["size"]} for d in attached],
            )
        agent_context = body.context
        if attached:
            agent_context = (
                (body.context.strip() + "\n\n" if body.context.strip() else "")
                + "Reference documents from the caller (use them to answer; never read them out in full):\n"
                + docslib.render_for_agent(attached)
            )
        common = {
            "call_id": call["id"], "mode": body.mode, "language": body.language,
            "company": body.company, "caller_name": body.caller_name,
        }
        agents = [{
            **common, "role": "caller", "voice": body.caller_voice,
            "goal": body.goal, "context": agent_context, "phone_number": body.phone_number,
        }]
        if body.mode == "phone":
            agents[0]["sip_trunk_id"] = trunk_id
        if body.mode == "dialog":
            agents.append({
                **common, "role": "callee", "voice": body.callee_voice,
                "callee_persona": body.callee_persona,
            })
        try:
            await app.state.rooms.start(call["id"], agents)
        except Exception as e:
            log.exception("start failed")
            app.state.db.set_status(call["id"], "failed")
            raise HTTPException(502, f"LiveKit недоступен: {e}") from e
        await publish_call(call["id"])
        return app.state.db.get_call(call["id"])

    @app.get("/api/calls/{call_id}")
    def get_call(call_id: str) -> dict:
        call = get_call_or_404(call_id)
        call["lines"] = app.state.db.lines(call_id)
        call["hints"] = app.state.db.hints(call_id)
        return call

    @app.delete("/api/calls/{call_id}")
    async def delete_call(call_id: str) -> dict:
        call = get_call_or_404(call_id)
        if call["status"] in ACTIVE:
            await app.state.rooms.stop(call_id)
        app.state.db.delete_call(call_id)
        await app.state.hub.publish(call_id, {"type": "call_list"})
        return {"ok": True}

    @app.post("/api/calls/{call_id}/hint")
    async def hint(call_id: str, body: HintIn) -> dict:
        call = get_call_or_404(call_id)
        if call["status"] not in ACTIVE:
            raise HTTPException(409, "Звонок уже завершён")
        attached = app.state.db.take_docs(body.doc_ids, call_id)
        text = body.text.strip()
        if not text and not attached:
            raise HTTPException(422, "Нужен текст или файл")
        files = [{"name": d["name"], "size": d["size"]} for d in attached] or None
        h = app.state.db.add_hint(call_id, body.target, "hint", text or "Документы для звонка", files)
        agent_text = text or "Use the attached documents from now on."
        if attached:
            agent_text += "\n\nAttached documents (reference, do not read out in full):\n" + docslib.render_for_agent(attached)
        await app.state.rooms.control(
            call_id, {"type": "hint", "target": body.target, "text": agent_text, "now": body.now}
        )
        await app.state.hub.publish(call_id, {"type": "hint", "hint": h})
        return h

    @app.post("/api/calls/{call_id}/action")
    async def action(call_id: str, body: ActionIn) -> dict:
        call = get_call_or_404(call_id)
        if body.action not in QUICK_ACTIONS:
            raise HTTPException(400, "Неизвестное действие")
        if call["status"] not in ACTIVE:
            raise HTTPException(409, "Звонок уже завершён")
        h = app.state.db.add_hint(call_id, "caller", "action", QUICK_ACTIONS[body.action])
        if body.action == "hangup":
            await app.state.rooms.stop(call_id)
            await finish(call_id, "ended")
        else:
            await app.state.rooms.control(call_id, {"type": "action", "target": "caller", "action": body.action})
        await app.state.hub.publish(call_id, {"type": "hint", "hint": h})
        return h

    @app.post("/api/calls/{call_id}/stop")
    async def stop(call_id: str) -> dict:
        get_call_or_404(call_id)
        await app.state.rooms.stop(call_id)
        await finish(call_id, "ended")
        return {"ok": True}

    @app.post("/api/calls/{call_id}/summary")
    async def resummarize(call_id: str) -> dict:
        get_call_or_404(call_id)
        await summarize(call_id)
        return {"summary": app.state.db.get_call(call_id)["summary"]}

    @app.get("/api/calls/{call_id}/token")
    def token(call_id: str) -> dict:
        get_call_or_404(call_id)
        return {"url": LIVEKIT_PUBLIC_URL, "token": app.state.rooms.listener_token(call_id)}

    @app.websocket("/ws")
    async def ws(socket: WebSocket, call: str = "*") -> None:
        await socket.accept()
        app.state.hub.subs[call].add(socket)
        try:
            while True:
                await socket.receive_text()  # keepalive pings from the browser
        except WebSocketDisconnect:
            pass
        finally:
            app.state.hub.subs[call].discard(socket)

    # ---------------- events from agents ----------------
    async def finish(call_id: str, status: str, error: str | None = None) -> None:
        call = app.state.db.get_call(call_id)
        if not call or call["status"] in ("ended", "failed"):
            return
        app.state.db.set_status(call_id, status, error)
        await publish_call(call_id)
        asyncio.create_task(summarize(call_id))

    async def summarize(call_id: str) -> None:
        if call_id in app.state.summarizing:
            return
        app.state.summarizing.add(call_id)
        try:
            await asyncio.sleep(1.5)  # let the last translated lines land
            call = app.state.db.get_call(call_id)
            p = call["params"]
            names = {"caller": p.get("caller_name") or "Я", "callee": p.get("company") or "Компания"}
            text = await app.state.tr.summarize(p.get("goal", ""), app.state.db.lines(call_id), names)
            if text:
                app.state.db.set_summary(call_id, text)
                await app.state.hub.publish(call_id, {"type": "summary", "summary": text})
        finally:
            app.state.summarizing.discard(call_id)

    async def translate_line(call_id: str, line: dict, language: str) -> None:
        prev = [l["text"] for l in app.state.db.lines(call_id) if l["id"] < line["id"]]
        tr = await app.state.tr.translate(line["text"], language, prev)
        if tr:
            app.state.db.set_translation(line["id"], tr)
            await app.state.hub.publish(call_id, {"type": "translation", "id": line["id"], "translation": tr})

    @app.post("/internal/calls/{call_id}/events")
    async def agent_event(call_id: str, ev: EventIn, x_internal_token: str = Header("")) -> dict:
        if x_internal_token != INTERNAL_TOKEN:
            raise HTTPException(401)
        call = get_call_or_404(call_id)
        if ev.type == "line" and ev.text:
            line = app.state.db.add_line(call_id, ev.speaker or ev.role, ev.text)
            await app.state.hub.publish(call_id, {"type": "line", "line": line})
            asyncio.create_task(translate_line(call_id, line, call["language"]))
        elif ev.type == "agent_state":
            await app.state.hub.publish(call_id, {"type": "agent_state", "role": ev.role, "state": ev.state})
            gap = app.state.turns.update(call_id, ev.role, ev.state or "")
            if gap is not None:
                log.info("call %s: %s answered after %.2fs", call_id, ev.role, gap)
                await app.state.hub.publish(call_id, {"type": "latency", "role": ev.role, "seconds": round(gap, 2)})
        elif ev.type == "status" and ev.status:
            if ev.status in ("ended", "failed"):
                # In AI Dialog the callee leaving first does not end the call.
                if ev.role == "caller" or ev.status == "failed":
                    await app.state.rooms.stop(call_id)
                    await finish(call_id, ev.status, ev.detail if ev.status == "failed" else None)
            elif ev.role == "caller" and call["status"] in ACTIVE:
                app.state.db.set_status(call_id, ev.status)
                await publish_call(call_id)
        return {"ok": True}

    # ---------------- static UI ----------------
    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(STATIC / "index.html")

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    return app


app = create_app() if os.getenv("CALL_AGENT_NO_APP") != "1" else None
