"""LiveKit agent worker.

One worker serves both sides of an AI Dialog (role=caller / role=callee) and the
caller side of a real phone call (mode=phone). The backend dispatches it with
JSON metadata (see prompts.CallParams) and receives transcript events over HTTP.
Live hints/quick actions from the web UI arrive on the room data channel,
topic "control".
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time

import aiohttp
from google.protobuf.duration_pb2 import Duration
from dotenv import load_dotenv
from google.genai import types as gtypes
from livekit import api, rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    RunContext,
    cli,
    function_tool,
    get_job_context,
    room_io,
)
from livekit.plugins import google, silero

from prompts import LANGUAGES, QUICK_ACTIONS, CallParams, instructions_for

load_dotenv()
log = logging.getLogger("call-agent")

AGENT_NAME = os.getenv("AGENT_NAME", "call-agent")
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000").rstrip("/")
INTERNAL_TOKEN = os.getenv("INTERNAL_TOKEN", "dev-internal-token")
REALTIME_MODEL = os.getenv("GEMINI_REALTIME_MODEL", "gemini-3.1-flash-live-preview")
SIP_OUTBOUND_TRUNK_ID = os.getenv("SIP_OUTBOUND_TRUNK_ID", "")
QUIET_SECONDS = float(os.getenv("QUIET_SECONDS", "1.5"))
MAX_CALL_SECONDS = int(os.getenv("MAX_CALL_SECONDS", "900"))
SILENCE_NUDGE_SECONDS = float(os.getenv("SILENCE_NUDGE_SECONDS", "1.5"))


class Reporter:
    """Sends events for one call to the backend. Never raises."""

    def __init__(self, call_id: str, role: str):
        self.call_id = call_id
        self.role = role
        self._http = aiohttp.ClientSession(
            headers={"X-Internal-Token": INTERNAL_TOKEN},
            timeout=aiohttp.ClientTimeout(total=10),
        )
        self._pending: set[asyncio.Task] = set()

    async def send(self, type_: str, **data) -> None:
        payload = {"type": type_, "role": self.role, **data}
        try:
            async with self._http.post(
                f"{BACKEND_URL}/internal/calls/{self.call_id}/events", json=payload
            ) as r:
                if r.status >= 400:
                    log.warning("backend rejected %s: %s", type_, r.status)
        except aiohttp.ServerDisconnectedError:
            # stale keep-alive connection; one retry is enough
            try:
                async with self._http.post(
                    f"{BACKEND_URL}/internal/calls/{self.call_id}/events", json=payload
                ):
                    pass
            except Exception as e:
                log.warning("backend unreachable (%s): %s", type_, e)
        except Exception as e:  # backend down must not kill the call
            log.warning("backend unreachable (%s): %s", type_, e)

    def fire(self, type_: str, **data) -> None:
        """Send without awaiting (from sync event handlers); flushed on close."""
        task = asyncio.create_task(self.send(type_, **data))
        self._pending.add(task)
        task.add_done_callback(self._pending.discard)

    async def aclose(self) -> None:
        if self._pending:
            await asyncio.gather(*self._pending, return_exceptions=True)
        await self._http.close()


@function_tool
async def end_call(context: RunContext, reason: str) -> None:
    """Hang up the phone. Call this only after you have said goodbye.

    Args:
        reason: short reason, e.g. "goal reached" or "they asked to call back later".
    """
    log.info("end_call: %s", reason)
    await context.wait_for_playout()
    job = get_job_context()
    await job.api.room.delete_room(api.DeleteRoomRequest(room=job.room.name))


class CallAgent(Agent):
    def __init__(self, params: CallParams):
        self.params = params
        # Only the caller can hang up. The test "company" gets no tools at all:
        # a tool call on its side stalled and then closed its session.
        tools = [end_call] if params.role == "caller" else []
        super().__init__(instructions=instructions_for(params), tools=tools)

    async def apply_hint(self, text: str) -> None:
        self.params.hints.append(text)
        await self.update_instructions(instructions_for(self.params))


SENSITIVITY = {
    "high": gtypes.EndSensitivity.END_SENSITIVITY_HIGH,
    "low": gtypes.EndSensitivity.END_SENSITIVITY_LOW,
}
START_SENSITIVITY = {
    "high": gtypes.StartSensitivity.START_SENSITIVITY_HIGH,
    "low": gtypes.StartSensitivity.START_SENSITIVITY_LOW,
}


def text_bridge(p: CallParams) -> bool:
    """AI Dialog: both sides are bots. Passing their speech to each other as audio
    did not work well (Gemini barely reacted to the other bot's voice, replies came
    5-40 s late and the bots started speaking for each other). So each finished line
    goes to the peer as text, and each bot still speaks its own lines aloud.
    Phone mode uses real audio from the line."""
    return p.mode == "dialog" and os.getenv("DIALOG_TEXT_BRIDGE", "1") == "1"


def local_turns(p: CallParams) -> bool:
    """Experimental, off by default (LOCAL_TURN_DETECTION=1): detect end of turn locally (Silero VAD) instead of
    waiting for Gemini, which took 3-6 s per reply on telephone audio."""
    return p.mode == "phone" and os.getenv("LOCAL_TURN_DETECTION", "0") == "1"


def build_model(p: CallParams) -> google.realtime.RealtimeModel:
    lang = LANGUAGES.get(p.language, LANGUAGES["en"])
    extra: dict = {}
    # Thinking adds seconds before every reply. On 2.5 native audio we turn it
    # off by default (GEMINI_THINKING_BUDGET=-1 leaves the model's default).
    budget = int(os.getenv("GEMINI_THINKING_BUDGET", "0"))
    if "2.5" in REALTIME_MODEL and budget >= 0:
        extra["thinking_config"] = gtypes.ThinkingConfig(thinking_budget=budget)
    sensitivity = SENSITIVITY.get(os.getenv("END_OF_SPEECH_SENSITIVITY", "high").lower())
    if text_bridge(p) or local_turns(p):
        # AI Dialog: turns are driven by the text bridge. Phone: our own VAD
        # decides when the callee stopped (Gemini's detection is slow on 8 kHz audio).
        detection = gtypes.AutomaticActivityDetection(disabled=True)
    else:
        # Low start sensitivity: background chatter in a call centre kept
        # cutting the agent off mid-sentence (Viettel call, 2026-12-10).
        start = START_SENSITIVITY.get(os.getenv("START_OF_SPEECH_SENSITIVITY", "low").lower())
        detection = gtypes.AutomaticActivityDetection(
            start_of_speech_sensitivity=start,
            # How long the other side must be silent before we answer.
            end_of_speech_sensitivity=sensitivity,
            silence_duration_ms=int(os.getenv("SILENCE_DURATION_MS", "350")),
            prefix_padding_ms=100,
        )
    return google.realtime.RealtimeModel(
        model=REALTIME_MODEL,
        voice=p.voice,
        language=lang["bcp47"],
        temperature=0.7,
        realtime_input_config=gtypes.RealtimeInputConfig(
            automatic_activity_detection=detection,
        ),
        **extra,
    )


server = AgentServer()


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: JobContext) -> None:
    meta = json.loads(ctx.job.metadata or "{}")
    p = CallParams.from_metadata(meta)
    reporter = Reporter(p.call_id, p.role)
    log.info("job for call %s as %s (%s, %s)", p.call_id, p.role, p.mode, p.language)

    await ctx.connect()

    # --- who do we listen to -------------------------------------------------
    if p.mode == "phone":
        if p.role != "caller":
            raise RuntimeError("phone mode has only a caller agent")
        remote_identity = f"phone-{p.call_id}"
        await reporter.send("status", status="dialing")
        try:
            await ctx.api.sip.create_sip_participant(
                api.CreateSIPParticipantRequest(
                    room_name=ctx.room.name,
                    sip_trunk_id=meta.get("sip_trunk_id") or SIP_OUTBOUND_TRUNK_ID,
                    sip_call_to=meta["phone_number"],
                    participant_identity=remote_identity,
                    participant_name=p.company or "callee",
                    wait_until_answered=True,
                    # VN carriers start ringing late on international calls; 30 s default was too short
                    ringing_timeout=Duration(seconds=int(os.getenv("RINGING_TIMEOUT_S", "60"))),
                )
            )
        except api.TwirpError as e:
            await reporter.send("status", status="failed", detail=f"{e.message} {e.metadata}")
            await reporter.aclose()
            ctx.shutdown()
            return
        kinds = [rtc.ParticipantKind.PARTICIPANT_KIND_SIP]
    else:
        # AI Dialog: the other side is another agent in the same room.
        other = await ctx.wait_for_participant(kind=rtc.ParticipantKind.PARTICIPANT_KIND_AGENT)
        remote_identity = other.identity
        kinds = [rtc.ParticipantKind.PARTICIPANT_KIND_AGENT]

    agent = CallAgent(p)
    bridge = text_bridge(p)
    if bridge:
        turn_opts: dict = {"turn_handling": {"turn_detection": "manual"}}
    elif local_turns(p):
        pause = int(os.getenv("SILENCE_DURATION_MS", "350")) / 1000
        turn_opts = {
            "vad": silero.VAD.load(min_silence_duration=0.25),
            "turn_handling": {
                "turn_detection": "vad",
                "endpointing": {"min_delay": pause, "max_delay": max(pause, 1.5)},
            },
        }
    else:
        turn_opts = {}
    session = AgentSession(llm=build_model(p), **turn_opts)

    # --- AI Dialog: pass each finished line to the other bot as text ---------
    async def _send_to_peer(text: str) -> None:
        await ctx.room.local_participant.publish_data(
            json.dumps({"text": text}, ensure_ascii=False),
            reliable=True,
            destination_identities=[remote_identity],
            topic="dialog-line",
        )

    pending_line: dict = {"text": None}

    @session.on("agent_state_changed")
    def _flush_line(ev) -> None:
        if ev.old_state == "speaking" and ev.new_state != "speaking" and pending_line["text"]:
            text, pending_line["text"] = pending_line["text"], None
            asyncio.create_task(_send_to_peer(text))

    def _on_peer_line(text: str) -> None:
        log.info("peer said (%d chars), replying", len(text))
        _reply_started()  # this reply is already composed without later instructions
        session.generate_reply(user_input=text)

    # --- transcript -> backend ----------------------------------------------
    @session.on("conversation_item_added")
    def _on_item(ev) -> None:
        item = ev.item
        text = (getattr(item, "text_content", None) or "").strip()
        if not text:
            return
        if item.role == "assistant":
            speaker = p.role
            if bridge:
                # hand the line over once we've finished saying it out loud
                if session.agent_state == "speaking":
                    pending_line["text"] = text
                else:
                    asyncio.create_task(_send_to_peer(text))
        elif item.role == "user" and p.mode == "phone":
            speaker = "callee"  # the human who picked up the phone
        else:
            return  # in AI Dialog the other agent reports its own lines
        reporter.fire("line", speaker=speaker, text=text)

    @session.on("agent_state_changed")
    def _on_state(ev) -> None:
        reporter.fire("agent_state", state=ev.new_state)

    if p.mode == "phone":
        # The person on the line has no agent state; report when they speak so
        # the backend can measure "they stopped -> agent started" for each reply.
        @session.on("user_state_changed")
        def _on_callee_state(ev) -> None:
            reporter.fire("agent_state", role="callee", state=ev.new_state)

    @session.on("close")
    def _on_close(ev) -> None:
        err = getattr(ev, "error", None)
        if err is not None:
            detail = str(getattr(err, "error", err))
            reporter.fire("status", status="failed", detail=detail[:500])

    heard_remote = asyncio.Event()

    @session.on("user_input_transcribed")
    def _on_heard(_ev) -> None:
        heard_remote.set()

    # --- hints / quick actions from the UI ----------------------------------
    @ctx.room.on("data_received")
    def _on_data(packet: rtc.DataPacket) -> None:
        if packet.topic == "dialog-line" and bridge:
            try:
                _on_peer_line(json.loads(packet.data)["text"])
            except (ValueError, KeyError):
                pass
            return
        if packet.topic != "control":
            return
        try:
            msg = json.loads(packet.data)
        except ValueError:
            return
        if msg.get("target", "caller") != p.role:
            return
        asyncio.create_task(_handle_control(msg))

    # --- hints / quick actions: queued for the next turn, never interrupting ---
    peer = {"state": None}  # AI Dialog: the other bot's lk.agent.state

    @ctx.room.on("participant_attributes_changed")
    def _on_attrs(changed: dict, participant: rtc.Participant) -> None:
        if participant.identity == remote_identity and "lk.agent.state" in changed:
            peer["state"] = changed["lk.agent.state"]

    def _busy() -> bool:
        """Someone is talking (or about to): the other side, or we ourselves."""
        if session.agent_state in ("speaking", "thinking"):
            return True
        if bridge:
            return peer["state"] in ("speaking", "thinking")
        return session.user_state == "speaking"

    waiter: dict = {"task": None}

    async def _act_when_quiet() -> None:
        # Normally the queued instruction is used by our next natural reply (after
        # the other side finishes). If nobody speaks for QUIET_SECONDS, we start.
        quiet_since = None
        while p.next_turn:
            now = time.monotonic()
            if _busy():
                quiet_since = None
            elif quiet_since is None:
                quiet_since = now
            elif now - quiet_since >= QUIET_SECONDS:
                log.info("quiet for %.1fs, acting on queued instruction", QUIET_SECONDS)
                session.generate_reply()
                return
            await asyncio.sleep(0.1)

    # Count replies so an instruction queued while a reply is already being
    # generated is not marked as used by that reply.
    reply = {"n": 0, "queued_at": 0, "open": False}

    def _reply_started() -> None:
        if not reply["open"]:
            reply["n"] += 1
            reply["open"] = True

    async def _queue_next_turn(instruction: str) -> None:
        reply["queued_at"] = reply["n"]
        p.next_turn.append(instruction)
        await agent.update_instructions(instructions_for(p))
        if waiter["task"] is None or waiter["task"].done():
            waiter["task"] = asyncio.create_task(_act_when_quiet())

    @session.on("agent_state_changed")
    def _consume_next_turn(ev) -> None:
        active = ("thinking", "speaking")
        if ev.new_state in active and ev.old_state not in active:
            _reply_started()
        elif ev.new_state not in active:
            reply["open"] = False
        # a reply that started after the instruction was queued has used it
        if ev.new_state == "speaking" and p.next_turn and reply["n"] > reply["queued_at"]:
            log.info("queued instruction used in this reply")
            p.next_turn.clear()
            asyncio.create_task(agent.update_instructions(instructions_for(p)))

    async def _handle_control(msg: dict) -> None:
        log.info("control from UI: %s", msg.get("type"))
        if msg.get("type") == "hint":
            text = (msg.get("text") or "").strip()
            if not text:
                return
            await agent.apply_hint(text)
            if msg.get("now"):
                await _queue_next_turn(f"New instruction from {p.caller_name}: {text}. Act on it.")
        elif msg.get("type") == "action":
            action = msg.get("action")
            if action == "hangup":
                await ctx.api.room.delete_room(api.DeleteRoomRequest(room=ctx.room.name))
            elif action in QUICK_ACTIONS:
                await _queue_next_turn(QUICK_ACTIONS[action])

    async def _on_shutdown(reason: str = "") -> None:
        await reporter.send("status", status="ended", detail=reason)
        await reporter.aclose()

    ctx.add_shutdown_callback(_on_shutdown)

    await session.start(
        agent=agent,
        room=ctx.room,
        room_options=room_io.RoomOptions(
            participant_kinds=kinds,
            participant_identity=remote_identity,
            audio_input=not bridge,
            delete_room_on_close=p.role == "caller",
        ),
    )
    await reporter.send("status", status="live")

    if p.role == "callee":
        # Test company "picks up the phone".
        session.generate_reply(instructions="You just picked up the phone. Say your short greeting.")
    elif p.mode == "phone":
        # Real people usually say "Alo?" first; if they stay silent, we start.
        try:
            await asyncio.wait_for(heard_remote.wait(), timeout=SILENCE_NUDGE_SECONDS)
        except asyncio.TimeoutError:
            session.generate_reply(instructions="Nobody said anything yet. Greet them and introduce yourself.")

    async def _watchdog() -> None:
        await asyncio.sleep(MAX_CALL_SECONDS)
        if p.role == "caller":
            log.info("max call duration reached")
            await ctx.api.room.delete_room(api.DeleteRoomRequest(room=ctx.room.name))

    asyncio.create_task(_watchdog())


if __name__ == "__main__":
    cli.run_app(server)
