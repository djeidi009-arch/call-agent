"""LiveKit server-side operations: rooms, agent dispatch, control messages, tokens."""

from __future__ import annotations

import json
import os

from livekit import api

from . import telephony

LIVEKIT_URL = os.getenv("LIVEKIT_URL", "http://localhost:7880")
LIVEKIT_PUBLIC_URL = os.getenv("LIVEKIT_PUBLIC_URL", "ws://localhost:7880")
LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "devkey")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "secret")
AGENT_NAME = os.getenv("AGENT_NAME", "call-agent")
EMPTY_TIMEOUT = int(os.getenv("MAX_CALL_SECONDS", "900")) + 60


def room_name(call_id: str) -> str:
    return f"call-{call_id}"


class Rooms:
    """Thin wrapper so tests can swap in a fake."""

    def _api(self) -> api.LiveKitAPI:
        return api.LiveKitAPI(LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)

    async def start(self, call_id: str, agents: list[dict]) -> None:
        """Create the room and dispatch one agent job per metadata dict."""
        async with self._api() as lk:
            await lk.room.create_room(
                api.CreateRoomRequest(
                    # Agents don't count as participants for LiveKit's empty-room
                    # check; a short timeout closed AI Dialogs after 60 s when no
                    # browser was listening. The caller agent deletes the room itself.
                    name=room_name(call_id),
                    empty_timeout=EMPTY_TIMEOUT,
                    departure_timeout=EMPTY_TIMEOUT,
                )
            )
            for meta in agents:
                await lk.agent_dispatch.create_dispatch(
                    api.CreateAgentDispatchRequest(
                        agent_name=AGENT_NAME,
                        room=room_name(call_id),
                        metadata=json.dumps(meta, ensure_ascii=False),
                    )
                )

    async def outbound_trunk(self) -> str:
        """SIP trunk id for real calls ("" if telephony is not configured)."""
        async with self._api() as lk:
            return await telephony.ensure_trunk(lk)

    async def control(self, call_id: str, message: dict) -> None:
        async with self._api() as lk:
            await lk.room.send_data(
                api.SendDataRequest(
                    room=room_name(call_id),
                    data=json.dumps(message, ensure_ascii=False).encode(),
                    kind=api.DataPacket.Kind.RELIABLE,
                    topic="control",
                )
            )

    async def stop(self, call_id: str) -> None:
        async with self._api() as lk:
            try:
                await lk.room.delete_room(api.DeleteRoomRequest(room=room_name(call_id)))
            except api.TwirpError:
                pass  # already gone

    def listener_token(self, call_id: str) -> str:
        """Token for the browser: hidden, listen-only participant."""
        return (
            api.AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
            .with_identity(f"listener-{call_id}")
            .with_name("listener")
            .with_grants(
                api.VideoGrants(
                    room_join=True,
                    room=room_name(call_id),
                    can_publish=False,
                    can_publish_data=False,
                    hidden=True,
                )
            )
            .to_jwt()
        )
