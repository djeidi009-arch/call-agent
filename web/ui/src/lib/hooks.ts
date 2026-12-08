import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Call, type CallSummary, type Hint, type Line, type Speaker, wsUrl } from "./api";

/** History list, refreshed on any server event on the "*" channel. */
export function useCalls() {
  const [calls, setCalls] = useState<CallSummary[] | null>(null);
  const reload = useCallback(() => api<CallSummary[]>("/api/calls").then(setCalls).catch(() => {}), []);
  useEffect(() => {
    reload();
    let ws: WebSocket | null = null;
    let closed = false;
    let ping: number | undefined;
    const connect = () => {
      ws = new WebSocket(wsUrl());
      ws.onmessage = () => reload();
      ws.onopen = () => reload();
      ws.onclose = () => { if (!closed) setTimeout(connect, 2000); };
    };
    connect();
    ping = window.setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000);
    return () => { closed = true; clearInterval(ping); ws?.close(); };
  }, [reload]);
  return { calls, reload };
}

export type AgentState = { role: Speaker; state: "speaking" | "thinking" } | null;

/** One call with live updates over /ws?call=id. */
export function useCallStream(id: string | null) {
  const [call, setCall] = useState<Call | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentState>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set()); // line ids whose translation just arrived
  const latency = useRef<Partial<Record<Speaker, number>>>({});
  const [lat, setLat] = useState<Record<string, number>>({}); // line id -> pause before it

  useEffect(() => {
    if (!id) { setCall(null); return; }
    let alive = true;
    let ws: WebSocket | null = null;
    let ping: number | undefined;
    setCall(null); setError(null); setAgent(null); setFresh(new Set()); setLat({});
    const load = () =>
      api<Call>(`/api/calls/${id}`).then((c) => alive && setCall(c)).catch((e) => alive && setError(e.message));
    const connect = () => {
      ws = new WebSocket(wsUrl(`?call=${encodeURIComponent(id)}`));
      ws.onmessage = (m) => {
        const ev = JSON.parse(m.data);
        switch (ev.type) {
          case "line": {
            const l: Line = ev.line;
            const pause = latency.current[l.speaker];
            if (pause != null) { setLat((x) => ({ ...x, [String(l.id)]: pause })); delete latency.current[l.speaker]; }
            setCall((c) => (c && !c.lines.some((x) => x.id === l.id) ? { ...c, lines: [...c.lines, l] } : c));
            setAgent(null);
            break;
          }
          case "translation":
            setFresh((s) => new Set(s).add(String(ev.id)));
            setCall((c) => c && { ...c, lines: c.lines.map((l) => (l.id === ev.id ? { ...l, translation: ev.translation } : l)) });
            break;
          case "hint": {
            const h: Hint = ev.hint;
            setCall((c) => c && { ...c, hints: [...c.hints, h] });
            break;
          }
          case "latency": latency.current[ev.role as Speaker] = ev.seconds; break;
          case "agent_state":
            setAgent(ev.state === "speaking" || ev.state === "thinking" ? { role: ev.role, state: ev.state } : null);
            break;
          case "call": setCall((c) => c && { ...c, ...ev.call }); break;
          case "summary": setCall((c) => c && { ...c, summary: ev.summary }); break;
        }
      };
      ws.onopen = load;
      ws.onclose = () => { if (alive) setTimeout(() => alive && connect(), 2000); };
    };
    load();
    connect();
    ping = window.setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000);
    return () => { alive = false; clearInterval(ping); ws?.close(); };
  }, [id]);

  return { call, setCall, error, agent, fresh, lat };
}

/** Seconds since `from`, ticking while `running`. */
export function useElapsed(from: number | undefined, to: number | null | undefined, running: boolean) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!from) return 0;
  return (running ? now : (to ?? now)) - from;
}
