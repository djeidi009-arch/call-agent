import type { AgentState } from "@/lib/hooks";

/** Living ball for an active call: calm when nobody speaks, green dots; pulses for the agent, lighter green for the company. */
export function Orb({ agent }: { agent: AgentState }) {
  const state = agent?.state === "speaking" ? (agent.role === "caller" ? "agent" : "company") : "idle";
  return <span aria-hidden="true" data-state={state} className="orb size-500 shrink-0" />;
}
