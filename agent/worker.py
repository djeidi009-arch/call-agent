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

import aiohttp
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
from livekit.plugins import google

from prompts import LANGUAGES, QUICK_ACTIONS, CallParams, instructions_for

load_dotenv()
log = logging.getLogger("call-agent")

AGENT_NAME = os.getenv("AGENT_NAME", "call-agent")
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000").rstrip("/")
INTERNAL_TOKEN = os.getenv("INTERNAL_TOKEN", "dev-internal-token")
REALTIME_MODEL = os.getenv("GEMINI_REALTIME_MODEL", "gemini-2.5-flash-native-audio-preview-12-2025")
SIP_OUTBOUND_TRUNK_ID = os.getenv("SIP_OUTBOUND_TRUNK_ID", "")
MAX_CALL_SECONDS = int(os.getenv("MAX_CALL_SECONDS", "900"))
SILENCE_NUDGE_SECONDS = float(os.getenv("SILENCE_NUDGE_SECONDS", "5"))
TURN_HANDOFF_SECONDS = float(os.getenv("TURN_HANDOFF_SECONDS", "0.3"))
TURN_RETRY_SECONDS = float(os.getenv("TURN_RETRY_SECONDS", "6"))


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


def manual_turns(p: CallParams) -> bool:
    """AI Dialog: both sides are bots. A bot that stops talking sends no audio at
    all (not silence), so Gemini's own end-of-speech detection waits for a silence
    that never comes. Instead we hand the turn over explicitly when the peer
    agent stops speaking. Real phone lines carry continuous audio, so phone mode
    keeps Gemini's automatic detection."""
    return p.mode == "dialog" and os.getenv("DIALOG_MANUAL_TURNS", "1") == "1"


def build_model(p: CallParams) -> google.realtime.RealtimeModel:
    lang = LANGUAGES.get(p.language, LANGUAGES["en"])
    extra: dict = {}
    # Thinking adds seconds before every reply. On 2.5 native audio we turn it
    # off by default (GEMINI_THINKING_BUDGET=-1 leaves the model's default).
    budget = int(os.getenv("GEMINI_THINKING_BUDGET", "0"))
    if "2.5" in REALTIME_MODEL and budget >= 0:
        extra["thinking_config"] = gtypes.ThinkingConfig(thinking_budget=budget)
    sensitivity = SENSITIVITY.get(os.getenv("END_OF_SPEECH_SENSITIVITY", "high").lower())
    if manual_turns(p):
        detection = gtypes.AutomaticActivityDetection(disabled=True)
        # bots don't need barge-in: the peer starting to talk must not cut us off
        extra["realtime_input_config_handling"] = gtypes.ActivityHandling.NO_INTERRUPTION
    else:
        detection = gtypes.AutomaticActivityDetection(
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
            activity_handling=extra.pop("realtime_input_config_handling", None),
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
    manual = manual_turns(p)
    session = AgentSession(
        llm=build_model(p),
        **({"turn_handling": {"turn_detection": "manual"}} if manual else {}),
    )

    # --- AI Dialog: explicit turn hand-over between the two bots ------------
    peer = {"state": None, "seq": 0}

    def _end_peer_activity() -> bool:
        """Tell Gemini the peer finished speaking; it then answers the audio it heard.

        Uses the plugin's internal activity flag: the public generate_reply() would
        also append a placeholder text turn, which made replies drift off-topic."""
        rt = agent.realtime_llm_session
        if not getattr(rt, "_in_user_activity", False):
            return False
        rt._send_client_event(gtypes.LiveClientRealtimeInput(activity_end=gtypes.ActivityEnd()))
        rt._in_user_activity = False
        return True

    async def _peer_state(state: str) -> None:
        prev, peer["state"] = peer["state"], state
        peer["seq"] += 1
        seq = peer["seq"]
        log.info("peer %s -> %s (me: %s)", prev, state, session.agent_state)
        if state == "speaking" and prev != "speaking":
            try:
                agent.realtime_llm_session.start_user_activity()
            except RuntimeError:
                pass  # session not started yet
            return
        if not (prev == "speaking" and state != "speaking"):
            return
        # let the last audio packets arrive before we answer
        await asyncio.sleep(TURN_HANDOFF_SECONDS)
        if peer["seq"] != seq or session.agent_state == "speaking":
            return
        try:
            ended = _end_peer_activity()
        except RuntimeError:
            ended = False
        log.info("turn handoff: %s", "activity_end" if ended else "generate_reply")
        if not ended:
            session.generate_reply()
        # Safety net: if nothing starts, nudge once more.
        await asyncio.sleep(TURN_RETRY_SECONDS)
        if peer["seq"] == seq and session.agent_state != "speaking":
            log.warning("no reply %.0fs after handoff (me: %s), nudging", TURN_RETRY_SECONDS, session.agent_state)
            session.generate_reply(instructions="Answer what the other person just said.")

    if manual:
        @ctx.room.on("participant_attributes_changed")
        def _on_attrs(changed: dict, participant: rtc.Participant) -> None:
            if participant.identity == remote_identity and "lk.agent.state" in changed:
                asyncio.create_task(_peer_state(changed["lk.agent.state"]))

    # --- transcript -> backend ----------------------------------------------
    @session.on("conversation_item_added")
    def _on_item(ev) -> None:
        item = ev.item
        text = (getattr(item, "text_content", None) or "").strip()
        if not text:
            return
        if item.role == "assistant":
            speaker = p.role
        elif item.role == "user" and p.mode == "phone":
            speaker = "callee"  # the human who picked up the phone
        else:
            return  # in AI Dialog the other agent reports its own lines
        reporter.fire("line", speaker=speaker, text=text)

    @session.on("agent_state_changed")
    def _on_state(ev) -> None:
        reporter.fire("agent_state", state=ev.new_state)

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
        if packet.topic != "control":
            return
        try:
            msg = json.loads(packet.data)
        except ValueError:
            return
        if msg.get("target", "caller") != p.role:
            return
        asyncio.create_task(_handle_control(msg))

    async def _handle_control(msg: dict) -> None:
        log.info("control from UI: %s", msg.get("type"))
        if msg.get("type") == "hint":
            text = (msg.get("text") or "").strip()
            if not text:
                return
            await agent.apply_hint(text)
            if msg.get("now"):
                session.interrupt()
                session.generate_reply(
                    instructions=f"New instruction from {p.caller_name}: {text}. Act on it now."
                )
        elif msg.get("type") == "action":
            action = msg.get("action")
            if action == "hangup":
                await ctx.api.room.delete_room(api.DeleteRoomRequest(room=ctx.room.name))
            elif action in QUICK_ACTIONS:
                session.generate_reply(instructions=QUICK_ACTIONS[action])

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
